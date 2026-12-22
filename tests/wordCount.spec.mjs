import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { chapter, initial, decode, write, book } from "../src/core/library.ts";
import {
  chapterWords,
  chapterCounts,
  displayWords,
  countWords,
  wordCounts,
  wordCountLabel,
} from "../src/core/wordCount.ts";
import { activity, monthGrid, ratioLabel } from "../src/core/calendar.ts";
import { createLedger } from "../src/core/net.ts";
import { stats, ranking } from "../src/core/tools.ts";
import { bookDirectory, selectionCount } from "../src/core/bookTransfer.ts";
import { singleBook } from "../src/exchange/legacy.ts";
import { combineArchives } from "../src/exchange/combine.ts";
import {
  exportArchive,
  importArchive,
  pack,
  unpack,
} from "../src/exchange/archive.ts";
import {
  prepareDatabase,
  readDatabase,
  verifyDatabase,
  databaseStatements,
} from "../src/exchange/database.ts";

const day = "2024-02-29",
  stamp = new Date(2024, 1, 29, 23, 54);
const statsKey = "ew-local-write-stats",
  uiKey = "ew-ui-preferences";
const report = (data, mode = "text", date = stamp) => {
  data.preferences.wordCountMode = mode;
  return activity(data, false, date);
};
function session(data) {
  const book = data.books[0],
    ledger = createLedger();
  return {
    ledger,
    input(c, text, source = "key", time = stamp) {
      write(c, text, time, source === "ai", source, (day, all, pure) =>
        ledger.record(book, c, day, all, pure),
      );
    },
  };
}
function patched(bytes, change) {
  const src = unpack(bytes);
  delete src.files["local-storage.json"];
  change(src.settings, src);
  return pack(src);
}
function savedStats(bytes) {
  return JSON.parse(unpack(bytes).settings[statsKey]);
}
const restored = (bytes) => importArchive(bytes, "统计样书").data;

test("原版 UTF-16 长度，忽略空白或只保留字母和数字，兼容旧空白偏好", () => {
  for (const [body, a, t] of [
    [null, 0, 0],
    [undefined, 0, 0],
    [" \r\n\t　\u00a0", 0, 0],
    ["灯，塔！ A 1\n", 6, 4],
    ["，。！？+©！", 7, 0],
    ["✨🌙", 3, 0],
    ["𠀀", 2, 2],
    ["e\u0301", 2, 1],
    ["①３ⅣßeΩ字", 7, 7],
    ["٠١中-ப", 5, 4],
  ]) {
    assert.equal(countWords(body), a);
    assert.equal(countWords(body, "text"), t);
  }
  const d = initial();
  assert.equal(wordCountLabel(d.preferences.wordCountMode), "含标点");
  assert.equal(wordCountLabel("text"), "不含标点");
  delete d.preferences.wordCountMode;
  d.preferences.spaces = true;
  const loaded = decode(JSON.stringify(d));
  assert.equal(loaded.preferences.wordCountMode, "all");
  assert.equal(displayWords(" 甲，\n", loaded.preferences), 4);
  loaded.preferences.wordCountMode = "text";
  assert.equal(displayWords(" 甲，\n", loaded.preferences), 1);
  for (const invalid of ["ALL", false, 0, null, {}]) {
    d.preferences.wordCountMode = invalid;
    assert.throws(() => decode(JSON.stringify(d)), /统计口径/);
  }
});
test("缓存绑定章对象与正文，变更、重排、恢复及同长替换刷新，书架排行和选章导出随模式切换", () => {
  const d = initial(),
    b = d.books[0],
    c = b.chapters[0];
  c.body = "一，二！";
  b.name = "乙";
  const a = book(2);
  a.name = "甲";
  a.chapters[0].body = "三四五";
  d.books.push(a);
  const first = chapterCounts(c);
  assert.equal(chapterCounts(c), first);
  assert.equal(chapterWords(c, d.preferences), 4);
  assert.match(ranking(d), /^1  乙  4 字/);
  d.preferences.wordCountMode = "text";
  assert.match(ranking(d), /^1  甲  3 字/);
  assert.equal(chapterWords(c, d.preferences), 2);
  const selected = () =>
    selectionCount(bookDirectory(b, d.preferences), new Set([0])).words;
  assert.equal(selected(), 2);
  c.body = "一，二三";
  assert.notEqual(chapterCounts(c), first);
  assert.equal(selected(), 3);
  c.body = "一，二！";
  assert.equal(selected(), 2);
  const big = chapter(2);
  big.body = "风。".repeat(100000);
  b.chapters.unshift(big);
  assert.equal(selected(), 100000);
  const cached = chapterCounts(big);
  c.body = "岸";
  assert.equal(chapterCounts(big), cached);
  assert.equal(chapterWords(c, d.preferences), 1);
});
test("同长改写可只增纯文字，手写、粘贴、AI 分账，跨章抵消限本次会话，跨日归零", () => {
  const d = initial(),
    b = d.books[0],
    c = b.chapters[0],
    c2 = chapter(2);
  b.chapters.push(c2);
  c.body = "？";
  c2.body = "旧！";
  const { input, ledger } = session(d);
  input(c, "甲");
  input(c, "甲，。", "paste");
  input(c, "甲乙。", "ai");
  input(c, "甲乙。风！", "ai");
  let all = report(d, "all"),
    text = report(d);
  assert.deepEqual(
    [all.today, all.todayAI, all.todayKeys, all.todayPasted],
    [4, 2, 0, 2],
  );
  assert.deepEqual(
    [text.today, text.todayAI, text.todayKeys, text.todayPasted],
    [3, 2, 1, 0],
  );
  assert.equal(ledger.total(b, "text"), 1);
  assert.equal(ledger.total(b, "all"), 2);
  input(c2, "");
  assert.equal(ledger.total(b, "text"), 0);
  assert.equal(ledger.total(b, "all"), 0);
  assert.equal(report(d, "all").today, 2);
  assert.equal(report(d).today, 2);
  assert.equal(report(d).todayGross, 3);
  assert.equal(report(d).todayManual, 0);
  assert.equal(report(d).todayUnknown, 0);
  input(c2, "新。", "paste");
  ledger.reset();
  input(c2, "");
  assert.equal(report(d, "all").today, 4);
  assert.equal(report(d).today, 3);
  input(c2, "次日，", "key", new Date(2024, 2, 1));
  assert.equal(ledger.total(b, "text"), 2);
  assert.equal(ledger.total(b, "all"), 3);
  const cold = decode(JSON.stringify(d));
  assert.equal(report(cold, "text", new Date(2024, 2, 1)).streak, 2);
  assert.equal(monthGrid(cold, stamp, false).totals[28], 3);
  assert.deepEqual(report(cold).series.at(-1), { ai: 2, other: 1, total: 3 });
  assert.equal(report(cold, "all").today, 4);
  assert.equal(report(cold, "text").today, 3);
});
test("旧稿日账不回算，同日追加后仍为缺失；分项独立、跨书筛选、连续天数和月汇总", () => {
  const d = initial(),
    b = d.books[0],
    c = b.chapters[0];
  c.days[day] = 12;
  c.aiDays[day] = 3;
  const { input } = session(d);
  input(c, "春，潮");
  assert.equal(report(d).today, null);
  assert.equal(report(d).todayGross, null);
  assert.equal(report(d).streak, 1);
  assert.match(stats(d), /—/);
  assert.equal(report(d, "all").today, 15);
  const other = book(2);
  other.importedStats = { [day]: { manual: 8, ai: 7, textAi: 4 } };
  d.books.push(other);
  d.index = 1;
  d.preferences.wordCountMode = "text";
  const reportBook = activity(d, true, stamp);
  assert.equal(reportBook.todayManual, null);
  assert.equal(reportBook.todayAI, 4);
  assert.equal(reportBook.today, null);
  assert.equal(reportBook.ai, 4);
  assert.equal(reportBook.other, null);
  assert.equal(ratioLabel(4, reportBook.today), "—");
  const g = monthGrid(d, stamp, true);
  assert.equal(g.ai, 4);
  assert.equal(g.total, null);
  assert.equal(g.other, null);
  assert.equal(g.manual[28], null);
  assert.equal(g.models[28], 4);
  assert.equal(g.manual[27], 0);
  assert.equal(report(d).todayAI, null);
  assert.equal(report(d, "all").today, 30);
  assert.equal(report(decode(JSON.stringify(d))).today, null);
  for (const bad of [
    { days: { [day]: -1 } },
    { days: { [day]: 1 }, aiDays: { [day]: 2 } },
    { days: { [day]: 2 }, deductions: { [day]: 3 } },
    { days: { ["2024-03-01"]: 1 } },
  ]) {
    c.textStats = bad;
    assert.throws(() => decode(JSON.stringify(d)), /不含标点/);
  }
});
test("ZIP 和 SQLite 始终保存两个字数，单书只含正文元数据，设置或二次导出不虚增日账", async () => {
  const d = initial(),
    b = d.books[0],
    c = b.chapters[0];
  const { input } = session(d);
  input(c, "岸，A ２ 🌙");
  input(c, c.body + "夜。", "ai");
  d.preferences.wordCountMode = "text";
  const before = structuredClone(d);
  const bytes = exportArchive(d),
    pkg = unpack(bytes),
    row = pkg.lib.chapters[0];
  assert.deepEqual(before, d);
  assert.equal(row.wordCount, 8);
  assert.equal(row.textWordCount, 4);
  assert.equal(pkg.lib.books[0].textWordCount, 4);
  const single = singleBook(b, true);
  assert.equal(single.chapters[0].wordCount, 8);
  assert.equal(single.chapters[0].textWordCount, 4);
  assert.doesNotMatch(
    JSON.stringify(single),
    /wordCountMode|importedStats|textStats/,
  );
  assert.equal(JSON.parse(pkg.settings[uiKey]).wordCountMode, "text");
  const log = savedStats(bytes);
  assert.deepEqual(log.days[day][1], {
    manual: 6,
    ai: 2,
    textManual: 3,
    textAi: 1,
  });
  assert.equal(log.chapterBase["1:" + row.id], 8);
  assert.equal(log.chapterTextBase["1:" + row.id], 4);
  const { tables, assets } = prepareDatabase(bytes);
  const db = new DatabaseSync(":memory:");
  let result;
  try {
    db.exec([...databaseStatements(tables)].join(""));
    const query = async (sql) => db.prepare(sql).all();
    await verifyDatabase(query, tables);
    assert.equal(tables.chapter_contents[0].textWordCount, 4);
    assert.equal(tables.chapter_contents[0].wordCount, 8);
    result = (await readDatabase(query, assets)).bytes;
  } finally {
    db.close();
  }
  for (const raw of [bytes, result]) {
    const cold = restored(raw);
    assert.equal(cold.preferences.wordCountMode, "text");
    assert.equal(report(cold).today, 4);
    assert.equal(report(cold, "all").today, 8);
    const saved = exportArchive(cold, raw);
    assert.deepEqual(savedStats(saved), log);
    assert.equal(restored(saved).preferences.wordCountMode, "all");
  }
});
test("原包增量合并原版进行中会话，仅写本次新增，保留旧日缺失、未知字段和外部编号", () => {
  const source = patched(exportArchive(initial()), (settings) => {
    settings[uiKey] = JSON.stringify({
      wordCountMode: "text",
      other: "保留",
      hiddenMenus: ["a"],
    });
    settings[statsKey] = JSON.stringify({
      version: 1,
      other: "保留",
      targets: { manual: 901, ai: 541 },
      days: {
        [day]: {
          1: { manual: 8, sessionManual: 3, ai: 4, textAi: 2, extra: "在" },
          9: { manual: 5, ai: 1 },
        },
        "2024-02-28": {
          1: {
            manual: 1,
            ai: 2,
            textManual: 1,
            textAi: 1,
            sessionTextManual: 3,
            sessionManual: 4,
          },
        },
      },
      chapterBase: { "9:77": 31 },
      chapterTextBase: { "9:77": 30 },
    });
  });
  const before = source.slice(),
    data = restored(source);
  assert.equal(report(data, "all").today, 15);
  assert.equal(report(data).todayManual, null);
  assert.equal(report(data).todayAI, 2);
  assert.equal(report(data, "text", new Date(2024, 1, 28)).today, 5);
  const c = data.books[0].chapters[0],
    { input } = session(data);
  input(c, "海！");
  input(c, "海！风", "ai");
  data.preferences.wordCountMode = "all";
  const saved = exportArchive(data, source),
    log = savedStats(saved);
  assert.deepEqual(source, before);
  assert.deepEqual(JSON.parse(unpack(saved).settings[uiKey]), {
    wordCountMode: "all",
    other: "保留",
    hiddenMenus: ["a"],
  });
  assert.equal(log.other, "保留");
  assert.equal(log.chapterBase["9:77"], 31);
  assert.deepEqual(log.targets, { manual: 901, ai: 541 });
  assert.deepEqual(log.days[day]["9"], { manual: 5, ai: 1 });
  assert.deepEqual(log.days[day]["1"], {
    manual: 10,
    sessionManual: 3,
    ai: 5,
    textAi: 3,
    extra: "在",
  });
  assert.deepEqual(savedStats(exportArchive(data, source)), log);
  const restoredAgain = restored(saved);
  assert.equal(report(restoredAgain, "all").today, 18);
  assert.equal(report(restoredAgain).today, null);
  assert.deepEqual(savedStats(exportArchive(restoredAgain, saved)), log);
});
test("跨批同号改号与孤立统计隔离；原包无法解析时不覆盖旧账", () => {
  function make(n, orphan) {
    const data = initial(),
      c = data.books[0].chapters[0];
    session(data).input(c, "灯，".repeat(n));
    return patched(exportArchive(data), (s) => {
      const log = JSON.parse(s[statsKey]);
      log.days[day][orphan] = { manual: 300, ai: 5 };
      log.chapterBase[orphan + ":6"] = 4;
      s[statsKey] = JSON.stringify(log);
    });
  }
  const bytes = combineArchives([make(1, 2), make(3, 3)]);
  const d = restored(bytes);
  assert.equal(report(d, "all").today, 8);
  assert.equal(report(d).today, 4);
  assert.deepEqual(
    d.books.map((b) => b.importedStats[day].textManual),
    [1, 3],
  );
  const ids = unpack(bytes).lib.books.map((b) => b.id);
  assert.ok(ids.every((id) => id !== 2 && id !== 3));
  const bad = patched(exportArchive(initial()), (s) => {
    s[statsKey] = "unreadable";
    s[uiKey] = "broken";
  });
  const copy = restored(bad);
  copy.preferences.wordCountMode = "text";
  const raw = unpack(exportArchive(copy, bad)).settings;
  assert.equal(raw[statsKey], "unreadable");
  assert.equal(raw[uiKey], "broken");
  session(copy).input(copy.books[0].chapters[0], "风");
  assert.throws(() => exportArchive(copy, bad), /码字统计/);
});

test("新包中首笔日账之前的章节同样保存基线，已有旧基线仅在正文变化时刷新", () => {
  const data = initial(),
    first = data.books[0],
    last = book(2);
  data.books.push(last);
  first.chapters[0].body = "序，章";
  write(last.chapters[0], "后记。", stamp);
  const bytes = exportArchive(data),
    pkg = unpack(bytes),
    log = savedStats(bytes);
  const key = pkg.lib.books[0].id + ":" + pkg.lib.chapters[0].id;
  assert.equal(log.chapterBase[key], 3);
  assert.equal(log.chapterTextBase[key], 2);
  const original = patched(bytes, (s) => {
    log.chapterBase[key] = 99;
    delete log.chapterTextBase[key];
    s[statsKey] = JSON.stringify(log);
  });
  const imported = restored(original);
  imported.preferences.wordCountMode = "text";
  imported.books[0].chapters[0].title = "只是改标题";
  assert.deepEqual(savedStats(exportArchive(imported, original)), log);
  write(imported.books[0].chapters[0], "序，章！", stamp);
  const edited = savedStats(exportArchive(imported, original));
  assert.equal(edited.chapterBase[key], 4);
  assert.equal(edited.chapterTextBase[key], 2);
});

test("仅改目标也能往返 ZIP 和 SQLite，零值不改成默认目标，原统计扩展字段保留", async () => {
  const d = initial();
  Object.assign(d.preferences, { otherDaily: 0, modelDaily: 950 });
  const first = exportArchive(d);
  assert.deepEqual(savedStats(first).targets, { manual: 0, ai: 950 });
  const source = patched(first, (s) => {
    const raw = JSON.parse(s[statsKey]);
    raw.targets.custom = "保留";
    raw.extra = { memo: 1 };
    s[statsKey] = JSON.stringify(raw);
  });
  const data = restored(source);
  assert.equal(data.preferences.daily, 950);
  assert.equal(data.preferences.otherDaily, 0);
  assert.equal(data.preferences.modelDaily, 950);
  assert.equal(
    unpack(exportArchive(data, source)).settings[statsKey],
    unpack(source).settings[statsKey],
  );
  Object.assign(data.preferences, { otherDaily: 3100, modelDaily: 0 });
  const next = exportArchive(data, source);
  const db = new DatabaseSync(":memory:");
  try {
    const plan = prepareDatabase(next);
    db.exec([...databaseStatements(plan.tables)].join(""));
    const { bytes } = await readDatabase(
      async (sql) => db.prepare(sql).all(),
      plan.assets,
    );
    assert.deepEqual(savedStats(bytes).targets, {
      manual: 3100,
      ai: 0,
      custom: "保留",
    });
    assert.deepEqual(savedStats(bytes).extra, { memo: 1 });
    assert.equal(restored(bytes).preferences.daily, 3100);
  } finally {
    db.close();
  }
});
test("未设置目标的空统计保持省略，损坏目标拒绝覆盖，旧格式数字字符串可读取", () => {
  const bytes = exportArchive(initial());
  assert.equal(unpack(bytes).settings[statsKey], undefined);
  const withTarget = (targets) =>
    patched(bytes, (s) => {
      s[statsKey] = JSON.stringify({ version: 1, days: {}, targets });
    });
  const legacy = restored(withTarget({ manual: "603" }));
  assert.equal(legacy.preferences.otherDaily, 603);
  assert.equal(legacy.preferences.modelDaily, 4000);
  const damaged = withTarget({ ai: "未设置" });
  const data = restored(damaged);
  assert.deepEqual(
    savedStats(exportArchive(data, damaged)),
    savedStats(damaged),
  );
  data.preferences.modelDaily = 22;
  assert.throws(() => exportArchive(data, damaged), /码字统计/);
});
