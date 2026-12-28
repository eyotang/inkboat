import test from "node:test";
import assert from "node:assert/strict";
import {
  addEntries,
  citation,
  findEntries,
  parseCatalogue,
  parseMetadata,
  queryURL,
  rightsNotice,
  workLink,
} from "../src/core/bookSearch.ts";
import { initial, decode } from "../src/core/library.ts";
import { searchBooks } from "../src/services/bookSearch.ts";

const data = {
  title: "雾 港",
  author: "测试作者",
  year: "2025",
  source: "测试图书目录",
  rights: "合成元数据",
};
const catalogue = (...books) =>
  JSON.stringify({ format: "inkboat-catalog/1", books });
const result = {
  title: data.title,
  key: "/works/OL123W",
  author_name: [data.author],
  first_publish_year: 2025,
  download_url: "https://invalid.example",
};
const q = { title: "雾港 & #1", author: "王/一" },
  signal = new AbortController().signal;
test("书名或作者可独立查询，特殊字符不扩展请求范围，分页有限", () => {
  const url = new URL(queryURL(q, 2));
  assert.equal(url.origin, "https://openlibrary.org");
  assert.deepEqual(
    [...url.searchParams.keys()],
    ["title", "author", "fields", "limit", "page"],
  );
  assert.equal(url.searchParams.get("title"), q.title);
  assert.equal(url.searchParams.get("author"), q.author);
  assert.equal(url.searchParams.get("page"), "2");
  assert.equal(url.searchParams.get("limit"), "12");
  assert.equal(
    new URL(queryURL({ ...q, title: "" })).searchParams.has("title"),
    false,
  );
  assert.equal(
    new URL(queryURL({ ...q, author: "" })).searchParams.has("author"),
    false,
  );
  for (const page of [0, 51, 2.5]) assert.throws(() => queryURL(q, page));
  for (const title of [" ", "x".repeat(121), "\u202e123", "x\ny"])
    assert.throws(() => queryURL({ title, author: "" }));
});
test("仅保留可核对的书目，来源页由作品编号生成，杜绝响应链接和多余字段", async () => {
  const body = {
    num_found: 15,
    docs: [
      result,
      { ...result, key: "OL123W" },
      { ...result, key: "/works/../../invalid" },
    ],
  };
  const { rows, total } = await searchBooks(
    q,
    1,
    signal,
    async (url, options) => {
      assert.equal(url, queryURL(q));
      assert.equal(options.method, "GET");
      assert.equal(options.redirect, "error");
      assert.equal(options.signal, signal);
      assert.deepEqual(Object.keys(options.headers).sort(), [
        "Accept",
        "User-Agent",
      ]);
      return Response.json(body);
    },
  );
  assert.equal(total, 15);
  assert.deepEqual(rows, [
    {
      title: data.title,
      author: data.author,
      year: "2025",
      source: "Open Library",
      rights: rightsNotice,
      work: "OL123W",
    },
  ]);
  assert.equal(workLink(rows[0]), "https://openlibrary.org/works/OL123W");
  assert.equal(workLink({ work: "OL123W?next=1" }), "");
  assert.ok(citation(rows[0]).includes(rightsNotice));
  assert.throws(() =>
    parseMetadata({ docs: [{ ...result, key: "//elsewhere.invalid" }] }),
  );
  assert.throws(() => parseMetadata({ docs: Array(13).fill(result) }));
  assert.deepEqual(parseMetadata({ docs: [] }), { rows: [], total: 0 });
});
test("损坏、超长、限流及非成功响应均可识别，无真实网络", async () => {
  for (const [value, re] of [
    [new Response(null, { status: 429 }), /rate/],
    [new Response(null, { status: 502 }), /source/],
    [new Response("X".repeat(524289)), /size/],
    [new Response("{"), /JSON|Expected/],
    [Response.json({}), /不完整/],
  ]) {
    await assert.rejects(
      searchBooks(q, 1, signal, async () => value),
      re,
    );
  }
});
test("授权书目核对来源与版权，拒绝夹带正文、外链、超量和非法字段", () => {
  for (const row of [
    { rights: "" },
    { source: null },
    { body: "任意正文" },
    { url: "https://example.invalid" },
    { year: 2025 },
    { title: "\t" },
  ]) {
    assert.throws(() => parseCatalogue(catalogue({ ...data, ...row })));
  }
  assert.throws(() => parseCatalogue(catalogue()));
  assert.throws(() => parseCatalogue(catalogue(...Array(501).fill(data))));
  assert.throws(() =>
    parseCatalogue(
      JSON.stringify({
        format: "inkboat-catalog/1",
        books: [data],
        body: "非书目",
      }),
    ),
  );
  const rows = parseCatalogue("\ufeff" + catalogue(data));
  assert.equal(rows[0].source, "本地书目 · 测试图书目录");
  assert.equal(rows[0].rights, "提供方声明 · 合成元数据");
  assert.equal(workLink(rows[0]), "");
});
test("本机与开放书目去重、双条件查找、旧库兼容、损坏回读保护", () => {
  const l = initial();
  assert.equal(decode(JSON.stringify(l)).bibliography, undefined);
  const local = parseCatalogue(
    catalogue(data, { ...data, title: "归航", author: "test User" }),
  );
  const all = addEntries(local, [
    ...local,
    ...parseMetadata({ docs: [result] }).rows,
  ]);
  assert.equal(all.length, 3);
  assert.deepEqual(findEntries(all, { title: "归", author: "TESTuser" }), [
    local[1],
  ]);
  assert.deepEqual(findEntries(all, { title: "归", author: data.author }), []);
  l.bibliography = all;
  assert.deepEqual(decode(JSON.stringify(l)).bibliography, all);
  for (const rows of [
    [all[0], all[0]],
    [{ ...all[2], work: "malformed" }],
    [{ ...all[2], rights: "公版" }],
    [{ ...all[0], url: "example.invalid" }],
  ]) {
    assert.throws(() => decode(JSON.stringify({ ...l, bibliography: rows })));
  }
  assert.throws(() =>
    addEntries(
      [],
      Array.from({ length: 1001 }, (_, i) => ({
        ...local[0],
        title: String(i),
      })),
    ),
  );
});

test("取消后立即结束不响应中止的读取，也不接受迟到的书目", async () => {
  const controller = new AbortController();
  let finish;
  const pending = new Promise((resolve) => {
    finish = resolve;
  });
  const search = searchBooks(q, 1, controller.signal, () => pending);
  controller.abort();
  const outcome = await Promise.race([
    search.then(
      () => "result",
      () => "cancelled",
    ),
    new Promise((resolve) => setImmediate(() => resolve("waiting"))),
  ]);
  finish(Response.json({ docs: [result] }));
  assert.equal(outcome, "cancelled");
  await assert.rejects(search);
  let sent = false;
  await assert.rejects(
    searchBooks(q, 1, controller.signal, async () => {
      sent = true;
      return Response.json({ docs: [] });
    }),
  );
  assert.equal(sent, false);
});
