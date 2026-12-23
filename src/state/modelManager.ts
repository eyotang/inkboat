import { cleanup, computed, signal } from "nsh";
import {
  compatiblePrefix,
  codeOnly,
  type ModelProfile,
} from "../core/modelProfiles";
import { sdCode, type ImageProfile } from "../core/imageModels";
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
    notice = signal(""),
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
  let controller: AbortController | undefined, expiry: number | undefined;
  function message(value: string) {
    clearTimeout(expiry);
    notice.set(value);
    if (value) expiry = setTimeout(() => notice.set(""), 3500);
  }
  function clear() {
    message("");
    error.set("");
  }
  function cancel() {
    controller?.abort();
    controller = undefined;
    checking.set("");
  }
  let disposed = false;
  cleanup(() => {
    disposed = true;
    clearTimeout(expiry);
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
      error.set("操作未完成，请重新核对本机模型设置");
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
        message("模型列表已刷新");
      } else error.set("部分模型读取失败，已保留原配置");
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
    message("模型已保存");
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
        error.set(
          (row.scene === "text" ? profiles.message() : images.message()) ||
            "模型保存失败",
        );
        return;
      }
      const disabled = remove || row.profile.enabled;
      if (disabled) app.remote.forget(code);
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
      error.set("请先启用模型");
      return;
    }
    if (remoteTarget(code) && !app.remote.remembered().includes(code)) {
      tests.set(
        new Map(tests()).set(identity(row), {
          label: "缺少密钥",
          passed: false,
        }),
      );
      error.set("请编辑模型并填写 API Key 后重试");
      return;
    }
    const request = new AbortController(),
      start = Date.now();
    controller = request;
    checking.set(identity(row));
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
              error.set("读取模型列表超时");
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
        if (!reply || controller !== request || reply.outcome === "测试已取消")
          return;
        finish(
          reply.ok ? "已通过" : reply.outcome || "未通过",
          reply.latency,
          reply.ok,
        );
        if (!reply.ok) error.set(reply.message);
      } else {
        if (!images.retrieve || code === sdCode) {
          error.set("该服务不提供兼容模型列表，请在画师中确认图像生成");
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
        message(
          found
            ? "接口可达，模型列表中包含该模型。未生成图片。"
            : "服务已响应，列表中未找到此图片模型。",
        );
      }
    } catch (e) {
      if (controller !== request || e instanceof DeclinedRequest) return;
      finish("未通过", Date.now() - start, false);
      error.set("测试未通过，请检查接口、模型代码和访问权限");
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
    notice,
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
