import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  qidianURL,
  qidianFile,
  qidianSources,
  qidianTitle,
} from "../src/core/qidian.ts";
import { parseQidian } from "../src/core/qidianHtml.ts";
import { qidian } from "../src/services/qidian.ts";
import { rankLabel, rankFileName, category } from "../src/core/space.ts";
import { scrollFanqie, fanqieUrl } from "../src/core/fanqieScroll.ts";
const id = "9876543210123456789";
const row = `<li data-rid="2"><div class="book-img-box"><a data-bid="${id}" href="//www.qidian.com/book/${id}/"><img src="//unrelated.invalid/x"></a></div>
<div class="book-mid-info"><h2><a href="/book/${id}"><b>海</b>&amp;岸</a></h2>
<p class="author"><a>老舟</a> | <a>玄幻</a> · <a>东方玄幻</a><span>连载</span></p>
<p class="intro">灯塔 &nbsp; 归途</p><p class="update"><a href="/xx">最新更新：归港</a><span>今日</span></p></div>
<div class="book-right-info"><p class="total"><span class="num">1,230</span> 月票</p></div></li>`;
const wrap = (inner) =>
  `<div id="rank-view-list"><div class="book-img-text"><ul>${inner}</ul></div></div>`;
const html = wrap(row);
test("起点 5 个榜源和 5 页 URL 严格限定，历史缓存和单页互相隔离", async () => {
  const caps = JSON.parse(readFileSync("nsh.json", "utf8")).capabilities;
  assert.ok(
    ["www.qidian.com", "www.qdmm.com"].every((host) =>
      caps.network.hosts.includes(host),
    ),
  );
  assert.deepEqual(caps.webview, { hosts: ["fanqienovel.com", "www.qimao.com", "www.qidian.com", "www.qdmm.com"] });
  assert.equal(qidianSources.length, 5);
  const names = new Set();
  for (const { code, girl, kind } of qidianSources) {
    const start =
      "https://www." + (girl ? "qdmm" : "qidian") + ".com/rank/" + kind + "/";
    assert.equal(qidianURL(code, 1), start);
    for (let page = 0; page <= 5; page++) {
      const name = qidianFile(code, page);
      names.add(name);
      assert.ok(rankFileName(name));
      assert.ok(rankLabel(name).startsWith(qidianTitle(code)));
      assert.equal(category(name), "榜单缓存");
      if (page > 1)
        assert.equal(qidianURL(code, page), start + "page" + page + "/");
    }
  }
  assert.equal(names.size, 30);
  for (const name of [
    "rank-qidian-qd86-1.json",
    "rank-qidian-qd23-6.json",
    "../rank-qidian-qd23-1.json",
    "rank-qidian-qd23-1.json.bak",
  ])
    assert.equal(rankFileName(name), false);
  let calls = 0;
  const offline = async () => {
    calls++;
    throw Error();
  };
  for (const [code, page] of [
    ["qd23", 0],
    ["qd24", 1.2],
    ["qd84", 6],
    ["../go", 1],
    ["qd99", 1],
  ])
    await assert.rejects(qidian(code, page, offline));
  assert.equal(calls, 0);
});
test("起点 HTML 只认列表，保留长编号、两级分类、正文以外的信息与可读月票", async () => {
  const input = row + "<script>" + html + "</script><!--" + html + "-->" + html;
  const data = await qidian("qd24", 2, async (url, options) => {
    assert.equal(url, "https://www.qidian.com/rank/yuepiao/page2/");
    assert.equal(options.method, "GET");
    assert.equal(options.redirect, "error");
    assert.equal(options.body, undefined);
    return new Response(input);
  });
  assert.deepEqual(data, [
    {
      id,
      title: "海&岸",
      author: "老舟",
      category: "东方玄幻",
      primary: "玄幻",
      status: "连载",
      intro: "灯塔 归途",
      chapter: "归港",
      updated: "今日",
      value: "1230",
    },
  ]);
  assert.equal(parseQidian(html, "qd23")[0].value, "");
  assert.equal(
    parseQidian(html.replace("1,230", "\ue123"), "qd24")[0].value,
    "",
  );
  for (const input of [
    "请验证",
    row,
    html.slice(0, -6),
    wrap(row + row),
    html.replace("//www.qidian.com", "//wrong.invalid"),
    html.replace("<b>海", "<b>\ue121"),
  ])
    assert.throws(() => parseQidian(input, "qd24"));
  await assert.rejects(
    qidian("qd23", 1, async () => new Response(html, { status: 403 })),
  );
});
const code = "1_2_1014",
  location = fanqieUrl(code);
const fan = (n) => ({
  location,
  html:
    '<ul class="muye-rank-book-list">' +
    Array.from(
      { length: n },
      (_, i) =>
        '<li class="rank-book-item"><div class="title"><a href="/page/' +
        (i + 1) +
        '">作品' +
        i +
        "</a></div></li>",
    ).join("") +
    "</ul>",
});
test("番茄滚动等待首屏，列表增长后连续三次稳定结束，最多十二轮", async () => {
  let polls = 0;
  const rows = await scrollFanqie(
    code,
    async (round) => {
      polls++;
      return round === 0 ? { location, html: "" } : fan(round === 1 ? 10 : 30);
    },
    () => true,
  );
  assert.equal(polls, 6);
  assert.equal(rows.length, 30);
  assert.equal(
    (
      await scrollFanqie(
        code,
        async (i) => fan(i + 1),
        () => true,
      )
    ).length,
    13,
  );
});
test("番茄滚动取消、越域、列表缩短或换源均丢弃结果", async () => {
  let live = true,
    calls = 0;
  await assert.rejects(
    scrollFanqie(
      code,
      async () => {
        live = false;
        calls++;
        return fan(10);
      },
      () => live,
    ),
  );
  assert.equal(calls, 1);
  await assert.rejects(
    scrollFanqie(
      code,
      async () => ({ ...fan(1), location: location + "#next" }),
      () => true,
    ),
  );
  await assert.rejects(
    scrollFanqie(
      code,
      async (i) => fan(i === 0 ? 3 : 2),
      () => true,
    ),
  );
  await assert.rejects(
    scrollFanqie(
      code,
      async (i) =>
        i
          ? { ...fan(3), html: fan(3).html.replace("/page/1", "/page/4") }
          : fan(3),
      () => true,
    ),
  );
});
test("保留截止日及其后 120 天历史，筛选导出保留原名次及上一期变化", async () => {
  const { record, readHistory } = await import("../src/core/rankHistory.ts");
  const { rankCsv, positions } = await import("../src/core/charts.ts");
  const original = parseQidian(html, "qd24");
  const rows = [{ ...original[0], id: "1", title: "另一本" }, ...original];
  const history = Array.from({ length: 121 }, (_, i) => ({
    day: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10),
    rows,
  }));
  const { samples } = record(history.slice(0, 120), history[120]);
  assert.equal(samples.length, 121);
  assert.equal(readHistory(JSON.stringify(samples)).at(-1).day, "2026-01-01");
  const ranked = positions(rows, [{ ...original[0], value: "1200" }]).filter(
    (r) => r.id === id,
  );
  assert.equal(ranked[0].heatChange, 30);
  const filtered = rankCsv(ranked);
  assert.ok(!filtered.includes("另一本"));
  assert.match(filtered, /2,海&岸,老舟,玄幻,连载,1230,-1,归港$/);
});
