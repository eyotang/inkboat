import { DeclinedRequest, isRemote } from "../core/providers";
import { signal } from "nsh";
import type { Disk } from "../persistence/ports";
import {
  maxRecords,
  mergeInvocations,
  numberInvocations,
  readInvocations,
  recordMetadata,
  recordText,
  type Invocation,
  type InvocationPreview,
} from "../core/records";
import { modelProbe } from "../core/modelProfiles";
import type { Session } from "./session";
import type { Services } from "./ports";

const key = "ai.invocations.v1";
type Result =
  | string
  | {
      inputTokens: number;
      outputTokens: number;
      answer?: string;
      output?: string;
    };
const count = (n: number) => (Number.isSafeInteger(n) && n > 0 ? n : 0);

// Session previews stay ephemeral unless the user opts in or imports a ledger.
// A failed log write must never invalidate a model reply or a manuscript save.
export function createRecords(disk: Disk, session: Session, ports: Services) {
  const rows = signal<Invocation[]>([]);
  const notice = signal("");
  const loading = signal(true);
  const retain = signal(false),
    saving = signal(true);
  const preference = "ai.invocations.retain";
  void disk.storage
    .getItem(preference)
    .then((v) => retain.set(v === "1"))
    .catch(() => notice.set("读取调用记录偏好失败"))
    .finally(() => saving.set(false));
  async function toggle() {
    if (saving()) return;
    saving.set(true);
    try {
      const value = retain() ? "0" : "1";
      await disk.storage.setItem(preference, value);
      if ((await disk.storage.getItem(preference)) !== value) throw Error();
      retain.set(value === "1");
    } catch {
      notice.set("调用记录偏好未保存。");
    } finally {
      saving.set(false);
    }
  }
  const previews = new WeakMap<Invocation, InvocationPreview>();
  const preview = (row: Invocation) => row.ledger?.text ?? previews.get(row);
  let locked = false;
  let pending = disk.storage
    .getItem(key)
    .then((raw) => {
      const history = numberInvocations(readInvocations(raw));
      rows.set([...rows(), ...history].slice(0, maxRecords));
    })
    .catch(() => {
      locked = true;
      notice.set("旧调用记录读取失败，已保留原记录。本次仅在窗口中显示。");
    })
    .finally(() => loading.set(false));
  function save() {
    pending = pending
      .then(async () => {
        if (locked) return;
        const completed = rows().filter((r) => r.status !== "生成中");
        await disk.storage.setItem(
          key,
          JSON.stringify(completed.map(recordMetadata)),
        );
        notice.set("");
      })
      .catch(() => notice.set("调用记录未保存。请检查设备空间。"));
  }
  async function snapshot() {
    await pending;
    if (locked) throw Error("AI 调用记录未就绪");
    return numberInvocations(rows().filter((r) => r.status !== "生成中"));
  }
  const previousKey = (path: string) => "ai.before." + disk.fingerprint(path);
  async function remember(path: string) {
    const raw = JSON.stringify(await snapshot());
    await disk.storage.setItem(previousKey(path), raw);
    if ((await disk.storage.getItem(previousKey(path))) !== raw)
      throw Error("AI 调用记录快照校验失败");
  }
  async function previous(path: string) {
    const raw = await disk.storage.getItem(previousKey(path));
    return raw == null ? undefined : readInvocations(raw);
  }
  function restore(incoming: Invocation[], replace: boolean) {
    const operation = pending.then(async () => {
      if (locked) throw Error("AI 调用记录读取失败");
      const before = rows();
      const result = mergeInvocations(
        replace ? [] : before.filter((r) => r.status !== "生成中"),
        incoming,
      );
      const raw = JSON.stringify(result.rows.map(recordMetadata));
      const prior = await disk.storage.getItem(key);
      if (rows() !== before) throw Error("调用记录已变化");
      try {
        await disk.storage.setItem(key, raw);
        if ((await disk.storage.getItem(key)) !== raw) throw Error();
      } catch (error) {
        if ((await disk.storage.getItem(key)) === raw) {
          if (prior === null) await disk.storage.removeItem(key);
          else await disk.storage.setItem(key, prior);
        }
        throw error;
      }
      // Calls started or finished while the storage write was in flight
      // must survive replacement. Their queued save runs after this one.
      const existing = new Set(before.filter((r) => r.status !== "生成中"));
      const recent = rows().filter((r) => !existing.has(r));
      rows.set([...recent, ...result.rows].slice(0, maxRecords));
      notice.set("");
      return result;
    });
    pending = operation.then(
      () => {},
      () => notice.set("AI 调用记录未恢复，请核对原记录。"),
    );
    return operation;
  }
  async function track<T extends Result>(
    task: string,
    model: string,
    run: () => Promise<T>,
    signal?: AbortSignal,
    image = false,
    b: { localBookId: number; name: string } = session.b(),
    input = "",
  ) {
    const row = recordMetadata({
      book: b.name,
      bookId: b.localBookId,
      task,
      model,
      start: Date.now(),
      duration: 0,
      status: "生成中",
      inputTokens: 0,
      outputTokens: 0,
      image,
    });
    const privateChat = task === "微信助手";
    const saveText = retain() && !privateChat;
    const detail = { input: privateChat ? "" : recordText(input), output: "" };
    if (!privateChat) previews.set(row, detail);
    rows.set([row, ...rows()].slice(0, maxRecords));
    const finished = { ...row };

    try {
      const result = await run();
      finished.status = signal?.aborted ? "已取消" : "成功";
      if (typeof result !== "string") {
        finished.inputTokens = count(result.inputTokens);
        finished.outputTokens = count(result.outputTokens);
        const output = result.output ?? result.answer ?? "";
        // A test server can echo authorization headers. Keep only its usage.
        if (!privateChat)
          detail.output =
            task === "连接测试" && isRemote(model) ? "" : recordText(output);
        // Follow the upstream 1.7 chars/token estimate for text without
        // usage. Never invent an image cost or a connection test's usage.
        if (
          finished.status === "成功" &&
          !finished.inputTokens &&
          !finished.outputTokens &&
          task !== "连接测试" &&
          output &&
          input
        ) {
          finished.inputTokens = Math.round(input.length / 1.7);
          finished.outputTokens = Math.round(output.length / 1.7);
          finished.estimated = true;
        }
      }
      return result;
    } catch (e) {
      if (e instanceof DeclinedRequest) detail.input = "";
      finished.status =
        signal?.aborted || e instanceof DeclinedRequest ? "已取消" : "失败";
      throw e;
    } finally {
      finished.duration = Math.max(0, Date.now() - row.start);
      const numbered = numberInvocations([
        ...rows().filter((r) => r.ledger),
        finished,
      ]).pop()!;
      if (!privateChat) previews.set(numbered, detail);
      if (saveText && retain() && (detail.input || detail.output))
        numbered.ledger!.text = detail;
      rows.set(rows().map((r) => (r === row ? numbered : r)));
      save();
    }
  }
  const services: Services = {
    ...ports,
    runLocal: (model, idea, task, opts) => {
      const { recordBook, ...options } = opts ?? {};
      return track(
        opts?.workflowScene ??
          (task === "自定义" && idea === modelProbe ? "连接测试" : task),
        model,
        () => ports.runLocal(model, idea, task, opts ? options : undefined),
        opts?.signal,
        false,
        recordBook,
        idea,
      );
    },
    streamLocal: (model, text, chunk, signal, opts) => {
      const { recordBook, ...options } = opts ?? {};
      return track(
        opts?.workflowScene ?? "行内续写",
        model,
        () =>
          ports.streamLocal(
            model,
            text,
            chunk,
            signal,
            opts ? options : undefined,
          ),
        signal,
        false,
        recordBook,
        text,
      );
    },
    toolChat: ports.toolChat
      ? (model, text, steps, signal, opts, pi) =>
          track(
            "Agent 写作",
            model,
            () => ports.toolChat!(model, text, steps, signal, opts, pi),
            signal,
            false,
            undefined,
            text,
          )
      : undefined,
    image: ports.image
      ? (model, prompt, opts) => {
          const { recordBook, ...options } = opts;
          return track(
            { character: "角色立绘", world: "世界地图", cover: "封面制作" }[
              options.scene
            ],
            model,
            () => ports.image!(model, prompt, options),
            options.signal,
            true,
            recordBook,
            prompt,
          );
        }
      : undefined,
    cover: ports.cover
      ? (...args) =>
          track(
            "封面制作",
            "Stable Diffusion",
            () => ports.cover!(...args),
            args[2]?.signal,
            true,
            undefined,
            args[0],
          )
      : undefined,
  };
  return {
    rows,
    notice,
    loading,
    preview,
    services,
    retain,
    saving,
    toggle,
    snapshot,
    remember,
    previous,
    restore,
  };
}
