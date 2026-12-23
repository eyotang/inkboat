import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const src = (file) =>
  execFileSync("git", ["-C", referenceRoot, "show", rev + ":src/" + file], {
    encoding: "utf8",
  })
    .replace(/^import .*$/gm, "")
    .replaceAll("export ", "");
import { studyPlan } from "../src/core/report.ts";
import { studyHash, studyFile } from "../src/exchange/studyArchive.ts";
import { initial } from "../src/core/library.ts";
import {
  exportArchive,
  importArchive,
  unpack,
  pack,
} from "../src/exchange/archive.ts";
const raw = src("storage/local-breakdown.ts");
const keys = new Map();
let serial = 0;
const api = vm.runInNewContext(
  stripTypeScriptTypes(
    raw.slice(raw.indexOf("interface LocalBreakdownChapterContent")),
  ) +
    "\n;({createLocalBreakdownProject,getLocalBreakdownHistory,getLocalBreakdownChapterDetail,getLocalBreakdownDetail,estimateLocalBreakdown,exportLocalBreakdownMarkdown,recalcLocalBreakdownProject})",
  {
    Blob,
    isTauriRuntime: () => false,
    isLiveLocalTask: () => false,
    createLocalEntityId: () => --serial,
    nowIso: () => "2026-01-01T00:00:00.000Z",
    parseLocalTxtBook: async () => ({
      title: "隔岸",
      volumes: [
        {
          chapters: [1, 2, 3].map((n) => ({
            title: "远灯" + n,
            textContent: "水声渐近。\n\n一盏灯。",
          })),
        },
      ],
    }),
    countWords: (s) => s.replace(/\s/g, "").length,
    withRecordStore: async (db, store, id, mode, run) =>
      run({
        get: (k) => structuredClone(keys.get(k)),
        put: (v, k) => keys.set(k, structuredClone(v)),
        getAllKeys: () => [...keys.keys()],
      }),
  },
);
const clean = (x) => JSON.parse(JSON.stringify(x));
const table = () => ({
  db: "ew-local-breakdown",
  store: "kv",
  keyPath: null,
  records: Array.from(keys, ([key, value]) => ({ key, value })),
});
const statuses = ["done", "processing", "wait", "failed"];
for (const a of statuses)
  for (const b of statuses)
    for (const c of statuses) {
      keys.clear();
      const pid = (await api.createLocalBreakdownProject({})).data.id;
      const project = keys.get("project:" + pid);
      project.author = "岚";
      project.tags = ["悬疑"];
      project.mood = "克制";
      for (const [i, chapter] of project.chapters.entries()) {
        chapter.status = [a, b, c][i];
        if (chapter.status !== "done") continue;
        const value = keys.get("content:" + chapter.id);
        value.analysis = {
          summary: "夜行" + i,
          outline: [
            { id: 4, title: "抵达", range: "第2段", text: "见灯", tags: [] },
          ],
          setting: [],
          rhythm: [],
          relations: [],
        };
        value.paragraphInsightIds = [null, 4];
      }
      if ([a, b, c].every((s) => s === "done"))
        project.report = { editorNotes: "渡口" };
      api.recalcLocalBreakdownProject(project);
      const pkg = unpack(exportArchive(initial()));
      pkg.files[studyFile] = new TextEncoder().encode(JSON.stringify(table()));
      const bytes = pack(pkg);
      const expected = clean((await api.getLocalBreakdownDetail(pid)).data);
      const retry = clean(
        (await api.estimateLocalBreakdown({ projectId: pid, count: 3 })).data,
      );
      const parsed = importArchive(bytes, "verified");
      const book = parsed.data.books[1];
      assert.equal(
        studyPlan(book, studyHash).done,
        expected.statusSummary.done,
      );
      assert.equal(
        book.chapters.filter((ch) => ch.studyWork).length,
        expected.statusSummary.failed,
      );
      const out = unpack(exportArchive(parsed.data, bytes, false, true));
      assert.equal(out.lib.books.length, 1);
      keys.clear();
      for (const r of JSON.parse(new TextDecoder().decode(out.files[studyFile]))
        .records)
        keys.set(r.key, r.value);
      const copy = clean((await api.getLocalBreakdownDetail(pid)).data);
      for (const key of [
        "id",
        "title",
        "author",
        "tags",
        "mood",
        "characterCount",
        "chapterCount",
        "wordCount",
        "progress",
        "status",
        "statusSummary",
        "canContinue",
        "canGenerateReport",
        "createTime",
      ])
        assert.deepEqual(copy[key], expected[key], key);
      assert.deepEqual(
        clean(
          (await api.estimateLocalBreakdown({ projectId: pid, count: 3 })).data,
        ),
        retry,
      );
      assert.equal((await api.getLocalBreakdownHistory()).data.length, 1);
      const md = await (
        await api.exportLocalBreakdownMarkdown({ projectId: pid })
      ).text();
      for (const [i, ch] of project.chapters.entries()) {
        const item = (await api.getLocalBreakdownChapterDetail(ch.id)).data;
        assert.equal(
          item.paragraphs[1].insightId,
          ch.status === "done" ? 4 : undefined,
        );
        assert.equal(md.includes("夜行" + i), ch.status === "done");
      }
      if (project.report) assert(md.includes("渡口"));
    }
console.log(
  "PASS",
  rev,
  "64 chapter-state combinations; history, interruption repair, retry IDs, progress, 192 chapter lookups, paragraph links and original Markdown export",
);
