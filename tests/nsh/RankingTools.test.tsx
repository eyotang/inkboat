import { test, open, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import { dayKey } from "../../src/core/rankHistory";
const native = "POST http://127.0.0.1:11434/api/chat";
const qimao = "GET https://www.qimao.com/*";
const girl = {
  platform: "qimao",
  audience: "female",
  rankType: "hot",
  category: "*",
};
const key = "qa/rank-1-1-0.json";
const old = [
  {
    day: "2025-03-20",
    rows: [
      {
        id: "80",
        title: "渡口灯火",
        author: "未央",
        category: "现代",
        value: "56万",
        intro: "从海岛返航的少女。",
      },
    ],
  },
];
const snapshot = JSON.stringify(old);
const query = "查看七猫女频大热榜";
const output = {
  done: true,
  done_reason: "stop",
  message: { role: "assistant", content: "已据实核对榜单。" },
};
function call(name: string, args: object = {}) {
  return {
    done: true,
    done_reason: "stop",
    message: {
      role: "assistant",
      content: "",
      tool_calls: [{ function: { name, arguments: args } }],
    },
  };
}
type Opened = Awaited<ReturnType<typeof open>>;
async function setup(
  input: string,
  replies: unknown[],
  storage: Record<string, string> = {},
  network: Record<string, unknown> = {},
) {
  const l = initial();
  l.books[0].notes = "私人设定不发送";
  l.books[0].chapters[0].body = "本书原稿不可附带";
  const a = await open("./RankProbe.tsx", {
    platform: "macos",
    width: 980,
    height: 680,
    storage: {
      "library.v1": JSON.stringify(l),
      "library.v1.backup": JSON.stringify(l),
      ...storage,
    },
    network: { [native]: () => ({ body: replies.shift() }), ...network } as any,
  });
  await a.waitFor("已保存");
  await a.press("模型管理");
  await a.press("id:models-more");
  await a.type("id:localModel", "fixture");
  await a.press("书架");
  await a.press("Agent 写作");
  await a.type("id:studioQuestion", input);
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  return a;
}
async function verify(a: Opened) {
  await a.waitFor("核对榜单结果");
  const before = a.requests().length;
  await a.press("核对榜单结果");
  await a.waitFor("确认回传本次结果");
  expect(a.requests().length).toBe(before);
  await a.press("确认回传本次结果");
}
function sent(a: Opened) {
  const raw = a.requests().at(-1)!.body!;
  expect(/私人设定不发送|本书原稿不可附带/.test(raw)).toBe(false);
  return JSON.parse(JSON.parse(raw).messages.at(-1).content);
}
function data(page: number) {
  return {
    data: {
      table_data: [
        {
          book_id: String(page),
          title: "新书" + page,
          author: "风",
          category1_name: "都市",
          intro: "作品内容" + page,
          number: 220,
        },
      ],
    },
  };
}
test("目录只列日期，选取匹配榜单后才读取本机历史并经二次确认回传", async () => {
  const a = await setup(
    query + "，只读本地",
    [
      call("list_rankings", { platform: "七猫", audience: "女频" }),
      call("read_rankings", { queries: [girl], countTerms: ["少女"] }),
      output,
    ],
    { [key]: snapshot },
  );
  await verify(a);
  await a.waitFor("读取本地榜单");
  const catalog = sent(a);
  expect(catalog.matchingSourceCount).toBe(2);
  expect(catalog.groups[0].sources[0].latestDate).toBe("2025-03-20");
  expect(JSON.stringify(catalog).includes("渡口灯火")).toBe(false);
  expect(a.shows("联网获取最新榜单")).toBe(false);
  await a.press("读取本地榜单");
  await verify(a);
  await a.waitFor("已据实核对榜单。");
  const result = sent(a);
  expect(result.snapshot.items[0].intro).toBe("从海岛返航的少女。");
  expect(result.statistics.count).toBe(1);
  expect(result.freshness.stale).toBe(true);
  expect(a.requests().length).toBe(3);
  expect(a.storage()[key]).toBe(snapshot);
});
test("联网刷新仅请求核实后的频道，不重复读取今日缓存，不对外附带正文", async () => {
  let n = 0;
  const refresh = call("refresh_rankings", { queries: [girl, girl] });
  const a = await setup(
    query + "，请刷新",
    [refresh, refresh, output],
    { [key]: snapshot },
    { [qimao]: () => ({ body: data(++n) }) },
  );
  await a.waitFor("联网获取最新榜单");
  expect(n).toBe(0);
  await a.press("联网获取最新榜单");
  await a.waitFor("核对榜单结果");
  expect(n).toBe(5);
  for (const req of a.requests().slice(1)) {
    expect(req.url.includes("is_girl=1&rank_type=1")).toBe(true);
    expect(!req.body).toBe(true);
  }
  expect(JSON.parse(a.storage()[key])[0].rows.length).toBe(5);
  await verify(a);
  await a.waitFor("已有当天数据，未重复抓取。");
  expect(sent(a).sources[0].crawled).toBe(true);
  await verify(a);
  await a.waitFor("已据实核对榜单。");
  expect(sent(a).current).toBe(true);
  expect(n).toBe(5);
});
test("历史缺失不回退到最新快照，不给出刷新选项", async () => {
  const a = await setup(
    query,
    [call("read_rankings", { date: "2025-01-01" }), output],
    { [key]: snapshot },
  );
  await a.waitFor("读取本地榜单");
  expect(a.shows("联网获取最新榜单")).toBe(false);
  await a.press("读取本地榜单");
  await verify(a);
  await a.waitFor("已据实核对榜单。");
  expect(sent(a).snapshot).toBe(null);
  expect(sent(a).freshness.historical).toBe(true);
  expect(a.requests().length).toBe(2);
});
test("只读、关闭、越权和作者未指定平台时不提供联网入口", async () => {
  for (const [question, mode, field] of [
    ["只读取本地缓存，" + query, "manual", "blocked"],
    [query, "off", "blocked"],
    ["查看起点女频月票榜", "manual", "blocked"],
    ["先看看榜单", "manual", "needsScope"],
  ]) {
    const a = await setup(
      question,
      [call("refresh_rankings", { queries: [girl] }), output],
      { [key]: snapshot, "ranks.mode.v1": mode },
    );
    await verify(a);
    await a.waitFor("已据实核对榜单。");
    expect(sent(a)[field]).toBe(true);
    expect(a.requests().length).toBe(2);
    expect(a.storage()[key]).toBe(snapshot);
    expect(a.storage()["ranks.mode.v1"]).toBe(mode);
  }
});
test("先问作者，不把模型给出的其他平台选项当成访问范围", async () => {
  const prompt = call("ask_author", {
    question: "看哪家平台？",
    afterAnswer: "continue",
    options: [
      { title: "七猫女频大热榜，只读本地" },
      { title: "起点男频月票榜" },
    ],
  });
  const a = await setup(
    "先看榜单再定题材",
    [prompt, call("read_rankings", { queries: [girl] }), output],
    { [key]: snapshot },
  );
  await a.waitFor("询问作者");
  await a.press("七猫女频大热榜，只读本地");
  await a.press("提交回答");
  await a.press("确认回传本次结果");
  await a.waitFor("读取本地榜单");
  expect(a.shows("联网获取最新榜单")).toBe(false);
  await a.press("读取本地榜单");
  await verify(a);
  await a.waitFor("已据实核对榜单。");
  expect(sent(a).snapshot.statDate).toBe("2025-03-20");
});
test("取消正在抓取的请求，迟到响应不能续页或覆盖缓存", async () => {
  const a = await setup(
    query,
    [call("refresh_rankings", { queries: [girl] })],
    { [key]: snapshot },
    { [qimao]: { delay: 900, body: data(1) } },
  );
  await a.waitFor("联网获取最新榜单");
  await a.press("联网获取最新榜单");
  await a.wait(150);
  expect(a.requests().length).toBe(2);
  await a.press("取消工具对话");
  await a.wait(1200);
  expect(a.requests().length).toBe(2);
  expect(a.storage()[key]).toBe(snapshot);
  expect(a.shows("核对榜单结果")).toBe(false);
});
test("缺页和坏缓存均不覆盖，关闭抓取时仍能复查已有榜单", async () => {
  let n = 0;
  const a = await setup(
    query,
    [call("refresh_rankings", { queries: [girl] })],
    { [key]: snapshot },
    { [qimao]: () => ({ body: ++n === 3 ? {} : data(n) }) },
  );
  await a.waitFor("联网获取最新榜单");
  await a.press("联网获取最新榜单");
  await a.waitFor("重新核对榜单范围");
  expect(n).toBe(3);
  expect(a.storage()[key]).toBe(snapshot);
  const b = await setup(
    query,
    [call("refresh_rankings", { queries: [girl] }), output],
    { [key]: "{" },
  );
  await verify(b);
  await b.waitFor("已据实核对榜单。");
  expect(b.storage()[key]).toBe("{");
  expect(sent(b).blocked).toBe(true);
  const c = await setup(
    query,
    [call("read_rankings", { queries: [girl] }), output],
    { [key]: snapshot, "ranks.mode.v1": "off" },
  );
  await c.waitFor("读取本地榜单");
  expect(c.shows("联网获取最新榜单")).toBe(false);
  await c.press("读取本地榜单");
  await verify(c);
  await c.waitFor("已据实核对榜单。");
  expect(sent(c).snapshot.items[0].bookTitle).toBe("渡口灯火");
});
test("跨平台概览只更新缺少当天样本的两榜，番茄首屏、起点五页与七猫缓存分别可核对", async () => {
  let pages = 0;
  const t = dayKey(new Date());
  const local = JSON.stringify([{ day: t, rows: old[0].rows }]);
  const f = {
    platform: "fanqie",
    audience: "female",
    category: "古风世情",
    rankType: "reading",
  };
  const q = {
    platform: "qidian",
    audience: "female",
    category: "*",
    rankType: "monthTicket",
  };
  const a = await setup(
    "按我指定的三家女频榜单看概览，番茄阅读榜、起点月票榜、七猫大热榜",
    [
      call("read_rankings", { mode: "overview", queries: [girl, f, q] }),
      output,
    ],
    { [key]: local, "ranks.mode.v1": "auto" },
    {
      "GET https://fanqienovel.com/rank/0_2_1139": {
        body: '<ul class="muye-rank-book-list"><li class="rank-book-item"><p class="title"><a href="/page/1">城南</a></p><p class="author"><a><span>合成作者</span></a></p><div class="desc">青梅旧事</div><p class="book-item-count">1.3万人在读</p></li></ul>',
      },
      "GET https://www.qdmm.com/rank/yuepiao/*": () => ({
        body:
          '<div id="rank-view-list"><div class="book-img-text"><ul><li><div class="book-mid-info"><h2><a href="/book/' +
          ++pages +
          '/">月华' +
          pages +
          '</a></h2><p class="author"><a>笔名</a><a>古言</a><a>古典架空</a><span>连载中</span></p><p class="intro">古典架空故事</p></div><div class="book-right-info"><p class="total"><span>100</span>月票</p></div></li></ul></div></div>',
      }),
    },
  );
  await a.waitFor("联网获取最新榜单");
  await a.waitFor("要联网获取最新榜单吗？共 2 个榜单，预计最长用时 6 分钟。");
  expect(a.requests().length).toBe(1);
  await a.press("联网获取最新榜单");
  await verify(a);
  await a.waitFor("已据实核对榜单。");
  const result = sent(a);
  expect(result.sourceCount).toBe(3);
  expect(result.samples[0].snapshot.items[0].bookTitle).toBe("渡口灯火");
  expect(result.samples[1].snapshot.items[0].intro).toBe("青梅旧事");
  expect(result.samples[2].snapshot.items.length).toBe(5);
  expect(result.samples[2].snapshot.items[0].bookUrl).toBe(
    "https://www.qdmm.com/book/1/",
  );
  expect(result.refreshResults.length).toBe(2);
  expect(a.storage()[key]).toBe(local);
  expect(a.storage()["ranks.mode.v1"]).toBe("auto");
  expect(pages).toBe(5);
  expect(a.requests().length).toBe(8);
});
test("选择沿用历史后，同一会话的第二次读取不再催促联网", async () => {
  const a = await setup(
    query,
    [
      call("read_rankings", { queries: [girl] }),
      call("read_rankings", { queries: [girl], keyword: "少女" }),
      output,
    ],
    { [key]: snapshot },
  );
  await a.waitFor("联网获取最新榜单");
  await a.press("读取本地榜单");
  await verify(a);
  await a.waitFor("读取本地榜单");
  expect(a.shows("联网获取最新榜单")).toBe(false);
  await a.press("读取本地榜单");
  await verify(a);
  await a.waitFor("已据实核对榜单。");
  expect(a.requests().length).toBe(3);
  expect(sent(a).snapshot.items[0].itemId).toBe("86:2025-03-20:1");
});
