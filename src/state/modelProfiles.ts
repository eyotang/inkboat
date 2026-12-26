import {
  isRemote,
  type Authorization,
  DeclinedRequest,
  validApiKey,
} from "../core/providers";
import { cliCode, cliGroups, cliNames, cliRequest, cliTarget, type CliGroup } from "../core/cliModels";
import type { ProviderCatalog } from "./providerCatalog";
import { computed, signal, cleanup } from "nsh";
import {
  canonicalModel,
  codeOnly,
  modelProbe,
  profileError,
  readProfiles,
  validModel,
  type ModelProfile,
  type ModelParameters,
  type ModelTestResult,
} from "../core/modelProfiles";
import type { Desktop } from "../persistence/ports";
import {
  savePreferences,
  type ModelEdit,
  type ReferenceChange,
} from "./modelPreference";
import type { Services } from "./ports";

export function createModelProfiles(
  disk: Desktop,
  ports: Services,
  authorize?: Authorization,
  diagnostic?: Authorization,
  catalog?: ProviderCatalog,
) {
  const key = "model.local.profiles.v1";
  let before: string | null = null;
  let prepareReferences:
    | ((old: string, next: string) => ReferenceChange | undefined)
    | undefined;
  function bindSlots(prepare: NonNullable<typeof prepareReferences>) {
    prepareReferences = prepare;
  }
  const list = signal<ModelProfile[]>([]),
    message = signal(""),
    locked = signal(false),
    saving = signal(false);
  const loading = signal(true);
  async function reload() {
    if (loading() || saving() || testing()) return false;
    loading.set(true);
    try {
      const raw = await disk.storage.getItem(key);
      // A missing device record on refresh is not consent to clear the list.
      if (raw === null && list().length) throw Error();
      const rows = readProfiles(raw);
      before = raw;
      if (JSON.stringify(rows) !== JSON.stringify(list())) list.set(rows);
      locked.set(false);
      message.set("模型列表已刷新");
      return true;
    } catch {
      locked.set(true);
      message.set("模型列表读取失败，已保留原记录，请重新打开");
      return false;
    } finally {
      loading.set(false);
    }
  }
  // Startup must not subscribe the mounting application to refresh controls.
  const ready = disk.storage
    .getItem(key)
    .then((raw) => {
      list.set(readProfiles(raw));
      before = raw;
    })
    .catch(() => {
      locked.set(true);
      message.set("模型列表读取失败，已保留原记录，请重新打开");
    })
    .finally(() => loading.set(false));

  const cliGroupsFound = signal<CliGroup[]>([]);
  const cliBusy = signal(false);
  const cliAbort = new AbortController();
  cleanup(() => cliAbort.abort());
  let fetching: Promise<number | undefined> | undefined;
  function refreshCli() {
    return fetching ??= scanCli().finally(() => { fetching = undefined; });
  }
  async function scanCli() {
    if (!disk.cli || cliBusy()) return;
    cliBusy.set(true);
    try {
      const bridge = disk.cli;
      const read = () => cliRequest(bridge, cliAbort.signal);
      // Retry a cold helper launch once. Never replay a generation request.
      const groups = cliGroups(await read().catch(async () => {
        cliAbort.signal.throwIfAborted();
        await new Promise((resolve) => setTimeout(resolve, 600));
        return read();
      }));
      cliGroupsFound.set(groups);
      return groups.reduce((sum, group) => sum + group.models.length, 0);
    } finally {
      cliBusy.set(false);
    }
  }
  const options = computed(() => {
    const rows = new Map(list().map((row) => [row.code, row]));
    for (const [code, source] of catalog?.sources() ?? []) {
      if (rows.has(code)) continue;
      const owner = rows.get(source);
      rows.set(code, {
        code, name: codeOnly(code), enabled: true,
        parameters: owner?.parameters ?? {}, wait: owner?.wait ?? 120,
      });
    }
    for (const group of cliGroupsFound()) {
      for (const model of group.models) {
        const code = cliCode(group.provider,model);
        rows.set(code,{code, name: cliNames[group.provider]+" · "+model, enabled:true, parameters:{}, wait:300});
      }
    }
    return [...rows.values()];
  });
  function find(code: string) {
    const key = canonicalModel(code);
    return options().find((row) => row.code === key);
  }
  const enabled = (code: string) =>
    !locked() && (!code || validModel(code)) && find(code)?.enabled !== false;

  async function save(row: ModelProfile | null, original?: ModelProfile, edits: ModelEdit[] = []) {
    if (saving() || loading() || locked() || (!row && !original)) return false;
    if (original && !list().includes(original)) {
      message.set("模型已发生变化，请重新打开");
      return false;
    }
    if (row) {
      const reason = profileError(row);
      if (reason) {
        message.set(reason);
        return false;
      }
      if (list().some((item) => item !== original && item.code === row!.code)) {
        message.set("该接口已有同名模型代码，请编辑已有记录");
        return false;
      }
    }
    if (row && original?.ewId)
      row = { ...row, ewId: original.ewId, ewCreated: original.ewCreated };
    const updated = list().slice();
    if (original)
      updated.splice(updated.indexOf(original), 1, ...(row ? [row] : []));
    else if (row) updated.push(row);
    const raw = JSON.stringify(updated);
    const old = original?.code || row?.code || "";
    const next = row?.enabled ? row.code : "";
    const references = prepareReferences?.(old, next);
    if (prepareReferences && !references) {
      message.set("默认模型设置不可用，请重新核对后重试");
      return false;
    }
    // Commit the list and its choices together. Both new and legacy editors
    // use this method and neither should have to repair bindings afterwards.
    const error = await savePreferences(disk.storage, [
      ...(references?.edits ?? []),
      ...edits,
      {
        key,
        before,
        next: raw,
        busy: (value) => saving.set(value),
        lock: () => locked.set(true),
        commit() {
          before = raw;
          list.set(updated);
          references?.commit();
          if (original && original.code !== row?.code) {
            const retained = new Map(checks());
            retained.delete(original.code);
            checks.set(retained);
          }
        },
      },
    ]);
    message.set(error || (row ? "模型已保存" : "模型已删除"));
    return !error;
  }
  // A draft key belongs only to this one operation, including cancellation.
  // It must not alter the key another call may already have remembered.
  function approval(key?: string): Authorization | undefined {
    const token = key?.trim();
    if (!token) return authorize;
    if (!validApiKey(token)) throw Error("无效的 API Key");
    if (!authorize) throw new DeclinedRequest();
    return (code, body, signal, kind) =>
      authorize(code, body, signal, kind, token);
  }
  function probeGate(code: string, key?: string): Authorization {
    return (id, body, signal, endpoint) => {
      if (!diagnostic || id !== code) throw new DeclinedRequest();
      return diagnostic(id, body, signal, endpoint, key);
    };
  }
  async function discover(
    code: string,
    signal: AbortSignal,
    key?: string,
    image = false,
  ) {
    const load = image ? ports.imageList : ports.textList;
    if (!load) throw Error("当前环境不支持读取模型列表");
    signal.throwIfAborted();
    const items = await load(code, signal, probeGate(code, key));
    signal.throwIfAborted();
    return items;
  }
  async function retrieve(code: string, signal: AbortSignal, key?: string) {
    signal.throwIfAborted();
    if (!ports.textList) throw Error("当前环境不支持读取模型列表");
    const items = await ports.textList(
      code,
      signal,
      isRemote(code) ? approval(key) : undefined,
    );
    signal.throwIfAborted();
    return items;
  }
  async function parameters(code: string, options?: ModelParameters) {
    await ready;
    if (loading() || !code || !enabled(code))
      throw Error("模型已禁用或配置不可用");
    const bridge = disk.cli;
    const cli = cliTarget(code);
    if (cli && bridge && !cliGroupsFound().length) await refreshCli();
    if (cli && (!bridge || !cliGroupsFound().some(g=>g.provider===cli.provider.id && g.models.includes(cli.model)))) throw Error("请先在模型管理发现 CLI 模型");
    // Scene-specific sampling can override the profile but never the gate.
    return {
      ...find(code)?.parameters,
      ...options,
      cli: cli && bridge
        ? (prompt: string, signal = cliAbort.signal) => cliRequest(bridge, signal, code, prompt)
        : undefined,
      authorize: isRemote(code) ? authorize : undefined,
    };
  }
  // The gate applies equally to manually entered model IDs, saved plans, streams and agent tools.
  const services: Services = {
    ...ports,
    textList: (code, signal) => retrieve(code, signal),
    imageList: ports.imageList
      ? (code, signal, _unused, key) =>
          ports.imageList!(code, signal, approval(key))
      : undefined,
    image: ports.image
      ? (code, prompt, options) =>
          ports.image!(code, prompt, { ...options, authorize })
      : undefined,
    async runLocal(code, text, task, options) {
      // Keep local review details outside the provider's generation parameters.
      const { studyReview, ...config } = options ?? {};
      const opts = await parameters(code, config);
      options?.signal?.throwIfAborted();
      const gate = opts.authorize;
      if (studyReview && gate)
        opts.authorize = (id, body, signal, endpoint, token) =>
          gate(id, body, signal, endpoint, token, studyReview);
      return ports.runLocal(code, text, task, opts);
    },
    async streamLocal(code, text, chunk, signal, options) {
      const opts = await parameters(code, options);
      signal.throwIfAborted();
      return ports.streamLocal(code, text, chunk, signal, opts);
    },
    toolChat: ports.toolChat
      ? async (code, text, steps, signal, options, pi) => {
          const opts = await parameters(code, options);
          signal.throwIfAborted();
          return ports.toolChat!(code, text, steps, signal, opts, pi);
        }
      : undefined,
  };
  const testing = signal(""),
    result = signal(""),
    elapsed = signal(0);
  const checks = signal(
    new Map<string, { parameters: string; label: string }>(),
  );
  function checked(row: ModelProfile, label: string) {
    checks.set(
      new Map(checks()).set(row.code, {
        parameters: JSON.stringify(row.parameters),
        label,
      }),
    );
  }
  function status(row: ModelProfile) {
    if (testing() === row.code) return "测试中";
    const last = checks().get(row.code);
    return last?.parameters === JSON.stringify(row.parameters)
      ? last.label
      : "未测试";
  }
  let control: AbortController | undefined;
  function cancel() {
    if (!control) return;
    control.abort();
    control = undefined;
    testing.set("");
    result.set("测试已取消");
  }
  cleanup(cancel);
  async function test(
    row: ModelProfile,
    signal?: AbortSignal,
    key?: string,
    direct = false,
  ): Promise<ModelTestResult | undefined> {
    if (control || signal?.aborted) return;
    const reason = profileError(row);
    if (reason || !row.enabled || !enabled(row.code) || loading()) {
      const message = reason || (loading() ? "模型列表读取中" : "请先启用模型");
      result.set(message);
      return { ok: false, latency: 0, message };
    }
    const request = new AbortController();
    control = request;
    const start = Date.now();
    const timeout = setTimeout(() => request.abort(), row.wait * 1000);
    const stop = () => {
      if (control === request) cancel();
    };
    signal?.addEventListener("abort", stop, { once: true });
    const timer = setInterval(() => {
      if (request === control)
        elapsed.set(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    elapsed.set(0);
    result.set("");
    testing.set(row.code);
    try {
      const remote = isRemote(row.code);
      const response = await ports.runLocal(row.code, modelProbe, "自定义", {
        ...row.parameters,
        authorize: remote
          ? direct
            ? probeGate(row.code, key)
            : approval(key)
          : undefined,
        signal: request.signal,
      });
      if (request !== control) return;
      request.signal.throwIfAborted();
      const latency = Date.now() - start;
      const outcome = "已连接 · " + latency + " ms";
      checked(row, outcome);
      // Do not project any part of an authenticated response into a test card.
      const reply = remote ? undefined : response.output.slice(0, 180);
      const message =
        "测试成功 · " +
        row.name +
        " · " +
        latency +
        " ms" +
        (reply ? " · " + reply : "");
      result.set(message);
      return {
        ok: true,
        message,
        latency,
        outcome,
        reply,
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
      };
    } catch (e) {
      if (request !== control) return;
      const outcome = request.signal.aborted
        ? "测试超时"
        : e instanceof DeclinedRequest
          ? "测试已取消"
          : "未通过";
      if (outcome !== "测试已取消") checked(row, outcome);
      const message =
        outcome === "未通过"
          ? "测试未通过，请检查服务、模型代码、密钥与生成参数"
          : outcome;
      result.set(message);
      return { ok: false, latency: Date.now() - start, outcome, message };
    } finally {
      signal?.removeEventListener("abort", stop);
      clearTimeout(timeout);
      clearInterval(timer);
      if (request === control) {
        control = undefined;
        testing.set("");
      }
    }
  }
  function prepareRestore(rows: ModelProfile[]): ModelEdit {
    if (locked() || loading() || saving() || testing())
      throw Error("模型列表暂不可用");
    const next = JSON.stringify(rows);
    const copy = readProfiles(next);
    return {
      key,
      before,
      next,
      busy: saving.set,
      lock: () => locked.set(true),
      commit() {
        before = next;
        list.set(copy);
        checks.set(new Map());
        result.set("");
        message.set("");
      },
    };
  }
  return {
    cliAvailable: !!disk.cli,
    cliGroupsFound, cliBusy, refreshCli,
    prepareRestore,
    services,
    bindSlots,
    ready,
    reload,
    retrieve,
    discover,
    probe: (row: ModelProfile, signal?: AbortSignal, key?: string) =>
      test(row, signal, key, true),
    list,
    options,
    message,
    locked,
    loading,
    saving,
    save,
    enabled,
    find,
    test,
    cancel,
    elapsed,
    testing,
    result,
    status,
  };
}
