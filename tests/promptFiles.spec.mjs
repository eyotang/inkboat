import { test } from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import { scenes, slotKey } from "../src/core/prompts/catalog.ts";
import {
  baseOf,
  markdown,
  previewMarkdown,
  updated,
  setPrompt,
} from "../src/core/prompts/markdown.ts";
import { exportPromptFiles } from "../src/persistence/promptFiles.ts";

const file = scenes.find((file) => file.id === "editor-selection");
const polish = file.slots.find((part) => part.key === "polish");
const key = slotKey(file.id, polish.key);
const data = () => {
  const library = initial();
  setPrompt(library.promptEdits, file, polish, {
    text: "  保留上文。\n灯。 \n",
    temperature: 0,
  });
  return library;
};

test("全部 17 个场景和 110 段 Markdown 逐项往返，保留中文、多行、变量和零温度", () => {
  const library = data();
  const edits = decode(JSON.stringify(library)).promptEdits;
  let count = 0;
  assert.equal(scenes.length, 17);
  for (const scene of scenes) {
    const raw = markdown(scene, edits);
    const result = previewMarkdown(
      "\ufeff" + raw.replace(/\n/g, "\r\n"),
      edits,
    );
    assert.equal(result.count, scene.slots.length);
    count += result.count;
    assert.deepEqual(result.changes, []);
  }
  assert.equal(count, 110);
  const { changes } = previewMarkdown(markdown(file, edits), {});
  assert.equal(changes.length, 1);
  assert.deepEqual(changes[0].after, edits[key]);
});
test("导入部分段落保留未列出的修改，标记新版默认值，旧版未改提示词按原指纹升级", () => {
  const other = slotKey(file.id, "expand");
  const edits = { [other]: { text: "原扩写", temperature: 0.55 } };
  const raw = [
    "---",
    "id: editor-selection",
    "base: polish=" + baseOf("旧默认"),
    "---",
    "",
    "## 润色指令",
    "",
    "温度：0.7",
    "",
    "使用旧指令",
    "",
  ].join("\n");
  const result = previewMarkdown(raw, edits);
  assert.equal(result.count, 1);
  assert.equal(result.changes.length, 1);
  const { part, after } = result.changes[0];
  assert.equal(updated(part, after), true);
  setPrompt(edits, file, part, after);
  assert.equal(edits[other].text, "原扩写");
  assert.equal(updated(part, edits[key]), true);
  assert.equal(
    previewMarkdown(raw.replace("使用旧指令", "旧默认"), {}).changes.length,
    0,
  );
});
test("文件分段冲突、异常温度、缺少变量或版本标识损坏时拒绝导入且不改书库", () => {
  const library = data(),
    edits = library.promptEdits,
    before = JSON.stringify(library);
  const source = markdown(file, edits);
  for (const raw of [
    source.replace("editor-selection", "missing-scene"),
    source.replace("## 润色指令", "## 未知段"),
    source.replace("## 润色指令", "## 扩写指令"),
    source.replace("温度：0\n", "温度：3\n"),
    source.replace("温度：0\n", "温度：-\n"),
    source.replaceAll("{{口吻}}", ""),
    source.replace("base: ", "base: ? "),
  ])
    assert.throws(() => previewMarkdown(raw, edits));
  assert.equal(JSON.stringify(library), before);
  assert.throws(
    () => markdown(file, { [key]: { text: "正文\n## 冲突", temperature: 0 } }),
    /保留/,
  );
  edits[key].base = "??";
  assert.throws(() => decode(JSON.stringify(library)), /提示词/);
});
test("每次导出到独立的应用子目录，验证写入，不覆盖此前的文件", async () => {
  const files = new Map();
  const disk = {
    dataDir: "app",
    ensureDirectory: async (path) =>
      assert.ok(path.startsWith("app/砚舟提示词")),
    atomic: async (path, text) => files.set(path, text),
    readText: async (path) => files.get(path),
  };
  const first = await exportPromptFiles(disk, {});
  const original = first + "/" + file.name + ".md";
  files.set(original, "本机的外部修改");
  const second = await exportPromptFiles(disk, data().promptEdits);
  assert.notEqual(first, second);
  assert.equal(files.size, 34);
  assert.equal(files.get(original), "本机的外部修改");
  assert.match(files.get(second + "/" + file.name + ".md"), /保留上文/);
  await assert.rejects(
    exportPromptFiles({ ...disk, readText: async () => "" }, {}),
    /校验失败/,
  );
});
