import { test } from "node:test";
import assert from "node:assert/strict";
import { readSkillPackage } from "../src/core/skillFile.ts";
import { parseCall, executeBookTool } from "../src/core/bookTools.ts";
import { scriptReceipt, scriptPreview } from "../src/core/skillScript.ts";
import { initial, decode } from "../src/core/library.ts";
import { appendLibrary } from "../src/core/identity.ts";

const source = "console.log('脚本私有文本', 2 + 3)";
const js = { path: "scripts/add.mjs", content: source };
const selected = {
  name: "计数",
  enabled: true,
  body: "相加",
  summary: "计算",
  files: [js],
};
const args = {
  skill: "计数",
  script: "add.mjs",
  args: ["2", "3"],
  reason: "求和",
};
const call = (data) => parseCall("sample", "run_skill_script", data);

test("脚本授权只取当前启用技能的直属 JS 文件，工具解析不执行", () => {
  assert.equal(scriptPreview(selected, call(args).args).source, source);
  assert.equal(
    scriptPreview(selected, { ...args, script: js.path }).source,
    source,
  );
  assert.throws(
    () => executeBookTool(initial().books[0], [], call(args)),
    /核对/,
  );
  for (const item of [
    null,
    { ...selected, enabled: false },
    { ...selected, name: "同名副本" },
    { ...selected, files: [] },
  ]) {
    assert.throws(() => scriptPreview(item, args));
  }
  for (const bad of [
    "/tmp/add.js",
    "../add.js",
    "scripts/../add.js",
    "scripts//add.js",
    "scripts/别的/add.js",
    "本机:add.js",
    "add.sh",
    "a\\b.js",
    "a\0.js",
    "https://x/a.js",
    "lib/index.js",
    "a.js ",
  ]) {
    assert.throws(() => call({ ...args, script: bad }));
  }
  for (const bad of [
    { args: [1] },
    { args: [null] },
    { args: new Array(33).fill("") },
    { args: ["甲".repeat(1366)] },
    { args: ["a\0b"] },
    { reason: 1 },
    { skill: "" },
    { path: "a.js" },
  ]) {
    assert.throws(() => call({ ...args, ...bad }));
  }
  call({ ...args, args: Array(32).fill("甲".repeat(1365) + "a") });
});

test("回传白名单不含脚本正文、技能版本和宿主额外字段，超过输出限制时拒绝", () => {
  const review = scriptPreview(selected, args);
  const result = { exitCode: 0, stdout: "5", stderr: "", truncated: false };
  const receipt = scriptReceipt(review, JSON.stringify({ ...result, source }));
  assert.deepEqual(JSON.parse(receipt), {
    ...result,
    skill: args.skill,
    script: js.path,
  });
  assert.throws(() =>
    scriptReceipt(review, JSON.stringify({ ...result, exitCode: 1 })),
  );
  assert.throws(() =>
    scriptReceipt(
      review,
      JSON.stringify({ ...result, stdout: "雨".repeat(21846) }),
    ),
  );
  assert.throws(() => scriptReceipt(review, "null"));
});

test("主动选择含脚本技能包才读同目录附件，不跟随正文链接和无关目录", async () => {
  const reads = [];
  const file = (path, content = source) => ({
    relativePath: path,
    size: content.length,
    file: {
      async text() {
        reads.push(path);
        return content;
      },
    },
  });
  const md = file("pkg/SKILL.md", "外部文件 ./outer/secret.js");
  const files = await readSkillPackage([
    md,
    file("pkg/" + js.path),
    file("pkg/references/a.md", "说明"),
    file("pkg/scripts/a.sh"),
    file("pkg/scripts/b/x.js"),
    file("outer/secret.js"),
  ]);
  assert.deepEqual(reads, ["pkg/scripts/add.mjs", "pkg/references/a.md"]);
  assert.deepEqual(files, [js, { path: "references/a.md", content: "说明" }]);
  for (const path of [
    "pkg/assets/../b.md",
    "pkg/references//a.json",
    "pkg/scripts/b\\a.js",
  ]) {
    await assert.rejects(() => readSkillPackage([md, file(path)]));
    assert(!reads.includes(path));
  }
  await assert.rejects(() =>
    readSkillPackage([md, file("pkg/scripts/a.js"), file("pkg/scripts/A.js")]),
  );
});

test("库内附件键与会话唯一，整库合并副本不继承源文件映射或任务", () => {
  const data = initial(),
    book = data.books[0];
  const scope = { thread: "1", key: crypto.randomUUID() };
  book.resourceScopeId = crypto.randomUUID();
  book.attachmentScopes = [scope];
  book.researchTasks = [];
  const clone = () => decode(JSON.stringify(data));
  assert.equal(clone().books[0].attachmentScopes[0].key, scope.key);
  appendLibrary(data, clone());
  const copy = clone().books[1];
  assert.equal(copy.attachmentScopes, undefined);
  assert.equal(copy.researchTasks, undefined);
  for (const bad of [
    { ...scope, thread: "2" },
    { ...scope, key: crypto.randomUUID() },
    { thread: "1\0", key: crypto.randomUUID() },
    { thread: "2", key: "../a" },
  ]) {
    book.attachmentScopes = [scope, bad];
    assert.throws(clone, /附件/);
  }
});
