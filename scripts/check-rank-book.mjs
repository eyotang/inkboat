import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import { bookWindowSize, rankBookTarget } from "../src/core/rankBook.ts";
import { fanqieCover, fanqieThumbs } from "../src/core/rankCover.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const read = (file) =>
  execFileSync("git", ["-C", referenceRoot, "show", rev + ":" + file], {
    encoding: "utf8",
  });
const vue = read("src/views/NovelRank/index.vue"),
  rust = read("src-tauri/src/lib.rs"),
  crawler = read("src/utils/local-rank-crawler.ts");
const section = (s, from, to) => {
  const start = s.indexOf(from),
    end = s.indexOf(to, start + from.length);
  assert(start >= 0 && end > start);
  return s.slice(start, end);
};
const calls = [];
const old = runInNewContext(
  stripTypeScriptTypes(
    section(
      crawler,
      "const normalizeUrlAttr",
      "export const parseFanqieRankHtml",
    ) + section(vue, "const openBook =", "const exportXlsx ="),
  ) + "\n({openBook,pickBestCoverUrl,coverMapFromInitialState})",
  { openLink: (url, opts) => calls.push([url, opts.title]) },
);
const size = (name) =>
  Number(rust.match(new RegExp("const WEBVIEW_" + name + ": f64 = (\\d+)"))[1]);
for (const [key, prefix] of [
  ["defaultSize", "DEFAULT"],
  ["minSize", "MIN"],
]) {
  assert.deepEqual(bookWindowSize[key], {
    width: size(prefix + "_WIDTH"),
    height: size(prefix + "_HEIGHT"),
  });
}
console.log("PASS", rev, "desktop content size", bookWindowSize);
for (const [platform, girl, bookUrl] of [
  ["fanqie", false, "https://fanqienovel.com/page/123"],
  ["qimao", true, "https://www.qimao.com/shuku/123/"],
  ["qidian", false, "https://www.qidian.com/book/123/"],
  ["qidian", true, "https://www.qdmm.com/book/123/"],
]) {
  old.openBook({ bookUrl, bookTitle: "春山" });
  const target = rankBookTarget(
    { platform, girl },
    { id: "123", title: "春山" },
  );
  assert.deepEqual([target.url, target.title], calls.at(-1));
}
console.log("PASS four canonical book URL/title dispatches");
const staticUrl = "https://p3.fqnovelpic.com/novel-static/placeholder.jpg",
  url = "https://p6.fqnovelpic.com/novel-pic/cover.png?x=1&amp;y=2",
  other = "https://p3.fqnovelpic.com/x.png";
for (const src of ["", staticUrl, url, other])
  for (const lazy of ["", staticUrl, url, other]) {
    assert.equal(
      fanqieCover(src, lazy) ?? "",
      old.pickBestCoverUrl([src, lazy]),
    );
  }
const json = JSON.stringify({
  rank: {
    book_list: [
      {
        bookId: 1,
        thumbUri: "p3.fqnovelpic.com/novel-pic/x",
        bookTitle: '山"}\\',
      },
      { bookId: "2", thumbUri: "//p6.fqnovelpic.com/novel-pic/y" },
      { bookId: 3, thumbUri: other },
    ],
  },
});
for (const data of [json, "{}", "{invalid}", json.slice(0, -3)]) {
  const page =
    "<script>window.__INITIAL_STATE__ = " + data + ";next();</script>";
  assert.deepEqual(
    [...fanqieThumbs(page)],
    Array.from(old.coverMapFromInitialState(page), (pair) => Array.from(pair)),
  );
}
console.log("PASS 16 image priorities and 4 initial-state assignments");
