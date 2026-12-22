import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { scenes, slotKey } from "../src/core/prompts/catalog.ts";
import { markdown, setPrompt } from "../src/core/prompts/markdown.ts";
import {
  parseWorking,
  updateWorking,
  adoptWorking,
} from "../src/core/prompts/working.ts";
import { createPromptSync } from "../src/persistence/promptSync.ts";

const root = "synthetic/data/砚舟提示词";
const path = (file) => root + "/" + file.name + ".md";
const polish = scenes.find((f) => f.id === "editor-selection");
const part = polish.slots.find((s) => s.key === "polish");
const key = slotKey(polish.id, part.key);
function change(text, temperature = 0) {
  const edits = {};
  setPrompt(edits, polish, part, { text, temperature });
  return edits;
}
function mock() {
  const files = new Map(),
    metadata = new Map(),
    writes = [],
    reads = [];
  let warning = "";
  const disk = {
    dataDir: "synthetic/data",
    ensureDirectory: async (dir) => assert.equal(dir, root),
    storage: {
      getItem: async (key) => metadata.get(key) ?? null,
      setItem: async (key, value) => metadata.set(key, value),
    },
    fingerprint: (text) => createHash("sha256").update(text).digest("hex"),
    async droppedSize(name) {
      if (!files.has(name))
        throw Object.assign(new Error("missing"), { code: "ENOENT" });
      return Buffer.byteLength(files.get(name));
    },
    async readBytes(name) {
      reads.push(name);
      return Buffer.from(files.get(name));
    },
    async comparePromptFile(id, expected, raw) {
      const name = path(scenes.find((f) => f.id === id));
      if ((files.get(name) ?? null) !== expected) return false;
      writes.push(name);
      files.set(name, raw);
      return true;
    },
  };
  const create = () =>
    createPromptSync(disk, (value) => {
      warning = value;
    });
  return {
    disk,
    files,
    metadata,
    reads,
    writes,
    create,
    warning: () => warning,
  };
}

test("首次按书库补建缺失的文件，未接管同名旧文件，删除一份后只重建这一份", async () => {
  const env = mock(),
    one = path(scenes[0]),
    old = markdown(scenes[0], {});
  env.files.set(one, old);
  const edits = change("先写近景");
  let sync = env.create();
  assert.equal(await sync.prepare(edits), false);
  assert.equal(env.writes.length, 16);
  assert.equal(env.files.size, 17);
  assert.equal(env.files.get(path(polish)), markdown(polish, edits));
  assert.ok(!env.reads.includes(one));
  assert.match(env.warning(), /未接管/);
  await sync.write(scenes[0], {});
  assert.equal(env.files.get(one), old);
  assert.equal(env.writes.length, 16);
  assert.ok(!JSON.stringify([...env.metadata]).includes("近景"));
  env.files.delete(path(polish));
  sync = env.create();
  await sync.prepare(edits);
  assert.equal(env.writes.length, 17);
  assert.equal(env.files.get(path(polish)), markdown(polish, edits));
});

test("完整工作文档在重开时采用外部文本和零温度，保留 BOM、换行、说明及其余 16 份文件", async () => {
  const env = mock(),
    sync = env.create();
  assert.equal(await sync.prepare({}), false);
  assert.equal(env.files.size, 17);
  assert.equal(env.warning(), "");
  const manual = change("海面\n\n保持原有缩进  \n");
  const external =
    "\ufeff" +
    markdown(polish, manual)
      .replace("> 按", "> 留给作者的提示\n> 按")
      .replaceAll("\n", "\r\n");
  env.files.set(path(polish), external);
  const edits = {};
  const next = env.create();
  assert.equal(await next.prepare(edits), true);
  assert.deepEqual(edits, manual);
  await next.loaded(true);
  assert.equal(env.files.get(path(polish)), external);
  assert.equal(env.writes.length, 17);
  const changed = change("改写这一段", 1.25);
  await next.write(polish, changed);
  const after = env.files.get(path(polish));
  assert.equal(env.warning(), "");
  assert.ok(after.startsWith("\ufeff"));
  assert.ok(after.includes("> 留给作者的提示\r\n"));
  assert.ok(!after.replaceAll("\r\n", "").includes("\n"));
  assert.equal(parseWorking(polish, after, changed).preview.changes.length, 0);
  assert.equal(env.writes.length, 18);
  assert.equal(await env.create().prepare(changed), false);
  assert.equal(env.warning(), "");
});

test("正文与温度、未知段、同名段、版本、场景或编码异常时整份拒绝，其他场景可正常保存", async () => {
  const env = mock(),
    source = markdown(polish, change("别的文本"));
  await env.create().prepare({});
  for (const invalid of [
    source.replace("id: editor-selection", "id: editor-autocomplete"),
    source.replace(
      "id: editor-selection",
      "id: editor-selection\nid: editor-selection",
    ),
    source.replace("## 润色指令", "## 不认识"),
    source.replace("## 润色指令", "## 扩写指令"),
    source.slice(0, source.lastIndexOf("## ")),
    source.replace("温度：0\n", ""),
    source.replace("温度：0\n", "温度：0x1\n"),
    source.replace("温度：0\n", "温度：2.1\n"),
    source.replace("base: ", "base: unknown=abc "),
    source.replaceAll("{{口吻}}", ""),
    source.replace("别的文本", ""),
    Buffer.from([0xff, 0xff, 0]),
  ]) {
    env.files.set(path(polish), invalid);
    const edits = {};
    const sync = env.create();
    assert.equal(await sync.prepare(edits), false);
    assert.deepEqual(edits, {});
    assert.match(env.warning(), /编辑器-划词处理/);
    await sync.write(polish, change("书库版本"));
    assert.equal(env.files.get(path(polish)), invalid);
  }
  const copy = env.create();
  await copy.prepare({});
  const file = scenes[0],
    s = file.slots[0];
  const other = {};
  setPrompt(other, file, s, { text: "完整文本" });
  await copy.write(file, other);
  assert.equal(env.files.get(path(file)), markdown(file, other));
  assert.match(env.warning(), /编辑器-划词处理/);
});

test("写入前文件有外部变更，两份都留存。重启不覆盖同样变过的书库，手动采用后可继续写入", async () => {
  const env = mock(),
    sync = env.create();
  await sync.prepare({});
  const external = markdown(polish, change("来自外部"));
  const edits = change("来自书库");
  env.files.set(path(polish), external);
  await sync.write(polish, edits);
  assert.equal(env.files.get(path(polish)), external);
  assert.match(env.warning(), /导入 Markdown/);
  const next = env.create();
  assert.equal(await next.prepare(edits), false);
  assert.equal(edits[key].text, "来自书库");
  assert.match(env.warning(), /不一致/);
  adoptWorking(edits, parseWorking(polish, external, edits));
  await next.write(polish, edits);
  assert.equal(env.warning(), "");
  assert.equal(env.writes.length, 17);
  await next.write(polish, {});
  assert.equal(env.files.get(path(polish)), markdown(polish, {}));
  assert.equal(env.writes.length, 18);
});

test("提交前的同名抢写被拒绝，失效的外部改动不作为新基线", async () => {
  const env = mock(),
    sync = env.create();
  const publish = env.disk.comparePromptFile;
  const external = markdown(polish, change("刚刚写入"));
  env.disk.comparePromptFile = async (id, ...rest) => {
    if (id === polish.id) env.files.set(path(polish), external);
    return publish(id, ...rest);
  };
  await sync.prepare({});
  assert.match(env.warning(), /不一致/);
  assert.equal(env.files.get(path(polish)), external);
  assert.equal(env.writes.length, 16);
  env.files.delete(path(polish));
  env.disk.comparePromptFile = publish;
  await sync.prepare({});
  env.disk.comparePromptFile = async (id, ...rest) => {
    env.files.set(path(polish), external);
    return publish(id, ...rest);
  };
  await sync.write(polish, change("本地提交"));
  assert.match(env.warning(), /不一致/);
  assert.equal(env.files.get(path(polish)), external);
  const next = env.create();
  const edits = {};
  assert.equal(await next.prepare(edits), true);
  env.files.set(path(polish), markdown(polish, change("再次改动")));
  await next.loaded(true);
  assert.match(env.warning(), /不一致/);
  assert.equal(await env.create().prepare(edits), false);
  assert.equal(edits[key].text, "刚刚写入");
});

test("写入书库失败时不推进外部版本，工作目录不可用时不修改书库", async () => {
  const env = mock();
  await env.create().prepare({});
  env.files.set(path(polish), markdown(polish, change("外读候选")));
  const next = env.create();
  assert.equal(await next.prepare({}), true);
  await next.loaded(false);
  const edits = {},
    retry = env.create();
  assert.equal(await retry.prepare(edits), true);
  await retry.loaded(true);
  assert.equal(edits[key].text, "外读候选");
  assert.equal(await env.create().prepare(edits), false);
  assert.equal(env.warning(), "");
  env.disk.ensureDirectory = async () => {
    throw Error("denied");
  };
  const blocked = env.create();
  assert.equal(await blocked.prepare(edits), false);
  assert.equal(blocked.enabled(), false);
  assert.match(env.warning(), /继续保存在书库/);
  env.disk.dataDir = null;
  assert.equal(await env.create().prepare(edits), false);
  assert.equal(env.writes.length, 17);
});

test("17 个场景整份写回与逐段还原，所有 110 段均保留输入与变量", () => {
  for (const file of scenes) {
    const original = markdown(file, {}),
      edits = {};
    for (const s of file.slots) {
      setPrompt(edits, file, s, {
        text: "# 改写\n" + s.defaultText + "\n ",
        temperature: s.defaultTemperature === undefined ? undefined : 0,
      });
    }
    const document = updateWorking(file, original, edits);
    assert.equal(document, markdown(file, edits));
    assert.equal(parseWorking(file, document, edits).preview.changes.length, 0);
    assert.equal(updateWorking(file, document, {}), original);
  }
});

test("安全 ZIP 工作快照保留注释和换行，未确认或提交失败不发布", async () => {
  const env = mock(),
    sync = env.create();
  const before = change("旧的提示词", 0.15),
    after = change("新的提示词", 1.35);
  await sync.prepare(before);
  const raw =
    "\uFEFF" +
    markdown(polish, after)
      .replaceAll("\n", "\r\n")
      .replace("# base", "# 我的备注\r\n# base");
  const docs = await sync.archive(before);
  docs[polish.name + ".md"] = raw;
  const next = { ...before };
  const finish = await sync.plan(docs, true, next);
  assert.equal(next[key].text, "新的提示词");
  assert.equal(env.files.get(path(polish)), markdown(polish, before));
  assert.deepEqual(await finish(), {
    written: 17,
    kept: 0,
    failed: 0,
    moved: 0,
  });
  assert.equal((await sync.archive(next))[polish.name + ".md"], raw);
  const reloaded = env.create();
  assert.equal(await reloaded.prepare(next), false);
  assert.equal(env.warning(), "");
  const undo = await reloaded.plan({}, true, before, next);
  assert.equal((await undo()).failed, 0);
  assert.equal(env.files.get(path(polish)), markdown(polish, before));
});

test("合并保留本机同名文件，只补缺，额外技能文档不作为场景", async () => {
  const env = mock(),
    skill = "skills/春江/SKILL.md";
  const docs = { [skill]: "旧技能文档" };
  env.disk.promptExtras = async () => ({ ...docs });
  env.disk.comparePromptExtra = async (root, name, expected, text) => {
    if ((docs[name] ?? null) !== expected) return false;
    docs[name] = text;
    return true;
  };
  const sync = env.create(),
    edits = change("本机编辑", 0);
  await sync.prepare(edits);
  const incoming = await sync.archive(edits);
  incoming[polish.name + ".md"] = markdown(polish, change("外部编辑"));
  incoming[skill] = "新技能文档";
  incoming["skills/春江/说明.txt"] = "参考资料";
  env.files.delete(path(scenes[0]));
  const apply = await sync.plan(incoming, false, edits);
  assert.deepEqual(await apply(), {
    kept: 17,
    written: 2,
    failed: 0,
    moved: 0,
  });
  assert.equal(edits[key].text, "本机编辑");
  assert.equal(docs[skill], "旧技能文档");
  assert.equal(docs["skills/春江/说明.txt"], "参考资料");
  assert.equal(env.files.get(path(scenes[0])), markdown(scenes[0], {}));
});

test("预检前或提交后外部修改不会被覆盖，冲突阻止生成不完整的安全包", async () => {
  const env = mock(),
    sync = env.create();
  await sync.prepare({});
  const docs = await sync.archive({});
  docs[polish.name + ".md"] = markdown(polish, change("来自备份"));
  const finish = await sync.plan(docs, true, {});
  env.files.set(path(polish), "外部修改");
  assert.equal((await finish()).failed, 1);
  assert.equal(env.files.get(path(polish)), "外部修改");
  await assert.rejects(sync.archive({}), /提示词/);
  await assert.rejects(sync.plan(docs, true, {}), /工作文件有变化/);
});

test("覆盖只计入备份提供的文件，缺失的内置场景复位，多余文档退出工作目录", async () => {
  const env = mock();
  const foreign = "skills/旧稿/说明.txt";
  let retired = false;
  env.disk.promptExtras = async () => ({ [foreign]: "旧稿" });
  env.disk.comparePromptExtra = async (dir, name, expected, text) => {
    assert.equal(name, foreign);
    assert.equal(expected, "旧稿");
    assert.equal(text, null);
    retired = true;
    return true;
  };
  const sync = env.create(),
    edits = change("私有稿件");
  await sync.prepare(edits);
  const first = scenes[0];
  const apply = await sync.plan(
    { [first.name + ".md"]: markdown(first, {}) },
    true,
    edits,
  );
  assert.equal(retired, false);
  assert.deepEqual(edits, {});
  assert.deepEqual(await apply(), { kept: 0, written: 1, failed: 0, moved: 1 });
  assert.equal(retired, true);
  assert.equal(env.files.get(path(polish)), markdown(polish, {}));
});
