import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { historyEntry, historyProgress } from "../src/core/studyHistory.ts";
const revision = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
function extract(path, start, end) {
  const raw = execFileSync(
    "git",
    ["-C", referenceRoot, "show", revision + ":src/" + path],
    { encoding: "utf8" },
  );
  const i = raw.indexOf(start),
    j = raw.indexOf(end, i);
  assert.ok(i >= 0 && j > i);
  return raw.slice(i, j).replace("export const", "const");
}
const source = [
  extract(
    "storage/local-breakdown.ts",
    "export const recalcLocalBreakdownProject",
    "/** 孤儿修复",
  ),
  extract(
    "views/BookBreakdown/index.vue",
    "const statusLabel =",
    "watch(historyVisible",
  ),
  ";({recalcLocalBreakdownProject,fetchHistory,statusLabel})",
].join("\n");
let project;
const historyList = {};
const api = runInNewContext(stripTypeScriptTypes(source), {
  historyList,
  historyLoading: {},
  getBreakdownHistoryApi: async () => ({ data: [project] }),
  nowIso: () => "",
});
let checked = 0;
const choices = ["wait", "done", "failed", "processing"];
for (let n = 1; n <= 5; n++)
  for (let mask = 0; mask < choices.length ** n; mask++) {
    const statuses = Array.from(
      { length: n },
      (_, i) => choices[Math.floor(mask / 4 ** i) % 4],
    );
    const owner = {
      runs: [],
      chapters: [],
      studyProject: {
        created: "2025-10-02T14:12:00Z",
        updated: mask % 2 ? "2025-12-09T11:00:00Z" : "",
        author: mask % 3 ? "林舟" : "",
        tags: ["历史"],
      },
    };
    const items = [],
      live = [];
    const indexed = 1 + (mask % n);
    for (const [i, status] of statuses.entries()) {
      const key = "chapter-" + i;
      const chapter = { studyIndexKey: i < indexed ? key : undefined };
      if (status === "processing") {
        chapter.studyWork = { key, state: "pending" };
        live.push(chapter);
      }
      if (status === "failed") chapter.studyWork = { key, state: "invalid" };
      owner.chapters.push(chapter);
      items.push({
        number: i + 1,
        key,
        analysis: status === "done" ? {} : undefined,
      });
    }
    project = api.recalcLocalBreakdownProject({
      chapters: statuses.map((status) => ({ status })),
      characterNames: [],
    });
    const meta = owner.studyProject;
    Object.assign(project, {
      id: -1,
      author: meta.author,
      tags: meta.tags,
      title: "白露渡",
      createTime: meta.created,
      updateTime: meta.updated,
      agentIndexedChapters: indexed,
    });
    await api.fetchHistory();
    const ref = historyList.value[0];
    const actual = historyEntry(
      owner,
      project.title,
      historyProgress(owner, { items }, live, false),
    );
    assert.equal(actual.state, api.statusLabel(ref.status));
    assert.equal(actual.percent, project.progress);
    assert.equal(actual.progress, ref.progress);
    assert.equal(actual.updated, Date.parse(ref.time));
    assert.equal(actual.author, ref.author);
    assert.deepEqual(actual.tags, ref.tags);
    checked++;
  }
console.log(
  "PASS",
  revision,
  checked,
  "indexed project histories: state, percentage, indexed card label, update or creation time, author, tags",
);
