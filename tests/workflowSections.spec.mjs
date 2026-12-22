import test from "node:test";
import assert from "node:assert/strict";
import {
  initial,
  chapter,
  createVolume,
  decode,
  volumeOrder,
} from "../src/core/library.ts";
import {
  setVolumeSummary,
  volumeSummary,
} from "../src/core/materialVolumes.ts";
import {
  sectionAt,
  renameSection,
  recycleSection,
  restoreSection,
} from "../src/core/sections.ts";
import {
  resolveVolumeWork,
  planningRequest,
} from "../src/core/workflowPlanning.ts";
import { singleBook } from "../src/exchange/legacy.ts";
import { exportArchive, importArchive } from "../src/exchange/archive.ts";

const plan = {
  title: "起航",
  summary: "离港",
  chapterCount: 8,
  chapterRange: { min: 6, max: 10 },
  stages: [{ goal: "登船", mustHappen: ["引航"] }],
};
function sample() {
  const data = initial(),
    b = data.books[0];
  b.prosePlan = {
    targetWords: "100万",
    chapterTargetWords: "3000",
    settings: "",
    perspective: "第三人称",
    volumes: [structuredClone(plan)],
  };
  b.volumeNames = ["起航"];
  b.chapters = [];
  return data;
}
test("卷纲回退、手动修改、重命名与新卷保持同一份有效规划，正常作品不自动建计划", () => {
  const b = sample().books[0];
  assert.equal(volumeSummary(b, "起航"), "离港");
  setVolumeSummary(b, "起航", "先登船");
  assert.equal(renameSection(b, sectionAt(b, "volume", 0), "出海"), "");
  assert.equal(b.prosePlan.volumes[0].title, "出海");
  assert.equal(b.prosePlan.volumes[0].summary, "先登船");
  assert.equal(volumeSummary(b, "起航"), "");
  const work = resolveVolumeWork(b);
  assert.equal(work.volume.title, "出海");
  assert.equal(work.count, 8);
  assert.match(planningRequest(b, work).input, /先登船/);
  createVolume(b, "归来");
  setVolumeSummary(b, "归来", "寻找亲友");
  assert.deepEqual(b.prosePlan.volumes[1], {
    title: "归来",
    summary: "寻找亲友",
  });
  setVolumeSummary(b, "出海", "");
  assert.equal(volumeSummary(b, "出海"), "");
  assert.equal(b.prosePlan.volumes[0].summary, "");
  const normal = initial().books[0];
  setVolumeSummary(normal, "第一卷", "普通");
  assert.equal(normal.prosePlan, undefined);
});
test("最后一个动态空卷移入回收站后不再计划，重启重名恢复时不串用章节数和阶段", () => {
  const data = sample(),
    b = data.books[0];
  assert.equal(recycleSection(b, sectionAt(b, "volume", 0)), "");
  assert.equal(resolveVolumeWork(b), null);
  assert.equal(b.prosePlan.volumes.length, 0);
  assert.deepEqual(b.sectionTrash[0].volumePlan, plan);
  const invalid = structuredClone(data);
  invalid.books[0].sectionTrash[0].volumePlan.chapterCount = -1;
  assert.throws(() => decode(JSON.stringify(invalid)), /回收站/);
  const copy = decode(JSON.stringify(data)).books[0];
  createVolume(copy, "起航");
  setVolumeSummary(copy, "起航", "另一本卷");
  assert.equal(resolveVolumeWork(copy), null);
  assert.equal(restoreSection(copy, copy.sectionTrash[0]), true);
  assert.equal(volumeSummary(copy, "起航"), "另一本卷");
  assert.equal(volumeSummary(copy, "起航（恢复）"), "离港");
  assert.equal(copy.prosePlan.volumes[0].stages[0].goal, "登船");
  assert.equal(resolveVolumeWork(copy).volume.title, "起航（恢复）");
  assert.deepEqual(
    singleBook(copy).volumes.map((v) => v.planMeta.chapterCount),
    [8, undefined],
  );
});
test("带空卷规划的软删除往返整库备份不复活，恢复原卷规划与旧卷名不相互污染", () => {
  const data = sample(),
    b = data.books[0];
  setVolumeSummary(b, "起航", "新卷纲");
  recycleSection(b, sectionAt(b, "volume", 0));
  const original = JSON.stringify(b);
  const zip = exportArchive(data);
  assert.equal(JSON.stringify(b), original);
  const copy = importArchive(zip, "fixture").data.books[0];
  assert.equal(resolveVolumeWork(copy), null);
  assert.equal(volumeOrder(copy).length, 0);
  assert.equal(copy.sectionTrash[0].volumePlan.chapterCount, 8);
  createVolume(copy, "起航");
  setVolumeSummary(copy, "起航", "新卷");
  restoreSection(copy, copy.sectionTrash[0]);
  assert.equal(volumeSummary(copy, "起航（恢复）"), "新卷纲");
  assert.equal(volumeSummary(copy, "起航"), "新卷");
  assert.equal(resolveVolumeWork(copy).volume.title, "起航（恢复）");
  assert.equal(resolveVolumeWork(copy).count, 8);
});
test("回收期间前卷增加章节，恢复时仍按卷排列，已有稿件不改变", () => {
  const data = sample(),
    b = data.books[0];
  b.volumeNames.unshift("前卷");
  const first = { ...chapter(1), volume: "前卷", body: "旧稿" };
  const last = { ...chapter(2), volume: "起航", body: "下一卷" };
  b.chapters = [first, last];
  recycleSection(b, sectionAt(b, "volume", 1));
  const more = { ...chapter(3), volume: "前卷", body: "新稿" };
  b.chapters.push(more);
  restoreSection(b, b.sectionTrash[0]);
  assert.deepEqual(b.chapters, [first, more, last]);
  assert.equal(resolveVolumeWork(b).start, 4);
});
