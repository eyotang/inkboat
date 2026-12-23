import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import {
  introRequest,
  platforms,
  profileDefaults,
  audiences,
} from "../src/core/bookProfile.ts";
import { resolvePrompt } from "../src/core/prompts/resolve.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
function source(file) {
  return execFileSync(
    "git",
    ["-C", referenceRoot, "show", rev + ":src/" + file],
    { encoding: "utf8" },
  );
}
function block(s, first, last) {
  const a = s.indexOf(first),
    b = s.indexOf(last, a);
  assert.ok(a >= 0 && b > a);
  return s.slice(a, b);
}
const vue = source("views/MyBooks/components/CreateBookModal.vue");
const prompt = source("config/ai-prompts.ts");
const code =
  block(vue, "const close =", "// Computed") +
  block(vue, "const audienceLabelMap", "const ensureTitleReady") +
  block(prompt, "export const buildBookIntroMessages", "// ---").replace(
    "export ",
    "",
  );
const events = [],
  saved = [];
const form = {
  ...profileDefaults(),
  id: 1,
  title: " 渡口 ",
  intro: " 原稿 ",
  groupId: 0,
  coverUrl: "",
};
const api = runInNewContext(
  stripTypeScriptTypes(
    code + "\n;({submit,close,buildSummaryInfo,buildBookIntroMessages})",
  ),
  {
    form,
    submitLoading: { value: false },
    introUndoSnapshot: { value: null },
    aiCoverVisible: { value: false },
    emit: (name) => events.push(name),
    ElMessage: { success: (msg) => events.push(msg) },
    localLibrary: { updateLocalBook: (item) => saved.push(item) },
    promptText: (scene, slot) => resolvePrompt({}, scene, slot).text,
  },
);
await api.submit();
assert.deepEqual(events, ["修改成功", "success"]);
assert.equal(saved[0].title, "渡口");
assert.equal(saved[0].groupId, null);
assert.notEqual(saved[0].tags, form.tags);
api.close();
assert.deepEqual(events.slice(2), ["update:visible", "close"]);
console.log(
  "PASS",
  rev,
  "edit retains dialog until explicit close, trims title, clones tags",
);
let count = 0;
for (const [platform] of platforms)
  for (const audience of Object.keys(audiences))
    for (const perspective of ["第一人称", "第三人称"])
      for (const polish of [true, false])
        for (const empty of [true, false]) {
          Object.assign(form, {
            platform,
            audience,
            perspective,
            category: empty ? "" : "科幻未来",
            tags: empty ? [] : ["甲", "乙"],
            voice: "私有",
            audienceText: "额外信息",
          });
          const [system, user] = api.buildBookIntroMessages({
            mode: polish ? "polish" : "generate",
            info: api.buildSummaryInfo(),
            current: polish ? form.intro.trim() : "",
          });
          assert.deepEqual(
            introRequest(form.title, form, polish, {}).messages,
            { system: system.content, user: user.content },
          );
          count++;
        }
console.log(
  "PASS",
  count,
  "summary and prompt combinations with shared template text",
);
