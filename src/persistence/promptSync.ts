import {
  documentKey,
  documentName,
  documentScene,
  type PromptDocuments,
} from "../core/prompts/documents.ts";
import { scenes, type PromptEdits } from "../core/prompts/catalog.ts";
import { markdown } from "../core/prompts/markdown.ts";
import type { PromptFileDef } from "../core/prompts/types.ts";
import {
  parseWorking,
  workingValues,
  adoptWorking,
  updateWorking,
} from "../core/prompts/working.ts";
import type { Desktop } from "./ports.ts";

type Port = Pick<
  Desktop,
  | "dataDir"
  | "storage"
  | "ensureDirectory"
  | "readBytes"
  | "droppedSize"
  | "comparePromptFile"
  | "promptExtras"
  | "comparePromptExtra"
  | "fingerprint"
>;
type Stamp = { local: string; raw: string };
const key = (file: PromptFileDef) => "prompt.working.v1." + file.id;
const limit = 8 * 1024 * 1024;
const conflict = "文件和书库版本不一致";
const invalid = "Markdown 格式或分段异常";
const failed = "未能读取或校验工作文件";

// Deliberately separate from the dated exports. An existing filename is
// never proof of ownership. Only files we created and verified are tracked.
export function createPromptSync(
  disk: Port,
  report: (message: string) => void,
) {
  const root = disk.dataDir ? disk.dataDir + "/砚舟提示词" : "";
  const tracked = new Map<string, Stamp>(),
    pending = new Map<string, Stamp>();
  const issues = new Map<string, string>();
  let enabled = false;
  const path = (file: PromptFileDef) => root + "/" + file.name + ".md";
  const local = (file: PromptFileDef, edits: PromptEdits) =>
    disk.fingerprint(workingValues(file, edits));
  function announce() {
    const messages = [...issues.values()];
    if (!messages.length) {
      report("");
      return;
    }
    const more = messages.length > 2 ? "等 " + messages.length + " 个场景" : "";
    report(
      messages.slice(0, 2).join("；") +
        more +
        "。书库和文件均保留。请核对工作目录，手动导入 Markdown 采用文件版，或移走有冲突的文件后重启，按书库补建。",
    );
  }
  function problem(file: PromptFileDef, reason: string) {
    issues.set(file.id, "「" + file.name + "」" + reason);
  }
  async function length(file: PromptFileDef) {
    try {
      return await disk.droppedSize(path(file));
    } catch (e) {
      if ((e as { code?: string })?.code === "ENOENT") return null;
      throw e;
    }
  }
  async function read(file: PromptFileDef, size: number | null) {
    if (size === null || size > limit) throw Error(failed);
    const bytes = await disk.readBytes(path(file));
    if (bytes.length !== size) throw Error(failed);
    const bom = bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return bom && !text.startsWith("\uFEFF") ? "\uFEFF" + text : text;
  }
  async function stamp(file: PromptFileDef): Promise<Stamp | null> {
    const raw = await disk.storage.getItem(key(file));
    if (raw === null) return null;
    const value = JSON.parse(raw);
    if (
      !/^[a-f0-9]{64}$/.test(value?.raw) ||
      !/^[a-f0-9]{64}$/.test(value?.local)
    )
      throw Error(failed);
    return value;
  }
  async function mark(file: PromptFileDef, record: Stamp) {
    const raw = JSON.stringify(record);
    await disk.storage.setItem(key(file), raw);
    if ((await disk.storage.getItem(key(file))) !== raw) throw Error(failed);
    tracked.set(file.id, record);
    issues.delete(file.id);
  }
  async function publish(
    file: PromptFileDef,
    expected: string | null,
    text: string,
    logical: string,
  ) {
    if (
      new TextEncoder().encode(text).length > limit ||
      !(await disk.comparePromptFile!(file.id, expected, text))
    ) {
      problem(file, conflict);
      return;
    }
    const reread = await read(file, await length(file));
    if (reread !== text) {
      problem(file, conflict);
      return;
    }
    await mark(file, { local: logical, raw: disk.fingerprint(text) });
  }
  async function initialize(file: PromptFileDef, edits: PromptEdits) {
    const previous = await stamp(file),
      size = await length(file);
    const logical = local(file, edits);
    if (size === null) {
      const text = markdown(file, edits);
      if (parseWorking(file, text, edits).preview.changes.length)
        throw Error(failed);
      return publish(file, null, text, logical);
    }
    if (!previous) {
      problem(file, "已有同名文件，未接管");
      return;
    }
    tracked.set(file.id, previous);
    const raw = await read(file, size),
      digest = disk.fingerprint(raw);
    if (previous.raw === digest && previous.local === logical) return;
    let doc;
    try {
      doc = parseWorking(file, raw, edits);
    } catch {
      problem(file, invalid);
      return;
    }
    if (!doc.preview.changes.length) {
      await mark(file, { local: logical, raw: digest });
      return;
    }
    // A restored book library has its own version of the templates. Do not
    // automatically replace it, even if the on-disk side looks older.
    if (previous.local !== logical || previous.raw === digest) {
      problem(file, conflict);
      return;
    }
    adoptWorking(edits, doc);
    pending.set(file.id, { local: local(file, edits), raw: digest });
  }
  async function prepare(edits: PromptEdits) {
    if (!root || !disk.comparePromptFile) return false;
    enabled = false;
    tracked.clear();
    pending.clear();
    issues.clear();
    try {
      await disk.ensureDirectory(root);
    } catch {
      report("工作目录不可用，提示词继续保存在书库中。");
      return false;
    }
    enabled = true;
    for (const file of scenes) {
      try {
        await initialize(file, edits);
      } catch {
        problem(file, failed);
      }
    }
    announce();
    return pending.size > 0;
  }
  // The app has now durably committed the merged library. A failed commit
  // leaves the last common ancestor intact for another attempt at startup.
  async function loaded(success: boolean) {
    for (const file of scenes) {
      const next = pending.get(file.id);
      if (!next) continue;
      try {
        if (!success) {
          problem(file, "书库写入失败");
          continue;
        }
        if (
          disk.fingerprint(await read(file, await length(file))) !== next.raw
        ) {
          problem(file, conflict);
          continue;
        }
        await mark(file, next);
      } catch {
        problem(file, failed);
      }
    }
    pending.clear();
    announce();
  }
  async function write(file: PromptFileDef, edits: PromptEdits) {
    if (!enabled || !scenes.includes(file)) return;
    const prior = tracked.get(file.id);
    if (!prior) return;
    try {
      await disk.ensureDirectory(root);
      const logical = local(file, edits);
      const raw = await read(file, await length(file));
      const digest = disk.fingerprint(raw);
      const recorded = await stamp(file);
      // A confirmed import may have resolved an earlier conflict. Acknowledge
      // a matching document without writing any bytes to it.
      if (!parseWorking(file, raw, edits).preview.changes.length) {
        await mark(file, { raw: digest, local: logical });
        return;
      }
      if (
        issues.has(file.id) ||
        digest !== prior.raw ||
        recorded?.raw !== prior.raw ||
        recorded.local !== prior.local
      ) {
        problem(file, conflict);
        return;
      }
      const next = updateWorking(file, raw, edits);
      await publish(file, raw, next, logical);
    } catch {
      problem(file, failed);
    } finally {
      announce();
    }
  }
  async function extras() {
    try {
      return enabled && disk.promptExtras ? await disk.promptExtras(root) : {};
    } catch {
      throw Error("提示词目录存在异常文件，未能读取文档");
    }
  }
  async function archive(edits: PromptEdits) {
    const docs: PromptDocuments = await extras();
    for (const file of scenes) {
      try {
        const size = enabled ? await length(file) : null;
        const raw =
          size === null ? markdown(file, edits) : await read(file, size);
        const parsed = parseWorking(file, raw, edits);
        if (parsed.preview.changes.length) throw Error();
        docs[documentName(file)] = raw;
      } catch {
        throw Error(
          "提示词「" + file.name + "」与工作文件不一致，请核对后再备份",
        );
      }
    }
    return docs;
  }
  // Plan against the existing files before committing the library. Publish
  // only once the primary is durable, with the same CAS as an editor save.
  async function plan(
    docs: PromptDocuments,
    replace: boolean,
    edits: PromptEdits,
    before?: PromptEdits,
  ) {
    const jobs: (() => Promise<boolean>)[] = [];
    const resets = new Set<number>(),
      retired = new Set<number>();
    let kept = 0;
    const managed = Object.keys(docs).some((name) => !!documentScene(name));
    for (const file of scenes) {
      const name = documentName(file);
      const supplied = Object.hasOwn(docs, name);
      if (!supplied && !(replace && managed) && !before) continue;
      if (before && workingValues(file, before) === workingValues(file, edits))
        continue;
      try {
        const size = enabled ? await length(file) : null;
        if (
          !replace &&
          (size !== null ||
            file.slots.some((part) =>
              Object.hasOwn(edits, file.id + "." + part.key),
            ))
        ) {
          kept++;
          continue;
        }
        const raw = size === null ? null : await read(file, size);
        const text = before
          ? markdown(file, edits)
          : supplied
            ? docs[name]
            : markdown(file, {});
        const doc = parseWorking(file, text, edits);
        if (!before) adoptWorking(edits, doc);
        if (!enabled) continue;
        if (raw !== null && raw !== text) {
          const previous = tracked.get(file.id);
          if (
            issues.has(file.id) ||
            !previous ||
            previous.raw !== disk.fingerprint(raw)
          )
            throw Error();
        }
        if (!supplied) resets.add(jobs.length);
        const logical = local(file, edits);
        jobs.push(async () => {
          if (raw === text) {
            if ((await read(file, await length(file))) !== text) return false;
            await mark(file, { raw: disk.fingerprint(text), local: logical });
          } else await publish(file, raw, text, logical);
          return !issues.has(file.id);
        });
      } catch {
        throw Error("提示词「" + file.name + "」工作文件有变化，请核对后重试");
      }
    }
    const supplemental = Object.entries(docs).filter(
      ([name]) => !documentScene(name),
    );
    if (supplemental.length || (managed && replace)) {
      const existing = await extras();
      const names = new Map(
        Object.keys(existing).map((name) => [documentKey(name), name]),
      );
      for (const [name, text] of supplemental) {
        const prior = names.get(documentKey(name));
        if (!replace && prior) {
          kept++;
          continue;
        }
        jobs.push(
          async () =>
            !!enabled &&
            !!disk.comparePromptExtra &&
            (await disk.comparePromptExtra(
              root,
              prior ?? name,
              prior ? existing[prior] : null,
              text,
            )),
        );
      }
      if (replace) {
        const incoming = new Set(
          supplemental.map(([name]) => documentKey(name)),
        );
        for (const [key, name] of names) {
          if (incoming.has(key)) continue;
          retired.add(jobs.length);
          jobs.push(
            async () =>
              !!disk.comparePromptExtra &&
              (await disk.comparePromptExtra(root, name, existing[name], null)),
          );
        }
      }
    }
    return async () => {
      let written = 0,
        failed = 0,
        moved = 0;
      for (const [index, job] of jobs.entries()) {
        try {
          if (!(await job())) failed++;
          else if (retired.has(index)) moved++;
          else if (!resets.has(index)) written++;
        } catch {
          failed++;
        }
      }
      announce();
      return { written, kept, failed, moved };
    };
  }
  return {
    prepare,
    loaded,
    write,
    archive,
    plan,
    root,
    enabled: () => enabled,
  };
}
