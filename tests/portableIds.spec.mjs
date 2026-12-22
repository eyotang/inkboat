import test from "node:test";
import assert from "node:assert/strict";
import { portableBook, summary } from "./portableBook.ts";
import { parseBookJson, exportBookJson } from "../src/exchange/bookTransfer.ts";

const parse = (data) => parseBookJson(JSON.stringify(data)).book;
test("旧单书不同资料表重号，章节含非数字编号，导出只修复标识和对应引用，重复往返稳定", () => {
  const fixture = portableBook(),
    b = parse(fixture);
  b.chapters[1].history.push("故人。");
  b.chapters[1].formats.push(null);
  const before = JSON.stringify(b);
  const result = JSON.parse(exportBookJson(b));
  assert.equal(JSON.stringify(b), before);
  const { reference: r, chapters, inkboat } = result;
  const ids = [
    "outlineNodes",
    "characterGroups",
    "characters",
    "worldSettingGroups",
    "worldSettings",
    "storylines",
    "timelineEvents",
    "storylineNodes",
    "plotBindings",
  ].flatMap((k) => r[k].map((x) => String(x.id)));
  assert.equal(ids.length, new Set(ids).size);
  assert.equal(result.book.chapterCount, 2);
  assert.equal(r.commonWords[0].bookId, undefined);
  assert.equal(r.commonWords[0].note, "港口");
  assert.ok(chapters.every((c) => Number.isSafeInteger(c.id) && c.id !== 0));
  assert.equal(String(result.book.lastChapterId), String(chapters[1].id));
  assert.deepEqual(
    inkboat.versions.map((v) => v.id),
    chapters.map((c) => c.id),
  );
  assert.equal(r.plotBindings[0].chapterId, String(chapters[1].id));
  assert.deepEqual(
    r.storylines[0].payload,
    fixture.reference.storylines[0].payload,
  );
  const next = parse(result);
  assert.deepEqual(next.chapters[1].history, ["故人。"]);
  assert.equal(next.index, 1);
  assert.deepEqual(
    next.cards.find((c) => c.kind === "设定").material.relatedChapterIds,
    chapters.map((c) => String(c.id)),
  );
  const second = JSON.parse(exportBookJson(next));
  assert.deepEqual(second.reference, r);
  assert.deepEqual(second.inkboat, inkboat);
});
test("同名角色与倒序章节按编号定位，原始扩展不含大纲目录计数", () => {
  const fixture = portableBook();
  fixture.reference.characters[1].name = "阿舟";
  const { book: b, referenceSummary } = parseBookJson(JSON.stringify(fixture));
  assert.equal(referenceSummary, summary);
  b.chapters.reverse();
  const data = JSON.parse(exportBookJson(b));
  const r = data.reference;
  assert.equal(r.storylines[0].firstChapterId, String(data.chapters[1].id));
  assert.equal(r.storylines[0].revealChapterId, String(data.chapters[0].id));
  assert.deepEqual(r.characterCanvasPositions[r.characters[1].id], {
    x: 331,
    y: 210,
  });
  assert.equal(r.characterRelations[0].fromId, r.characters[0].id);
  assert.equal(r.characterRelations[0].toId, r.characters[1].id);
  assert.equal(r.storylineNodes[0].characterIds[0], String(r.characters[0].id));
  assert.equal(
    r.storylineNodes[0].settingIds[0],
    String(r.worldSettings[0].id),
  );
});
test("旧零值章号、前导零、正常编排相邻，保留原数值章号避免错连", () => {
  const fixture = portableBook();
  delete fixture.reference;
  fixture.chapters.push(
    { ...fixture.chapters[0], id: 1 },
    { ...fixture.chapters[0], id: 0 },
  );
  const out = JSON.parse(exportBookJson(parse(fixture)));
  assert.deepEqual(
    out.chapters.map((c) => c.id),
    [2, 3, 1, 4],
  );
  assert.equal(out.reference, undefined);
});
