import {
  imageTestMessage,
  imageTestTimeout,
  textTestSuccess,
  textTestTimeout,
} from "./modelFeedback";
import { cleanup, computed, signal } from "nsh";
import {
  type ImageProfile,
  imageTarget,
  sdCode,
  sdEndpoint,
} from "../core/imageModels";
import {
  compatiblePrefix,
  codeOnly,
  profileError,
  type ModelProfile,
  type ModelParameters,
} from "../core/modelProfiles";
import {
  providers,
  remoteCode,
  remoteTarget,
  providerDefaults,
  thinkingSupport,
  DeclinedRequest,
  type Provider,
} from "../core/providers";
import type { ApplicationState } from "./application";

type Scene = "text" | "image";
export type Preset = Provider["id"] | "local" | "custom";
export type ComposerProps = {
  app: ApplicationState;
  scene: Scene;
  original?: ModelProfile | ImageProfile;
  close: () => void;
  saved: (
    scene: Scene,
    code: string,
    previous?: string,
    test?: { label: string; passed: boolean; ms: number },
  ) => void;
};
type Outcome = {
  title: string;
  message: string;
  kind: "idle" | "ok" | "error" | "warning";
  reply?: string;
  tokens?: number;
  duration?: number;
  tested?: boolean;
};
export const ollama = "http://127.0.0.1:11434";
export const compatible = ollama + "/v1";
export const stable = sdEndpoint.replace(/\/txt2img$/, "");
const provider = (id: Preset) => providers.find((item) => item.id === id);
export const presets: { id: Preset; label: string; desc: string }[] = (
  [
    ["openai", "OpenAI 兼容接口"],
    ["deepseek", "DeepSeek 官方接口"],
    ["minimax", "MiniMax 官方接口"],
    ["aliyun", "阿里百炼兼容接口"],
    ["volcengine", "豆包/方舟兼容接口"],
    ["bigmodel", "智谱开放平台"],
    ["kimi", "月之暗面官方接口"],
    ["siliconflow", "多模型聚合接口"],
    ["openrouter", "路由聚合接口"],
    ["gemini", "Google 兼容接口"],
    ["claude", "Anthropic Claude 接口"],
    ["xai", "xAI Grok 接口"],
    ["local", "Ollama / LM Studio 等本机服务，无需 API Key"],
    ["custom", "自定义兼容接口"],
  ] as const
).map(([id, desc]) => ({
  id,
  desc,
  label:
    id === "custom"
      ? "自定义"
      : id === "local"
        ? "本地部署"
        : id === "gemini"
          ? "Gemini兼容"
          : provider(id)!.name,
}));
const recommended = (id: Preset): ModelParameters =>
  id === "custom" ? { context: 128000, output: 8192 } : providerDefaults(id);
const params = (p: ModelParameters) => ({
  context: String(p.context ?? ""),
  output: String(p.output ?? ""),
  temperature: String(p.temperature ?? ""),
  topP: String(p.topP ?? ""),
  think: p.think === undefined ? "default" : p.think ? "on" : "off",
  extra: p.extraParams ?? "",
});
type Fields = ReturnType<typeof params> & {
  name: string;
  model: string;
  base: string;
  scene: Scene;
  preset: Preset;
  enabled: boolean;
  wait: ModelProfile["wait"];
};
const nonempty = (s: string) => (s.trim() === "" ? undefined : Number(s));
function initial(p: ComposerProps): Fields {
  const prev = p.original,
    row = prev && "parameters" in prev ? prev : undefined;
  const target = remoteTarget(prev?.code);
  const preset = target?.provider.id ?? (prev ? "local" : "openai");
  const base =
    provider(preset)?.base ??
    (prev?.code === sdCode && p.scene === "image"
      ? stable
      : prev?.code.startsWith(compatiblePrefix)
        ? compatible
        : ollama);
  return {
    scene: p.scene,
    preset,
    base,
    model: target?.model ?? codeOnly(prev?.code ?? ""),
    name: prev?.name ?? "",
    enabled: prev?.enabled ?? true,
    ...params(row?.parameters ?? recommended(preset)),
    wait: row?.wait ?? (preset === "local" ? 300 : 120),
  };
}
function asParameters(d: Fields): ModelParameters {
  const p: ModelParameters = {};
  for (const k of ["temperature", "topP", "context", "output"] as const) {
    const n = nonempty(d[k]);
    if (n !== undefined) p[k] = n;
  }
  if (d.think !== "default") p.think = d.think === "on";
  if (d.extra.trim()) p.extraParams = d.extra.trim();
  return p;
}

const isText = (row: ImageProfile | ModelProfile): row is ModelProfile =>
  "parameters" in row && "wait" in row;
export function createModelComposer(p: ComposerProps) {
  const { original, app } = p,
    m = app.models.profiles,
    images = app.imageModels,
    remote = app.remote;
  const fixedSD = p.scene === "image" && original?.code === sdCode;
  const draft = signal(initial(p)),
    key = signal(""),
    reveal = signal(false),
    advanced = signal(false);
  const result = signal<Outcome | undefined>(undefined),
    job = signal<"" | "test" | "list">(""),
    saving = signal(false);
  const codes = signal<string[]>(original ? remote.catalog.ids(original.code) : []),
    expanded = signal(false),
    composing = signal(false);
  let pending: AbortController | undefined,
    live = true;
  let userWait = !!original;
  const base = computed(() => draft().base.trim().replace(/\/+$/, ""));
  const host = computed(() => providers.find((item) => item.base === base()));
  const providerId = () => host()?.id ?? "local";
  const support = () => thinkingSupport(providerId());
  const isImage = computed(() => draft().scene === "image");
  const isSD = computed(() => isImage() && base() === stable);
  const modelCode = () => {
    const model = draft().model.trim(),
      remoteHost = host();
    if (remoteHost) return remoteCode(remoteHost, model);
    if (isSD()) return sdCode;
    return (base() === compatible ? compatiblePrefix : "") + model;
  };
  const remembered = () => remote.remembered().includes(modelCode());
  function connectionKey() {
    const provider = host();
    if (!provider) return;
    const token = remote.connectionKey(modelCode(), !original);
    if (token || !original || remoteTarget(original.code)?.provider !== provider)
      return token;
    return remote.connectionKey(original.code, false);
  }
  function wipe() {
    key.set("");
    reveal.set(false);
  }
  // Keep response bodies, keys and endpoint details inside the editor.
  function report(value: Outcome) {
    result.set(value.tested ? value : undefined);
    const ok = value.kind === "ok";
    const text = value.kind === "idle"
      ? value.title
      : value.tested && ok && !isImage()
        ? textTestSuccess
        : value.message;
    app.toast.show(
      "modelNotice",
      text,
      ok ? "success" : value.kind === "idle" ? undefined : "warning",
    );
  }
  function reset(dropCodes = false) {
    if (pending) app.toast.dismiss("modelNotice");
    const req = pending;
    pending = undefined;
    req?.abort();
    job.set("");
    result.set(undefined);
    expanded.set(false);
    if (dropCodes) codes.set([]);
  }
  cleanup(() => {
    live = false;
    reset(true);
    wipe();
  });
  function close() {
    if (saving() || composing() || remote.pending()) return;
    reset(true);
    wipe();
    p.close();
  }
  function cancel() {
    const list = job() === "list";
    reset();
    report({
      title: list ? "已取消拉取" : "已取消测试",
      message: "请求已停止",
      kind: "idle",
    });
  }
  function resetAfterEdit(dropCodes: boolean) {
    const testing = job() === "test";
    reset(dropCodes);
    if (testing) app.toast.show("modelNotice", "配置已修改，旧测试已取消");
  }
  function change(patch: Partial<Fields>) {
    if (saving()) return;
    const prev = draft(),
      next = { ...prev, ...patch };
    const routeChanged =
      prev.scene !== next.scene ||
      prev.preset !== next.preset ||
      prev.base !== next.base;
    if (routeChanged) wipe();
    resetAfterEdit(routeChanged);
    if ("wait" in patch) userWait = true;
    if (!userWait && routeChanged)
      next.wait = next.base.startsWith(ollama) ? 300 : 120;
    draft.set(next);
  }
  function selectProvider(id: Preset) {
    if (fixedSD) return;
    const defaults = recommended(id);
    change({
      preset: id,
      base: provider(id)?.base ?? (id === "local" ? compatible : draft().base),
      context: String(defaults.context),
      output: String(defaults.output),
      think: params(defaults).think,
      model: isSD() && id !== "custom" ? "" : draft().model,
    });
  }
  function selectScene(scene: Scene) {
    if (original || scene === draft().scene) return;
    change({
      scene,
      ...((scene === "image" && base() === ollama) || isSD()
        ? { base: compatible, model: "" }
        : {}),
    });
  }
  function selectLocal(url: string) {
    if (fixedSD) return;
    change({
      base: url,
      model: url === stable ? sdCode : isSD() ? "" : draft().model,
    });
  }
  function error(message: string): undefined {
    result.set(undefined);
    app.toast.show("modelNotice", message, "warning");
  }
  function routeError() {
    const d = draft(),
      target = host();
    if (!base()) return "请填写 Base URL";
    if (!target && base() !== ollama && base() !== compatible && !isSD())
      return "该地址不在已授权范围内，请选用供应商预设地址或本机接口";
    if (d.preset !== "custom" && (target?.id ?? "local") !== d.preset)
      return "Base URL 与服务商不一致，请重新选择服务商";
    if (isImage() && base() === ollama)
      return "图像生成请选用本机兼容接口或 Stable Diffusion WebUI";
    if (isImage() && target?.id === "kimi") return "Kimi 预设仅支持文字生成";
    if (isImage() && target?.id === "claude")
      return "Claude 预设仅支持文字生成";
    if (key().trim() && (!target || !/^[!-~]{1,4096}$/.test(key().trim())))
      return "请核对 API Key，密钥只用于已授权的云端服务";
    return "";
  }
  function build(): ModelProfile | ImageProfile | undefined {
    const d = draft(),
      name = d.name.trim() || (host() ? host()!.name : ""),
      model = d.model.trim(),
      code = modelCode();
    if (!name) return error("请填写模型名称");
    if (!model) return error("请填写模型代码");
    const reason = routeError();
    if (reason) return error(reason);
    if (
      /^\[|[\u0000-\u001F]/.test(model) ||
      model.length > 120 ||
      (isSD() && model !== sdCode)
    )
      return error("请填写不带供应商前缀的模型代码");
    const token = key().trim() || connectionKey() || "";
    if (
      token.length >= 6 &&
      [name, model, d.extra].some((value) => value.includes(token))
    )
      return error("请勿把密钥填入名称、代码或额外参数");
    const common = { name, code, enabled: d.enabled };
    if (isImage()) {
      if (!imageTarget(code)) return error("请核对图片模型代码");
      return common;
    }
    const row = { ...common, wait: d.wait, parameters: asParameters(d) };
    const problem = profileError(row);
    if (problem) return error(problem);
    return row;
  }
  function inputKey(value: string) {
    resetAfterEdit(true);
    key.set(value);
  }
  async function forget() {
    try {
      await remote.forget(modelCode());
    } catch {
      return error("删除模型密钥失败，请重试");
    }
    inputKey("");
    reveal.set(false);
  }
  async function save() {
    if (!live || saving() || job() || composing() || remote.pending()) return;
    const access = key().trim() || connectionKey();
    if (host() && access && draft().enabled && !codes().length) {
      const issue = routeError();
      if (issue) return error(issue);
      if (draft().model.trim() && !build()) return;
      const fetched = await run("list", true);
      if (!live || !fetched || saving() || job()) return;
    }
    if (host() && !draft().model.trim() && codes().length)
      change({ model: codes()[0] });
    const row = build();
    if (!row) return;
    const store = isImage() ? images : m;
    if (store.loading() || store.locked() || store.saving())
      return error(
        store.locked() ? store.message() : "模型列表正在更新，请稍后再试",
      );
    const duplicate = store.list().find((r) => r.code === row.code);
    if (
      duplicate &&
      duplicate !== original &&
      (!isSD() || images.configured().includes(duplicate))
    )
      return error("该接口已有同名模型代码，请编辑已有记录");
    const token = key().trim() || connectionKey();
    if (host() && !original && !token && remote.hasSavedProvider(row.code))
      return error("该供应商有多把密钥，请填写本次使用的 API Key");
    const scene = draft().scene;
    saving.set(true);
    try {
      const edits = host() && row.enabled && token
        ? [
            ...remote.prepareKeys([row.code], token),
            remote.catalog.edit(row.code, codes(), original?.code),
          ]
        : [];
      const ok = isText(row)
        ? await m.save(
            row,
            original && "parameters" in original ? original : undefined,
            edits,
          )
        : await images.update(row, original, false, edits);
      if (!live) return;
      if (!ok) return error(store.message() || "保存失败，请重新打开模型列表");
      if (!row.enabled) await remote.forget(row.code);
      if (
        original &&
        original.code !== row.code &&
        !m.list().some((r) => r.code === original.code) &&
        !images.list().some((r) => r.code === original.code)
      )
        await remote.forget(original.code);
      const last = result();
      const passed = last?.kind === "ok";
      wipe();
      p.saved(
        scene,
        row.code,
        original?.code,
        last
          ? {
              label: passed ? "已通过" : last.title,
              passed,
              ms: last.duration ?? 0,
            }
          : undefined,
      );
    } catch {
      if (live) error("模型保存未确认，请重新打开模型列表");
    } finally {
      saving.set(false);
    }
  }
  async function run(kind: "list" | "test", savingConnection = false) {
    if (!live || saving() || job() || composing() || remote.pending()) return;
    if (kind === "test" && host() && !draft().model.trim()) {
      if (!codes().length && !(await run("list", true))) return;
      if (!live || !codes().length || saving() || job()) return;
      change({ model: codes()[0] });
    }
    reset();
    const reason = routeError();
    if (reason) return error(reason);
    if (isSD())
      return error("SD WebUI 没有兼容模型列表，画师生成时会连接本机服务");
    const row = kind === "test" ? build() : undefined;
    if (kind === "test" && !row) return;
    if (kind === "test" && !isImage() && m.testing())
      return error("已有模型正在测试，请稍后再试");
    const code =
      row?.code ??
      (host()
        ? remoteCode(
            host()!,
            draft().model.trim() || (isImage() ? "models" : ""),
          )
        : base() === compatible
          ? compatiblePrefix + (isImage() ? "models" : "")
          : "");
    const token = key().trim() || connectionKey();
    if (host() && !token && !remote.remembered().includes(code))
      return error("请填写 API Key 后重试");
    const request = (pending = new AbortController()),
      start = Date.now();
    const current = () => pending === request && live;
    job.set(kind);
    app.toast.show(
      "modelNotice",
      kind === "list" ? "正在拉取模型…" : isImage() ? "正在检查模型列表" : "等待模型回复",
    );
    const timeout =
      !row || isImage()
        ? setTimeout(() => {
            if (current()) {
              reset();
              report({
                title: "等待超时",
                message: imageTestTimeout,
                kind: "warning",
              });
            }
          }, 120000)
        : undefined;
    const summary = (value: Outcome) => {
      if (current())
        report({
          ...value,
          tested: kind === "test" && value.kind !== "idle",
          duration: value.duration ?? Date.now() - start,
        });
    };
    try {
      if (row && isText(row)) {
        const test = await m.probe(
          row,
          request.signal,
          token,
        );
        if (!current()) return;
        if (!test) return error("当前测试不可用，请稍后再试");
        const cancelled =
            test.outcome === "cancelled" || test.outcome === "测试已取消",
          timeout = test.outcome === "timeout" || test.outcome === "测试超时";
        const title = cancelled
          ? "已取消测试"
          : timeout
            ? "等待超时"
            : test.outcome === "unverified"
              ? "尚未验证通过"
              : test.ok
                ? "测试成功"
                : "测试未通过";
        summary({
          title,
          message: test.ok
            ? test.reply
              ? "服务已响应"
              : "云端服务已响应，未展示返回内容"
            : timeout ? textTestTimeout(row.wait) : test.message,
          kind: test.ok
            ? "ok"
            : cancelled
              ? "idle"
              : timeout || test.outcome === "unverified"
                ? "warning"
                : "error",
          reply: test.reply,
          duration: test.latency,
          tokens:
            test.inputTokens != null && test.outputTokens != null
              ? test.inputTokens + test.outputTokens
              : undefined,
        });
      } else {
        const list = await m.discover(
          code,
          request.signal,
          token,
          isImage(),
        );
        if (!current()) return;
        if (list.length) codes.set(list);
        if (savingConnection) {
          if (!list.length && !draft().model.trim())
            return error("未返回可用模型，请手动填写模型 ID");
          return true;
        }
        if (!row) {
          expanded.set(!!list.length);
          summary({
            title: list.length ? "拉取完成" : "未拉取到模型列表",
            message: list.length
              ? "已拉取 " + list.length + " 个模型"
              : "可手动填写模型代码",
            kind: list.length ? "ok" : "idle",
          });
        } else {
          const found = list.includes(draft().model.trim());
          summary({
            title: found ? "服务检查完成" : "尚未验证通过",
            message: imageTestMessage(found),
            kind: found ? "ok" : "warning",
          });
        }
      }
    } catch (e) {
      if (!current()) return;
      if (savingConnection && draft().model.trim() && !(e instanceof DeclinedRequest))
        return true;
      if (e instanceof DeclinedRequest) cancel();
      else
        summary({
          title: kind === "list" ? "拉取失败" : "测试未通过",
          message: kind === "list" ? "拉取模型列表失败" : "模型测试未完成，请检查服务地址、模型代码与授权",
          kind: "error",
        });
    } finally {
      if (timeout !== undefined) clearTimeout(timeout);
      if (current()) {
        pending = undefined;
        job.set("");
      }
    }
  }
  return {
    original,
    fixedSD,
    draft,
    key,
    reveal,
    advanced,
    expanded,
    composing,
    codes,
    job,
    result,
    saving,
    host,
    base,
    support,
    isImage,
    isSD,
    remembered,
    reuse: () => !remembered() && !!connectionKey(),
    change,
    selectProvider,
    selectScene,
    selectLocal,
    inputKey,
    forget,
    close,
    cancel,
    save,
    run,
  };
}
export type Composer = ReturnType<typeof createModelComposer>;
