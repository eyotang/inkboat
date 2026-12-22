import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  bookHosts,
  publicLink,
  rankBookTarget,
  bookWindowTitle,
  qidianBookHost,
} from "../src/core/rankBook.ts";
import {
  rankFile,
  readRanks,
  writeRanks,
} from "../src/exchange/rankArchive.ts";
import { parseQidian } from "../src/core/qidianHtml.ts";
const row = { id: "12345678901234567890", title: " 同名作品 " };
test("每个平台使用数字书号，起点男女频独立，标题按 Unicode 字符截断", () => {
  const caps = JSON.parse(readFileSync("nsh.json", "utf8")).capabilities;
  assert.deepEqual(caps.webview, { hosts: bookHosts });
  const keys = new Set();
  for (const [platform, girl, domain, path] of [
    ["fanqie", true, bookHosts[0], "page"],
    ["qimao", false, bookHosts[1], "shuku"],
    ["qidian", false, bookHosts[2], "book"],
    ["qidian", true, bookHosts[3], "book"],
  ]) {
    const target = rankBookTarget({ platform, girl }, row);
    assert.equal(
      target.url,
      "https://" +
        domain +
        "/" +
        path +
        "/" +
        row.id +
        (platform === "fanqie" ? "" : "/"),
    );
    assert.equal(target.title, "同名作品");
    assert.deepEqual(
      target.hosts,
      platform === "qidian" ? bookHosts.slice(2) : [domain],
    );
    assert.equal(
      rankBookTarget({ platform, girl }, { ...row, missingBookId: true }),
      null,
    );
    keys.add(target.key);
    for (const id of [
      "",
      "1/path",
      "1?x=2",
      "1\n2",
      "1".repeat(33),
      "https://another.invalid/",
    ])
      assert.equal(publicLink({ platform, girl }, id), null);
  }
  assert.equal(keys.size, 4);
  assert.equal(bookWindowTitle("  " + "🌙".repeat(65)), "🌙".repeat(60));
  assert.equal(bookWindowTitle("  "), "网页查看");
});
test("起点绝对链接核对域名和书号，省略来源参数，读取网页和恢复快照一致", () => {
  const href = "https://www.qidian.com/book/123/?from=rank";
  for (const url of [
    "https://www.qidian.com.evil.invalid/book/123/",
    "https://www.qdmm.com/book/456/",
    "https://www.qidian.com@evil.invalid/book/123/",
  ])
    assert.equal(qidianBookHost(url, "123"), undefined);
  const page =
    '<div id="rank-view-list"><div class="book-img-text"><ul><li data-rid="1"><div class="book-mid-info"><h2><a href="' +
    href +
    '">白夜</a></h2><p class="author"><a>云</a><a>玄幻</a><a>东方玄幻</a></p></div></li></ul></div></div>';
  assert.equal(parseQidian(page, "qd84")[0].bookHost, "www.qidian.com");
  const value = {
    sourceId: 84,
    statDate: "2026-04-01",
    fetchedAt: 1000,
    items: [
      {
        bookId: "123",
        bookUrl: href,
        rankNo: 1,
        bookTitle: "白夜",
        authorName: "云",
        categoryName: "玄幻",
      },
    ],
  };
  const files = {
    [rankFile]: new TextEncoder().encode(
      JSON.stringify({
        db: "ew-local-rank",
        store: "kv",
        keyPath: null,
        records: [{ key: "snap:84:" + value.statDate, value }],
      }),
    ),
  };
  const bundle = readRanks(files),
    restored = bundle.histories.get(84)[0].rows[0];
  const scope = { platform: "qidian", girl: true };
  assert.equal(
    rankBookTarget(scope, restored).url,
    "https://www.qidian.com/book/123/",
  );
  assert.equal(
    rankBookTarget(scope, { ...restored, bookHost: "elsewhere.invalid" }).url,
    "https://www.qdmm.com/book/123/",
  );
  restored.title = "白昼";
  writeRanks(files, bundle);
  assert.equal(
    JSON.parse(new TextDecoder().decode(files[rankFile])).records[0].value
      .items[0].bookUrl,
    "https://www.qidian.com/book/123/",
  );
});
import { rankCover, fanqieCover, fanqieThumbs } from "../src/core/rankCover.ts";
import { parseFanqie } from "../src/core/fanqieHtml.ts";
import { qimao } from "../src/services/online.ts";
test("番茄书号关联初始封面，内嵌 JSON 损坏时回退懒加载图，不执行页面脚本", () => {
  const html =
    '<ul class="muye-rank-book-list"><li class="rank-book-item"><div class="book-cover"><img src="//p3.fqnovelpic.com/novel-static/x" data-original="//p6.fqnovelpic.com/novel-pic/y?x=1&amp;y=2"></div><p class="title"><a href="/page/123">海</a></p></li></ul>';
  const state = JSON.stringify({
    rank: {
      book_list: [
        {
          bookId: "123",
          bookTitle: '{ } "}',
          thumbUri: "p9.fqnovelpic.com/novel-pic/ok",
        },
      ],
    },
  });
  const page = (raw) =>
    "<script>window.__INITIAL_STATE__ = " +
    raw +
    ";throw Error()</script>" +
    html;
  assert.equal(
    parseFanqie(page(state), "1_2_1014")[0].coverUrl,
    "https://p9.fqnovelpic.com/novel-pic/ok",
  );
  for (const raw of ["{bad}", "{}", "null", state.slice(0, -1)])
    assert.equal(
      parseFanqie(page(raw), "1_2_1014")[0].coverUrl,
      "https://p6.fqnovelpic.com/novel-pic/y?x=1&y=2",
    );
  assert.equal(fanqieThumbs(page("{bad}")).size, 0);
  const placeholder = "https://p3.fqnovelpic.com/novel-static/image";
  assert.equal(fanqieCover("", placeholder), placeholder);
});
test("起点封面只取书封节点，七猫取 image_link，图片地址只允许对应图床", async () => {
  const html =
    '<div id="rank-view-list"><div class="book-img-text"><ul><li data-rid="1"><div class="book-img-box"><a href="/book/1"><img src="//bookcover.yuewen.com/qdbimg/1"></a></div><div class="book-mid-info"><h2><a href="/book/1">白夜</a></h2><p class="author"><a>云</a><a>玄幻</a><a>东方玄幻</a></p></div></li></ul></div></div>';
  assert.equal(
    parseQidian(html, "qd23")[0].coverUrl,
    "https://bookcover.yuewen.com/qdbimg/1",
  );
  const cover = "https://pic.wtzw.com/cover/1.jpg";
  const list = await qimao(false, 1, 1, async () =>
    Response.json({
      data: {
        table_data: [
          { book_id: "1", title: "山", author: "水", image_link: cover },
        ],
      },
    }),
  );
  assert.equal(list[0].coverUrl, cover);
  for (const input of [
    cover,
    "file:///tmp/test",
    "https://p3.fqnovelpic.com:1234/x",
    "https://p3.fqnovelpic.com@other.invalid/x",
    "https://p3.fqnovelpic.com.evil.invalid/x",
    "https://p3.fqnovelpic.com/" + "a".repeat(2048),
  ])
    assert.equal(rankCover("fanqie", input), undefined);
});
