import assert from "node:assert/strict";
import test from "node:test";
import { initial, decode } from "../src/core/library.ts";
import { appendLibrary } from "../src/core/identity.ts";
import { bringBack, recycle } from "../src/core/catalog.ts";
import { singleBook, readTransfer } from "../src/exchange/legacy.ts";
test("same title and chapter, independent v1 copies, reorder, rename, trash and reopen", () => {
  let target = initial();
  const make = (text) => {
    const b = initial().books[0];
    b.chapters[0].body = text;
    b.chapters[0].history = [text + "旧"];
    b.cards = [
      { kind: "灵感", title: "同名", content: text + "卡", removed: false },
    ];
    return b;
  };
  target.books[0] = make("甲");
  const payload = singleBook(make("乙"));
  assert.equal(payload.book.id, 1);
  for (let i = 0; i < 3; i++)
    appendLibrary(target, readTransfer(JSON.stringify(payload)));
  const a = target.books[0],
    b = target.books[1];
  b.name = "乙改名";
  b.cards[0].content = "乙新卡";
  target.books.reverse();
  recycle(target, a);
  target = decode(JSON.stringify(target));
  appendLibrary(target, decode(JSON.stringify(target)));
  bringBack(target, 0);
  target = decode(JSON.stringify(target));
  const rows = [...target.books, ...target.trash.map((x) => x.book)];
  assert.equal(new Set(rows.map((x) => x.localBookId)).size, 8);
  for (const owner of rows) {
    const text = owner.chapters[0].body;
    assert.equal(owner.chapters[0].history[0], text + "旧");
    assert.equal(
      owner.cards[0].content,
      owner.name === "乙改名" ? "乙新卡" : text + "卡",
    );
    console.log(
      owner.localBookId,
      owner.name,
      text,
      owner.chapters[0].history[0],
      owner.cards[0].content,
    );
  }
  assert.equal(rows.find((x) => x.localBookId === 1).chapters[0].body, "甲");
  assert.equal(rows.find((x) => x.localBookId === 2).name, "乙改名");
});
test("legacy duplicate and missing IDs do not displace valid IDs", () => {
  const d = initial();
  delete d.lastBookId;
  d.books.push({ ...d.books[0] }, { ...d.books[0], localBookId: 2 });
  delete d.books[0].localBookId;
  assert.deepEqual(
    decode(JSON.stringify(d)).books.map((b) => b.localBookId),
    [3, 1, 2],
  );
});
