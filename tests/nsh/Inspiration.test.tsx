import { open, test, expect } from "nsh/test";
import { book, initial } from "../../src/core/library";

const opts = { platform: "macos" as const, width: 1260, height: 850 };
const spark = (content: string) => ({
  title: content,
  content,
  kind: "灵感" as const,
  removed: false,
});
function fixture() {
  const l = initial();
  l.books[0].cards.push(spark("#灯塔 灯灭"), spark("风声"));
  const other = book(2);
  other.jot = "#航海 他书";
  other.cards.push({ ...spark(other.jot), syncJot: true });
  l.books.push(other);
  const raw = JSON.stringify(l);
  return { "library.v1": raw, "library.v1.backup": raw };
}

test("首页灵感独立录入、分类、置顶、复制、废稿与重新打开", async () => {
  const a = await open("../../App.tsx", { ...opts, storage: fixture() });
  await a.waitFor("已保存");
  await a.press("灵感素材");
  await a.waitFor("每日推荐灵感");
  expect(a.layout("id:spark")?.clipped).toBe(false);
  expect(a.layout("热门素材")?.clipped).toBe(false);
  await a.press("role:button[填入标签灯塔]");
  expect(a.value("id:spark")).toBe("#灯塔 ");
  await a.press("保存灵感");
  await a.waitFor("请输入灵感内容");
  await a.type("id:spark", "落日");
  await a.press("保存灵感");
  await a.waitFor("#灯塔 落日");
  await a.press("#灯塔 · 2");
  expect(a.shows("风声")).toBe(false);
  await a.type("id:inspirationQuery", "落日");
  await a.press("复制");
  expect(a.clipboard()).toBe("#灯塔 落日");
  await a.press("置顶");
  await a.waitFor("取消置顶");
  await a.press("移至废稿");
  await a.press("查看废稿");
  await a.press("恢复卡片");
  await a.press("返回在用");
  await a.waitFor("取消置顶");
  await a.waitFor("已保存");
  expect(a.requests().length).toBe(0);
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("灵感素材");
  await b.waitFor("取消置顶");
  await b.press("#灯塔 落日");
  await b.type("id:inspirationEdit", "潮声");
  await b.wait(1050);
  expect(
    JSON.parse(b.storage()["library.v1"]).books[0].cards.at(-1).content,
  ).toBe("#灯塔 落日潮声");
  await b.press("完成编辑");
  await b.waitFor("#灯塔 落日潮声");
});

test("窄窗隔离其他书的灵感，推荐只用本书，确认前不请求", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    width: 500,
    height: 475,
    storage: fixture(),
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done: true, response: "#悬疑 遗失的信" },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("灵感素材");
  await a.waitFor("灵感列表");
  expect(a.shows("#航海 他书")).toBe(false);
  await a.press("只看本书");
  expect(a.shows("#航海 他书")).toBe(false);
  await a.press("查看全库灵感");
  await a.type("id:inspirationQuery", "他书");
  await a.waitFor("没有匹配的灵感");
  await a.clear("id:inspirationQuery");
  await a.press("预览推荐输入");
  await a.type("id:sparkModel", "fixture");
  expect(a.requests().length).toBe(0);
  await a.press("确认本机推荐");
  await a.waitFor("采纳到灵感输入框");
  expect(a.requests()[0].body!.includes("他书")).toBe(false);
  expect(a.requests()[0].body!.includes("灯灭")).toBe(true);
  await a.press("采纳到灵感输入框");
  expect(a.value("id:spark")).toBe("#悬疑 遗失的信");
  await a.press("保存灵感");
  await a.press("只看本书");
  expect(a.shows("#航海 他书秘密")).toBe(false);
  await a.wait(420);
  const l = JSON.parse(a.storage()["library.v1"]);
  expect(l.inspirations.length).toBe(0);
  expect(l.books[0].cards.at(-1).tag).toBe("悬疑");
  expect(l.books[1].jot).toBe("#航海 他书");
});

test("行内补全标签后继续编辑，保存跨过搜索和分类边界，失焦不丢末尾", async () => {
  const a = await open("../../App.tsx", { ...opts, storage: fixture() });
  await a.waitFor("已保存");
  await a.press("灵感素材");
  await a.type("id:inspirationQuery", "灯灭");
  await a.press("#灯塔 · 1");
  await a.press("#灯塔 灯灭");
  await a.clear("id:inspirationEdit");
  await a.type("id:inspirationEdit", "#海");
  await a.keyboard.press("enter");
  await a.type("id:inspirationEdit", "靠岸");
  await a.wait(1000);
  expect(a.value("id:inspirationEdit")).toBe("#海 靠岸");
  await a.type("id:inspirationEdit", "了");
  await a.keyboard.press("tab");
  await a.waitFor("#海 靠岸了");
  await a.wait(400);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].cards[0].content).toBe(
    "#海 靠岸了",
  );
});
