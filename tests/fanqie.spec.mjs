import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fanqieSources, fanqieFile, fanqieTitle } from "../src/core/fanqie.ts";
import { parseFanqie } from "../src/core/fanqieHtml.ts";
import {
  rankFileName,
  rankLabel,
  category,
  cleanable,
} from "../src/core/space.ts";
import { fanqie } from "../src/services/fanqie.ts";
const id = "1_2_1014";
const item = `<li class="rank-book-item subsection">
<div class="book-item-index"><h1>1</h1></div>
<div class="title"><a href="/page/7283949424828472278?x"><span>潮 &amp; 🌊</span>&#58670;</a></div>
<p class="author"><a href="/author"><span>白舟</span></a></p>
<div class='book-item-count'>1.5万 人在读</div>
<div class=desc> <span>渔火</span>&nbsp; 灯塔 </div>
<div class="book-item-footer-status">连载中</div>
<div class="book-item-footer-last"><a class=chapter href="/reader/456">最近更新：初见</a></div>
<div class="book-item-footer-time">今天</div></li>`;
const html = `<!doctype html><html><script>const fake='${item}'</script><!--${item}--><body>${item}<ul class="muye-rank-book-list">${item}</ul></body></html>`;
test("原版 74 个分类源一一对应，缓存仅认可已登记来源", () => {
  assert.ok(
    JSON.parse(
      readFileSync("nsh.json", "utf8"),
    ).capabilities.network.hosts.includes("fanqienovel.com"),
  );
  assert.equal(fanqieSources.length, 74);
  assert.equal(fanqieSources.filter((s) => s.girl).length, 36);
  assert.equal(new Set(fanqieSources.map((s) => s.code)).size, 74);
  for (const { code } of fanqieSources) {
    const name = fanqieFile(code);
    assert.ok(rankFileName(name));
    assert.equal(category(name), "榜单缓存");
    assert.equal(rankLabel(name), fanqieTitle(code) + " · 跨日历史");
  }
  const good = { name: fanqieFile(id), time: 1, size: 12 };
  const others = [
    "rank-fanqie-1_2_0000.json",
    "../" + good.name,
    good.name + ".backup",
    "fanqie-1_2_1014-out.csv",
    "rank-fanqie-0_2_1014.json",
  ];
  assert.deepEqual(
    cleanable([good, ...others.map((name) => ({ ...good, name }))]),
    [good],
  );
});
test("榜单首屏只提取列表内书籍，保留长 ID、实体、标题和指标", async () => {
  const expected = [
    {
      id: "7283949424828472278",
      title: "潮 & 🌊0",
      author: "白舟",
      category: "都市高武",
      value: "1.5万",
      metricText: "1.5万 人在读",
      intro: "渔火 灯塔",
      status: "连载中",
      chapter: "初见",
      updated: "今天",
    },
  ];
  assert.deepEqual(parseFanqie(html, id), expected);
  const result = await fanqie(id, async (url, options) => {
    assert.equal(url, "https://fanqienovel.com/rank/" + id);
    assert.equal(options.redirect, "error");
    assert.equal(options.method, "GET");
    assert.equal(options.body, undefined);
    const bytes = new TextEncoder().encode(html);
    return new Response(
      new ReadableStream({
        start(c) {
          for (let i = 0; i < bytes.length; i += 5)
            c.enqueue(bytes.subarray(i, i + 5));
          c.close();
        },
      }),
    );
  });
  assert.deepEqual(result, expected);
});
test("未知来源不外发，错页、空快照、重复 ID 及乱码均拒收", async () => {
  let calls = 0;
  const offline = async () => {
    calls++;
    throw Error();
  };
  for (const code of [
    "",
    "0_2_1014",
    "../rank/1_2_1014",
    "https://external.invalid/",
  ])
    await assert.rejects(fanqie(code, offline));
  assert.equal(calls, 0);
  for (const content of [
    "<html>验证</html>",
    html.replaceAll("潮", "\uf8fe"),
    html.replaceAll("/page/", "https://example.com/page/"),
    html.replace("</ul>", item + "</ul>"),
    html.slice(0, html.lastIndexOf("</li>")),
    html.slice(0, html.lastIndexOf("</ul>")),
  ]) {
    assert.throws(() => parseFanqie(content, id));
  }
  await assert.rejects(
    fanqie(id, async () => new Response(html, { status: 302 })),
  );
});
test("番茄名次旁的箭头仅影响该本书的站点变动", () => {
  for (const [name, delta] of [
    ["up", 4],
    ["down", -4],
  ]) {
    const [row] = parseFanqie(
      html.replaceAll("</h1>", `</h1><p><i class="${name}"></i>4</p>`),
      id,
    );
    assert.equal(row.rankChange, delta);
  }
});
test("站点名次跳号时保留页面 h1 标记的名次", () => {
  const [entry] = parseFanqie(html.replaceAll("<h1>1</h1>", "<h1>23</h1>"), id);
  assert.equal(entry.sourceRank, 23);
});
