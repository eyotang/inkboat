import { test } from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import {
  exportArchive,
  importArchive,
  unpack,
  digest,
} from "../src/exchange/archive.ts";
import { combineArchives } from "../src/exchange/combine.ts";
function sample() {
  const lib = initial(),
    b = lib.books[0];
  b.chapters[0].body = "正文";
  b.chapters[0].history = ["旧稿"];
  b.chapters[0].formats = [null];
  b.cards = ["甲", "乙"].map((title, i) => ({
    kind: "角色",
    title,
    content: "资料" + title,
    node: i + 1,
    removed: false,
    links: i ? [] : [{ to: 2, label: "先行" }],
  }));
  return lib;
}
const refs = (raw) =>
  JSON.parse(new TextDecoder().decode(unpack(raw).files["idb/reference.json"]))
    .records;
for (const mode of ["原档废稿", "新增废稿", "反向重边"])
  test(mode + " 迁入重导恢复", () => {
    const raw = exportArchive(sample()),
      sha = digest(raw);
    const lib = importArchive(raw, "a").data;
    const [a, b] = lib.books[0].cards;
    if (mode === "反向重边") b.links = [{ to: a.node, label: "返回" }];
    else if (mode === "原档废稿") a.removed = true;
    else
      lib.books[0].cards.push({
        kind: "角色",
        title: "丙",
        removed: true,
        content: "未丢",
      });
    const zip = exportArchive(decode(JSON.stringify(lib)), raw);
    const doc = refs(zip)[0].value;
    assert.equal(doc.characterRelations.length, 1);
    assert.equal(doc.characterRelations[0].label, "先行");
    const again = importArchive(zip, "b").data,
      book = again.books[0];
    console.log(
      mode,
      doc.characterRelations,
      book.cards.map((c) => [c.title, c.removed, c.links]),
      book.chapters[0].history,
    );
    assert.deepEqual(book.chapters[0].history, ["旧稿"]);
    if (mode === "反向重边") {
      assert.equal(book.cards[1].links[0].label, "返回");
      book.cards.reverse();
    } else {
      const trash = book.cards.find((c) => c.removed);
      assert.equal(trash.content, mode === "原档废稿" ? "资料甲" : "未丢");
      trash.removed = false;
    }
    const saved = exportArchive(again, zip);
    for (const merged of importArchive(combineArchives([saved, saved]), "c")
      .data.books) {
      assert.ok(merged.cards.every((c) => !c.removed));
      const [x, y] = ["甲", "乙"].map((name) =>
        merged.cards.find((c) => c.title === name),
      );
      assert.deepEqual(x.links, [{ to: y.node, label: "先行" }]);
      if (mode === "反向重边")
        assert.deepEqual(y.links, [{ to: x.node, label: "返回" }]);
    }
    assert.equal(digest(raw), sha);
  });
