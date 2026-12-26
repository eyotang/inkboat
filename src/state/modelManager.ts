import {
  imageTestMessage,
  imageTestTimeout,
  savedModelMessage,
  textTestSuccess,
  textTestTimeout,
} from "./modelFeedback";
import { cleanup, computed, signal } from "nsh";
import {
  compatiblePrefix,
  codeOnly,
  type ModelProfile,
} from "../core/modelProfiles";
import { sdCode, type ImageProfile } from "../core/imageModels";
import { cliTarget } from "../core/cliModels";
import { remoteTarget, DeclinedRequest } from "../core/providers";
import type { ApplicationState } from "./application";
export type ModelKind = "text" | "image";
export type ModelRow = (
  | { scene: "text"; profile: ModelProfile }
  | { scene: "image"; profile: ImageProfile }
) & { index: number };
export const rowKey = (row: ModelRow) => row.scene + "-" + row.index;
const identity = (row: ModelRow) => row.scene + "\n" + row.profile.code;
export function modelDetails(code: string) {
  const cli = cliTarget(code);
  if (cli) return { model: cli.model, base: cli.url, provider: cli.provider.id, name: cli.provider.name };
  const target = remoteTarget(code);
  const local =
    code === sdCode
      ? "http://127.0.0.1:7860"
      : "http://127.0.0.1:11434" +
        (code.startsWith(compatiblePrefix) ? "/v1" : "");
  return {
    model: target?.model || codeOnly(code),
    base: target?.provider.base || local,
    provider: target?.provider.id || "local",
    name: target?.provider.name || "本地部署",
  };
}
type TestResult = { label: string; ms?: number; passed: boolean };
export type Manager = ReturnType<typeof createModelManager>;

// The additional connection settings use the original profile API. Its
// result may include model output, so only display a fixed summary here.
export async function testConnection(app: ApplicationState, row: ModelProfile) {
  const reply = await app.models.profiles.test(row);
  if (!reply) return;
  app.toast.show(
    "modelNotice",
    reply.ok
      ? textTestSuccess
      : reply.outcome === "测试超时" ? textTestTimeout(row.wait) : reply.message,
    reply.ok ? "success" : "warning",
  );
}

export async function saveConnection(
  app: ApplicationState,
  row: ModelProfile | null,
  previous?: ModelProfile,
) {
  const profiles = app.models.profiles;
  const ok = await profiles.save(row, previous);
  app.toast.show(
    "modelNotice",
    ok && row
      ? savedModelMessage(app, "text", row.code, !!previous)
      : profiles.message() || "保存模型失败",
    ok ? "success" : "warning",
  );
  return ok;
}

export async function refreshConnection(
  app: ApplicationState,
  compatible = false,
) {
  const m = app.models;
  await m.refresh(compatible);
  const count = m.rows().length;
  app.toast.show(
    "modelNotice",
    count ? "已拉取 " + count + " 个模型" : m.message(),
    count ? "success" : "warning",
  );
}

export async function discoverCli(app: ApplicationState) {
  const profiles = app.models.profiles;
  if (profiles.cliBusy()) return;
  try {
    const count = await profiles.refreshCli();
    app.toast.show("modelNotice", count ? "已发现 " + count + " 个 CLI 模型" : "未发现可用模型，请检查 CLI 安装和登录", count ? "success" : "warning");
  } catch {
    app.toast.show("modelNotice", "CLI 读取失败，请检查安装和登录", "warning");
  }
}

export function providerConnections(app: ApplicationState) {
  return [...new Set([
    ...app.models.profiles.list(),
    ...app.imageModels.configured(),
  ].filter((p) => p.enabled && remoteTarget(p.code)).map((p) => p.code))];
}

export async function refreshProviders(app: ApplicationState, signal: AbortSignal) {
  let failed = 0;
  for (const code of providerConnections(app)) {
    if (signal.aborted) break;
    const token = app.remote.connectionKey(code, false);
    if (!token) continue;
    try {
      const list = await app.models.profiles.discover(code, signal, token);
      if (signal.aborted) break;
      if (!list.length || !(await app.remote.refreshCatalog(code, list, token)))
        failed++;
    } catch {
      failed++;
    }
  }
  return failed;
}

export function createModelManager(app: ApplicationState) {
  const { profiles, slots } = app.models,
    images = app.imageModels;
  const editor = signal<{
    scene: ModelKind;
    original?: ModelProfile | ImageProfile;
  } | null>(null);
  const deleting = signal<ModelRow | null>(null);
  const status = signal("all"),
    keyword = signal(""),
    working = signal(false),
    error = signal("");
  const checking = signal(""),
    elapsed = signal(0);
  const tests = signal(new Map<string, TestResult>());
  const rows = computed<ModelRow[]>(() => [
    ...images
      .configured()
      .map((profile, index) => ({ scene: "image" as const, profile, index })),
    ...profiles
      .list()
      .map((profile, index) => ({ scene: "text" as const, profile, index })),
  ]);
  const filtered = computed(() => {
    const q = keyword().trim().toLowerCase();
    return rows().filter(({ profile }) => {
      if (status() !== "all" && profile.enabled !== (status() === "enabled"))
        return false;
      const { name, model, provider } = modelDetails(profile.code);
      return (profile.name + " " + model + " " + provider + " " + name)
        .toLowerCase()
        .includes(q);
    });
  });
  const busy = () =>
    working() ||
    slots.busy() ||
    profiles.loading() ||
    profiles.saving() ||
    images.loading() ||
    images.saving();
  const locked = (kind: ModelKind) =>
    kind === "text" ? profiles.locked() : images.locked();
  let controller: AbortController | undefined;
  let disposed = false;
  function message(value: string, tone: "success" | "warning" = "success") {
    if (!disposed) app.toast.show("modelNotice", value, tone);
  }
  function fail(value: string) {
    if (deleting()) error.set(value);
    else message(value, "warning");
  }
  function clear() {
    app.toast.dismiss("modelNotice");
    error.set("");
  }
  function cancel() {
    if (controller && !disposed) app.toast.show("modelNotice", "已取消测试");
    controller?.abort();
    controller = undefined;
    checking.set("");
  }
  cleanup(() => {
    disposed = true;
    if (controller) clear();
    cancel();
  });
  function add(scene: ModelKind, original?: ModelProfile | ImageProfile) {
    if (busy() || locked(scene)) return;
    clear();
    cancel();
    editor.set({ scene, original });
  }
  async function run(action: () => Promise<void>) {
    if (busy()) return;
    working.set(true);
    clear();
    try {
      await action();
    } catch {
      fail("操作未完成，请重新核对本机模型设置");
    } finally {
      working.set(false);
    }
  }
  async function reload() {
    if (checking()) return;
    await run(async () => {
      const result = await Promise.all([profiles.reload(), images.reload()]);
      if (result.every(Boolean)) {
        tests.set(new Map());
        controller = new AbortController();
        const failed = await refreshProviders(app, controller.signal);
        controller = undefined;
        if (disposed) return;
        if (failed) fail("部分供应商拉取失败，已保留上次的模型列表");
        else message("模型列表已刷新");
      } else fail("部分模型读取失败，已保留原配置");
    });
  }
  function invalidate(scene: ModelKind, code: string) {
    const next = new Map(tests());
    next.delete(scene + "\n" + code);
    tests.set(next);
  }
  function saved(
    scene: ModelKind,
    code: string,
    previous?: string,
    test?: TestResult,
  ) {
    editor.set(null);
    invalidate(scene, previous || code);
    if (test) tests.set(new Map(tests()).set(scene + "\n" + code, test));
    message(savedModelMessage(app, scene, code, !!previous));
  }
  function update(row: ModelRow, remove: boolean) {
    const value = row.profile;
    if (row.scene === "text")
      return profiles.save(
        remove ? null : { ...row.profile, enabled: !row.profile.enabled },
        row.profile,
      );
    return images.update(
      remove ? null : { ...value, enabled: !value.enabled },
      value,
      false,
    );
  }
  async function change(row: ModelRow, remove = false) {
    if (locked(row.scene) || !rows().some((r) => r.profile === row.profile))
      return;
    await run(async () => {
      if (checking() === identity(row)) cancel();
      const code = row.profile.code;
      // Each store saves its list and affected defaults in the same operation.
      if (!(await update(row, remove))) {
        fail(
          (row.scene === "text" ? profiles.message() : images.message()) ||
            "模型保存失败",
        );
        return;
      }
      const disabled = remove || row.profile.enabled;
      if (disabled) await app.remote.forget(code);
      if (remove) {
        invalidate(row.scene, code);
        deleting.set(null);
      }
      message(remove ? "模型已删除" : disabled ? "已禁用" : "已启用");
    });
  }
  const active = (row: ModelRow) => checking() === identity(row);
  const result = (row: ModelRow) => tests().get(identity(row));
  async function test(row: ModelRow) {
    if (checking() || busy() || locked(row.scene)) return;
    clear();
    const { code, enabled } = row.profile;
    if (!enabled) {
      fail("请先启用模型");
      return;
    }
    if (remoteTarget(code) && !app.remote.remembered().includes(code)) {
      tests.set(
        new Map(tests()).set(identity(row), {
          label: "缺少密钥",
          passed: false,
        }),
      );
      fail("请编辑模型并填写 API Key 后重试");
      return;
    }
    const request = new AbortController(),
      start = Date.now();
    controller = request;
    checking.set(identity(row));
    app.toast.show("modelNotice", row.scene === "image" ? "正在检查模型列表" : "等待模型回复");
    elapsed.set(0);
    const timer = setInterval(() => {
      if (request === controller)
        elapsed.set(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    const timeout =
      row.scene === "image"
        ? setTimeout(() => {
            if (request === controller) {
              cancel();
              fail(imageTestTimeout);
            }
          }, 120000)
        : undefined;
    function finish(label: string, ms: number, passed: boolean) {
      if (controller === request && !disposed)
        tests.set(new Map(tests()).set(identity(row), { label, ms, passed }));
    }
    try {
      if (row.scene === "text") {
        const reply = await profiles.probe(row.profile, request.signal);
        if (controller !== request) return;
        if (!reply) return fail("当前测试不可用，请稍后再试");
        if (reply.outcome === "测试已取消") return cancel();
        finish(
          reply.ok ? "已通过" : reply.outcome || "未通过",
          reply.latency,
          reply.ok,
        );
        if (reply.ok) message(textTestSuccess);
        else if (reply.outcome === "测试超时") fail(textTestTimeout(row.profile.wait));
        else fail(reply.message);
      } else {
        if (!images.retrieve || code === sdCode) {
          fail("该服务不提供兼容模型列表，请在画师中确认图像生成");
          return;
        }
        const names = await profiles.discover(
          code,
          request.signal,
          undefined,
          true,
        );
        if (controller !== request) return;
        const found = names.includes(modelDetails(code).model);
        finish(found ? "列表可用" : "未验证", Date.now() - start, found);
        message(imageTestMessage(found), found ? "success" : "warning");
      }
    } catch (e) {
      if (controller !== request) return;
      if (e instanceof DeclinedRequest) return cancel();
      finish("未通过", Date.now() - start, false);
      fail("测试未通过，请检查接口、模型代码和访问权限");
    } finally {
      clearInterval(timer);
      clearTimeout(timeout);
      if (controller === request) {
        controller = undefined;
        checking.set("");
      }
    }
  }
  return {
    editor,
    add,
    saved,
    rows,
    filtered,
    keyword,
    status,
    message,
    clear,
    error,
    busy,
    locked,
    working,
    deleting,
    change,
    reload,
    checking,
    elapsed,
    active,
    result,
    test,
    cancel,
  };
}
