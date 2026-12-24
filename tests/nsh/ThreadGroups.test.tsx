import { test, open, expect } from "nsh/test";
import { initial, book } from "../../src/core/library";
const opts = {
  platform: "macos" as const,
  width: 1170,
  height: 840,
  clock: {},
};
const key = "library.v1";
function storage() {
  const lib = initial();
  const prior = {
    task: "写作对话" as const,
    applied: false,
    time: 1700000000000,
    inputTokens: 1,
    outputTokens: 1,
    model: "fixture",
  };
  lib.books[0].runs = [
    { ...prior, turn: { thread: "2", question: "开场请求" }, output: "新篇" },
    {
      ...prior,
      turn: { thread: "1", question: "冬", group: "旧组" },
      output: "第二轮",
    },
    {
      ...prior,
      turn: { thread: "1", question: "春", group: "旧组" },
      output: "钟楼回声，白帆归港。",
    },
    {
      ...prior,
      turn: {
        thread: "3",
        question: "回收的旧稿",
        group: "旧组",
        removed: true,
      },
      output: "不要显示旧回答",
    },
  ];
  lib.books.push({
    ...book(2),
    localBookId: 2,
    threadGroups: [{ name: "其他书私有" }],
  });
  const raw = JSON.stringify(lib);
  return { [key]: raw, [key + ".backup"]: raw };
}
async function page(data: Record<string, string> = storage()) {
  const a = await open("../../App.tsx", {
    ...opts,
    storage: data,
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done: true, response: "生成回复" },
      },
      "POST http://127.0.0.1:11434/api/chat": {
        body: {
          done: true,
          message: { role: "assistant", content: "工具回复" },
        },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.waitFor("新对话");
  return a;
}
async function add(a: Awaited<ReturnType<typeof page>>, name: string) {
  await a.press("新建分组");
  await a.type("id:threadGroupName", name);
  await a.press("保存分组");
}
test("空分组可独立保存，旧会话折叠和重命名持久化，删除不删稿或历史", async () => {
  const a = await page();
  expect(a.shows("其他书私有")).toBe(false);
  await add(a, "情节");
  await add(a, "情节");
  await a.waitFor("已有同名分组");
  await a.press("取消");
  await a.press("折叠分组 旧组");
  expect(a.shows("id:agentThread-1")).toBe(false);
  await a.wait(320);
  const b = await page(a.storage());
  await b.waitFor("情节");
  await b.press("展开分组 旧组");
  await b.waitFor("id:agentThread-1");
  await b.press("管理分组 旧组");
  await b.press("重命名分组");
  await b.clear("id:threadGroupName");
  await b.type("id:threadGroupName", "海边");
  await b.press("保存分组");
  await b.waitFor("海边");
  await b.wait(320);
  const saved = JSON.parse(b.storage()[key]).books[0];
  expect(saved.runs.slice(1).every((r: any) => r.turn.group === "海边")).toBe(
    true,
  );
  await b.press("管理分组 海边");
  await b.press("删除分组");
  await b.waitFor("删除分组「海边」？其中 2 个对话会回到未分组。");
  await b.press("确认删除分组");
  await b.wait(320);
  const final = JSON.parse(b.storage()[key]).books[0];
  expect(final.runs.length).toBe(4);
  expect(final.runs.every((r: any) => !r.turn.group)).toBe(true);
  expect(final.runs[3].turn.removed).toBe(true);
  expect(b.requests().length).toBe(0);
});
for (const tool of [false, true])
  test(
    (tool ? "工具" : "普通") + "对话在分组内发起，后续轮次继承，不发分组名",
    async () => {
      const a = await page();
      await add(a, "私密组名");
      await a.press("在分组 私密组名 新建对话");
      await a.waitFor("新对话 · 私密组名");
      await a.type("id:agentModel", "fixture");
      for (const question of ["新话题", "下一轮"]) {
        await a.type("id:studioQuestion", question);
        await a.press(tool ? "预览本书工具对话" : "预览对话输入");
        await a.press(tool ? "确认请求工具对话" : "确认本机生成");
        await a.waitFor(tool ? "工具回复" : "生成回复");
        await a.wait(300);
      }
      const runs = JSON.parse(a.storage()[key]).books[0].runs;
      expect(runs[0].turn.group).toBe("私密组名");
      expect(runs[1].turn.group).toBe("私密组名");
      expect(a.requests().length).toBe(2);
      expect(a.requests().some((r) => r.body?.includes("私密组名"))).toBe(
        false,
      );
      await a.press("搜索与管理对话");
      await a.press("移到「旧组」");
      await a.wait(320);
      expect(JSON.parse(a.storage()[key]).books[0].runs[1].turn.group).toBe(
        "旧组",
      );
      await a.press("移出分组");
      await a.wait(320);
      expect(
        JSON.parse(a.storage()[key]).books[0].runs[0].turn.group === undefined,
      ).toBe(true);
    },
  );
test("窄窗搜索旧轮的回答，定位预览可返回，不改变草稿，回收内容隔离", async () => {
  const a = await page();
  await a.type("id:studioQuestion", "草稿保留");
  await a.setViewport(530, 630);
  await a.press("展开对话列表");
  await a.press("搜索与管理对话");
  await a.type("id:threadQuery", "白帆");
  await a.waitFor("回复 · 钟楼回声，白帆归港。");
  await a.press("定位回复");
  await a.waitFor("搜索定位 · 第 1 轮 · 回复");
  await a.press("返回搜索");
  await a.press("收起对话列表");
  expect(a.value("id:studioQuestion")).toBe("草稿保留");
  await a.press("展开对话列表");
  await a.press("定位回复");
  await a.press("进入对话");
  await a.waitFor("第二轮");
  expect(a.shows("不要显示旧回答")).toBe(false);
  expect(a.requests().length).toBe(0);
});
