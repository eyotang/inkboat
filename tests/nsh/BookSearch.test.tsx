import { test, expect, open } from "nsh/test";
import { initial, book } from "../../src/core/library";
import { queryURL, rightsNotice } from "../../src/core/bookSearch";
const opts = { platform: "macos" as const, width: 440, height: 610 };
function sample() {
  const l = initial();
  l.books[0].name = "甲作品";
  l.books[0].chapters[0].body = "不外发的甲正文";
  l.books.push({ ...book(2), name: "乙作品" });
  return { "library.v1": JSON.stringify(l) };
}
const q = { title: "港", author: "林" },
  url = queryURL(q),
  response = JSON.stringify({
    docs: [
      {
        title: "海港测试",
        key: "/works/OL123W",
        author_name: ["林笺"],
        first_publish_year: 2024,
        download_url: "https://invalid.example",
      },
    ],
    numFound: 1,
  });
const record = {
  title: "北港",
  author: "林岚",
  year: "2025",
  source: "测试目录",
  rights: "合成条目",
};
const file = (books: unknown[]) => [
  {
    name: "catalog.json",
    data: new TextEncoder().encode(
      JSON.stringify({ format: "inkboat-catalog/1", books }),
    ),
  },
];
test("离线书目仅确认后入库，可恢复导入、按双条件筛选、单本引用、重启和移除", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    storage: sample(),
    network: {},
  });
  await a.waitFor("已保存");
  await a.press("书籍检索");
  await a.waitFor("导入本地书目");
  expect(a.layout("导入本地书目")?.clipped).toBe(false);
  a.onPick(() => file([{ ...record, body: "正文" }]));
  await a.press("导入本地书目");
  await a.waitFor(
    "请选择 1 MiB 内的书目 JSON，核对书名、作者、来源和版权说明，不支持夹带正文",
  );
  a.onPick(() =>
    file([record, { ...record, title: "南港", author: "舟" }, record]),
  );
  await a.press("导入本地书目");
  await a.waitFor("确认导入书目");
  await a.press("取消导入");
  await a.waitFor("本地书目 · 0 条");
  await a.press("导入本地书目");
  await a.press("确认导入书目");
  await a.waitFor("本地书目 · 2 条");
  await a.type("id:catalogTitle", q.title);
  await a.type("id:catalogAuthor", q.author);
  await a.waitFor("本地书目 · 1 条");
  await a.waitFor("提供方声明 · 合成条目");
  expect(a.shows("南港")).toBe(false);
  await a.press("加入本书参考");
  await a.press("加入本书参考");
  await a.wait(500);
  const saved = JSON.parse(a.storage()["library.v1"]!);
  expect(saved.bibliography.length).toBe(2);
  expect(
    saved.books[0].cards.filter(
      (r: any) => r.kind === "参考" && r.content.includes("北港"),
    ).length,
  ).toBe(1);
  expect(JSON.stringify(saved.books[1]).includes("北港")).toBe(false);
  expect(a.requests().length).toBe(0);
  const b = await open("../../App.tsx", {
    ...opts,
    storage: a.storage(),
    network: {},
  });
  await b.waitFor("已保存");
  await b.press("书籍检索");
  await b.waitFor("本地书目 · 2 条");
  await b.type("id:catalogTitle", "北");
  await b.press("移除");
  await b.press("保留");
  await b.press("移除");
  await b.press("确认移除");
  await b.waitFor("本地书目 · 0 条");
  await b.wait(500);
  expect(JSON.parse(b.storage()["library.v1"]!).bibliography.length).toBe(1);
  expect(b.requests().length).toBe(0);
});
test("仅明确确认联网才发送当前条件，来源与版权随收藏落盘，不保存搜索历史或响应里的链接", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    storage: sample(),
    network: { ["GET " + url]: { body: response } },
  });
  await a.waitFor("已保存");
  await a.press("书籍检索");
  await a.type("id:catalogTitle", q.title);
  await a.type("id:catalogAuthor", q.author);
  await a.press("查询开放书目");
  await a.press("仅查本地");
  expect(a.requests().length).toBe(0);
  await a.press("查询开放书目");
  await a.press("确认联网查询");
  await a.waitFor("海港测试");
  await a.waitFor(rightsNotice);
  await a.press("收藏书目");
  await a.waitFor("已收藏");
  await a.press("查询开放书目");
  await a.wait(450);
  expect(a.requests().length).toBe(1);
  expect(JSON.stringify(a.requests()).includes("不外发的甲正文")).toBe(false);
  const saved = JSON.parse(a.storage()["library.v1"]!);
  expect(saved.bibliography[0].source).toBe("Open Library");
  expect(saved.bibliography[0].rights).toBe(rightsNotice);
  expect(JSON.stringify(saved).includes("invalid.example")).toBe(false);
  await a.press("返回首页");
  await a.press("书籍检索");
  await a.waitFor("本地书目 · 1 条");
  expect(a.shows("已收藏")).toBe(false);
});
test("限流后可重新确认并查询，取消及迟到响应不污染新查询", async () => {
  let count = 0;
  const a = await open("../../App.tsx", {
    ...opts,
    storage: sample(),
    network: {
      ["GET " + url]: () =>
        ++count === 1
          ? { status: 429, body: "" }
          : count === 2
            ? { delay: 800, body: response }
            : { body: JSON.stringify({ docs: [] }) },
    },
  });
  await a.waitFor("已保存");
  await a.press("书籍检索");
  await a.type("id:catalogTitle", q.title);
  await a.type("id:catalogAuthor", q.author);
  await a.press("查询开放书目");
  await a.press("确认联网查询");
  await a.waitFor("来源限流，请稍后再试");
  await a.wait(1150);
  await a.press("查询开放书目");
  await a.press("确认联网查询");
  await a.press("取消读取");
  await a.wait(1150);
  expect(a.shows("海港测试")).toBe(false);
  await a.press("查询开放书目");
  await a.press("确认联网查询");
  await a.waitFor("开放书目无匹配，请精简书名或作者再试。");
  expect(a.requests().length).toBe(3);
});

test("超过十二秒解除忙态，重新确认查询后不展示上次迟到的书目", async () => {
  let count = 0;
  const a = await open("../../App.tsx", {
    ...opts,
    clock: {},
    storage: sample(),
    network: {
      ["GET " + url]: () =>
        ++count === 1
          ? { delay: 18000, body: response }
          : { body: JSON.stringify({ docs: [] }) },
    },
  });
  await a.waitFor("已保存");
  await a.press("书籍检索");
  await a.type("id:catalogTitle", q.title);
  await a.type("id:catalogAuthor", q.author);
  await a.press("查询开放书目");
  await a.press("确认联网查询");
  await a.clock!.fastForward(12100);
  await a.waitFor("书目查询超时，请重试");
  await a.press("查询开放书目");
  await a.press("确认联网查询");
  await a.waitFor("开放书目无匹配，请精简书名或作者再试。");
  await a.clock!.fastForward(7000);
  expect(a.shows("海港测试")).toBe(false);
  expect(a.requests().length).toBe(2);
});

test("切至本地书目预览和取消后均不重现上次在线结果", async () => {
  const a = await open("../../App.tsx", {
    ...opts, storage: sample(), network: { ["GET " + url]: { body: response } },
  });
  await a.waitFor("已保存");
  await a.press("书籍检索");
  await a.compose("id:catalogTitle", "gang");
  await a.keyboard.press("enter");
  expect(a.shows("确认联网查询")).toBe(false);
  await a.compose("id:catalogTitle", "");
  await a.clear("id:catalogTitle");
  await a.type("id:catalogTitle", q.title);
  await a.type("id:catalogAuthor", q.author);
  for (const label of ["清空作者", "查询开放书目", "清空条件", "导入本地书目"]) {
    await a.keyboard.press("tab");
    expect(!!a.viewStyle("role:button[" + label + "]")?.boxShadow).toBe(true);
  }
  await a.press("查询开放书目");
  expect(a.requests().length).toBe(0);
  await a.press("确认联网查询");
  await a.waitFor("海港测试");
  a.onPick(() => file([record]));
  await a.press("导入本地书目");
  await a.waitFor("确认导入书目");
  expect(a.shows("海港测试")).toBe(false);
  await a.press("取消导入");
  expect(a.shows("海港测试")).toBe(false);
  expect(a.requests().length).toBe(1);
});
