import { test } from "node:test";
import assert from "node:assert/strict";
import { scenes } from "../src/core/prompts/catalog.ts";
import { markdown } from "../src/core/prompts/markdown.ts";
import {
  readPromptArchive,
  writePromptArchive,
} from "../src/exchange/promptArchive.ts";
import { initial } from "../src/core/library.ts";
import {
  exportArchive,
  importArchive,
  unpack,
} from "../src/exchange/archive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
const encode = (text) => new TextEncoder().encode(text);
const name = scenes[0].name + ".md",
  key = "editor-autocomplete.nextBeat";
const docs = (text) => ({
  [name]: markdown(scenes[0], { [key]: { text, temperature: 0 } }),
  "skills/春江/说明.TXT": "文档",
});
const zip = (text) =>
  exportArchive(
    initial(),
    undefined,
    true,
    true,
    undefined,
    undefined,
    true,
    docs(text),
  );
test("全量 ZIP 保留提示词温度零、检查清单，多个来源共用当前已核对的工作文件", () => {
  const inputs = [zip("第一版"), zip("第二版")];
  assert.throws(() => combineArchives(inputs), /提示词/);
  const updated = inputs.map((bytes, i) =>
    exportArchive(
      importArchive(bytes, "batch" + i).data,
      bytes,
      true,
      true,
      undefined,
      undefined,
      !i,
      docs("定稿"),
    ),
  );
  const output = combineArchives(updated),
    a = unpack(output);
  assert.equal(a.meta.includesPrompts, true);
  assert.ok(a.meta.checksums["prompts/" + name]);
  const result = importArchive(output, "merged");
  assert.equal(result.documents.edits[key].text, "定稿");
  assert.equal(result.documents.edits[key].temperature, 0);
  assert.equal(result.items.prompts, 2);
  assert.equal(result.documents.docs["skills/春江/说明.TXT"], "文档");
  assert.equal(
    importArchive(inputs[0], "old").documents.edits[key].text,
    "第一版",
  );
});
test("只接收普通 Markdown 和 TXT，拒绝覆盖别名与异常场景", () => {
  const files = {};
  for (const n of [
    "../x.md",
    ".keep.txt",
    "skills/__pycache__/a.md",
    "skills/demo.js",
    "a//b.md",
    "skills/xx.sh",
    "a:b.md",
    "/a.md",
  ])
    files["prompts/" + n] = encode("不写入");
  assert.deepEqual(readPromptArchive(files).docs, {});
  assert.throws(() => writePromptArchive({}, { "../x.md": "abc" }, true));
  assert.throws(
    () =>
      readPromptArchive({
        "prompts/a.txt": encode("1"),
        "prompts/A.TXT": encode("2"),
      }),
    /重复/,
  );
  assert.throws(
    () =>
      readPromptArchive({
        ["prompts/" + name]: encode(markdown(scenes[1], {})),
      }),
    /格式/,
  );
  assert.throws(
    () =>
      readPromptArchive({
        ["prompts/" + name]: encode(
          markdown(scenes[0], {}).replace("温度：0.8", "温度：5"),
        ),
      }),
    /格式/,
  );
  assert.equal(
    readPromptArchive({ "prompts/a.txt": new Uint8Array([255, 255]) }).skipped,
    1,
  );
});
