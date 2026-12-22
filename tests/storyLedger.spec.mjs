import { test } from "node:test";
import assert from "node:assert/strict";
import { initial, chapter, decode } from "../src/core/library.ts";
import { digest } from "../src/exchange/archive.ts";
import {
  blankLedger,
  corrected,
  checkLedger,
  ledgerIndex,
  ledgerView,
  ledgerContext,
  pendingRanges,
  ledgerPrompt,
  readLedgerResult,
} from "../src/core/storyLedger.ts";

const hash = (s) => digest(new TextEncoder().encode(s));
function example() {
  const data = initial(),
    book = data.books[0];
  book.chapters = [
    "舟已过桥。",
    "他并不知道密信的内容。",
    "少年读完了密信。",
    "　",
  ].map((body, i) => ({
    ...chapter(i + 1),
    body,
    volume: i < 2 ? "上" : "下",
  }));
  const cache = new WeakMap(),
    index = () => ledgerIndex(book, hash, cache);
  const save = (i, values, reviewed = true) => {
    const row = index()[i];
    row.chapter[reviewed ? "storyPage" : "proposedPage"] = {
      editedAt: 100 + i,
      stamp: row.stamp,
      text: { ...blankLedger(), summary: "摘要" + i, ...values },
    };
  };
  const view = (no) => ledgerView(book, index(), no);
  return { data, book, index, save, view };
}

test("按目录和生效章节回看情节、人物知情范围与伏笔，不把未核对记录、未来章节或其他作品记忆带入对话", () => {
  const { book, save, view, data } = example();
  save(0, { opens: "密信", people: "少年｜渡口", facts: "船已离岸" });
  save(1, { unaware: "少年｜信中约定", people: "少年｜桥边" });
  save(
    2,
    { knows: "少年｜信中约定", closes: "密信", people: "少年｜院内" },
    false,
  );
  book.storyOpening = corrected(undefined, 0, "原名阿七", 1);
  book.chapters[2].storyCorrection = corrected(undefined, 0, "已知约定", 3);
  const key = "00000000-0000-0000-0000-000000000001";
  book.chapters[2].memoryKey = key;
  book.memories = [
    {
      id: "00000000-0000-0000-0000-000000000002",
      scope: "book",
      content: "读信后才知道身世",
      revision: 1,
      createdAt: 4,
      updatedAt: 4,
      source: "confirmed",
      sessionId: "1",
      afterChapterKey: key,
    },
  ];
  assert.deepEqual(
    view(0).corrections.map((r) => r.text),
    ["原名阿七"],
  );
  assert.deepEqual(view(1).people[0].knowledge, []);
  const middle = view(2);
  assert.equal(middle.people[0].state, "桥边");
  assert.deepEqual(middle.openThreads, [{ title: "密信", no: 1 }]);
  assert.deepEqual(middle.people[0].knowledge, [
    { fact: "信中约定", knows: false, no: 2 },
  ]);
  assert.doesNotMatch(ledgerContext(middle, 2), /读信后|已知约定|摘要2|院内/);
  assert.deepEqual(view(3).missing, [3]);
  assert.equal(view(3).people[0].knowledge[0].knows, false);
  assert.equal(view(3).corrections.at(-1).fromChat, true);
  assert.doesNotThrow(() => decode(JSON.stringify(data)));
  book.chapters[2].storyPage = book.chapters[2].proposedPage;
  delete book.chapters[2].proposedPage;
  assert.equal(view(3).people[0].knowledge[0].knows, true);
  assert.deepEqual(view(3).openThreads, []);
  assert.equal(view(3).people[0].state, "院内");
  assert.equal(view(2).people[0].knowledge[0].knows, false);
});

test("章节前缀改变时仅保留仍有效的记录，空章无需补记，移除后撤回恢复记录和更正", () => {
  const { book, index, save, view } = example();
  assert.equal(pendingRanges(index()), "1–3");
  save(1, {});
  assert.equal(pendingRanges(index()), "1、3");
  save(0, {});
  save(2, {});
  assert.equal(pendingRanges(index()), "");
  const c = book.chapters[1];
  c.storyCorrection = corrected(undefined, 0, "信由故人寄出", 10);
  c.body = "改写";
  assert.equal(pendingRanges(index()), "2–3");
  assert.deepEqual(
    view(3).entries.map((x) => x.no),
    [1],
  );
  c.body = "他并不知道密信的内容。";
  assert.equal(pendingRanges(index()), "");
  book.chapters.splice(1, 1);
  assert.deepEqual(view(3).corrections, []);
  assert.equal(pendingRanges(index()), "2");
  book.chapters.splice(1, 0, c);
  assert.equal(view(2).corrections[0].text, "信由故人寄出");
  assert.equal(pendingRanges(index()), "");
  c.title = "改章名";
  assert.equal(pendingRanges(index()), "2–3");
  book.chapters.reverse();
  assert.ok(index().every((r) => r.stale));
});

test("补记只发单章，拒绝虚构依据、错误结构、矛盾的知情记录和空摘要", () => {
  const { index } = example(),
    first = index()[0];
  const prompt = ledgerPrompt(first);
  assert.match(prompt, /舟已过桥/);
  assert.doesNotMatch(prompt, /读完了密信|不知道密信的内容/);
  const text = { ...blankLedger(), summary: "过桥", quote: "舟已过桥。" };
  assert.deepEqual(
    readLedgerResult(
      "```json\n" + JSON.stringify(text) + "\n```",
      first.chapter.body,
    ),
    text,
  );
  for (const bad of [
    { summary: " " },
    { quote: "" },
    { quote: "虚构的证据" },
    { people: "无姓名" },
    { knows: "小鱼｜开锁", unaware: "小鱼：开锁" },
    { facts: ["传闻"] },
    { extra: "附带内容" },
  ])
    assert.throws(() =>
      readLedgerResult(JSON.stringify({ ...text, ...bad }), first.chapter.body),
    );
  assert.doesNotThrow(() => checkLedger({ ...text, quote: "" }));
});

test("更正按编辑版本保存，清空后旧窗口不可复写；拒绝损坏的记录", () => {
  const { book, data, save } = example();
  const note = corrected(undefined, 0, "更正", 22);
  const cleared = corrected(note, 22, " ", 22);
  assert.equal(cleared.editedAt, 23);
  assert.throws(() => corrected(cleared, 22, "旧案"));
  assert.throws(() => corrected(cleared, 23, "文".repeat(4001)));
  book.storyOpening = cleared;
  save(0, {});
  assert.doesNotThrow(() => decode(JSON.stringify(data)));
  for (const mutate of [
    (b) => (b.storyOpening.text = 0),
    (b) => (b.chapters[0].storyPage.stamp = "更改"),
    (b) => (b.chapters[0].storyPage.text.quote = undefined),
    (b) => (b.chapters[0].proposedPage = null),
    (b) => (b.storyStyle = {}),
  ]) {
    const bad = structuredClone(data);
    mutate(bad.books[0]);
    assert.throws(() => decode(JSON.stringify(bad)));
  }
});
