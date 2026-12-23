import { expect, open, test } from "nsh/test";
import { initial, book } from "../../src/core/library";
const options = { platform: "macos" as const, width: 1216, height: 780 };
test("从空书打开故事线，选区绑定、连线、点选编辑、删除和重开不改变大纲", async () => {
  const lib = initial();
  lib.books.push({ ...book(2), localBookId: 2 });
  lib.lastBookId = 2;
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(lib) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.type("id:draft", "风起江南");
  await a.keyboard.press("mod+a");
  await a.press("id:rail-故事线");
  await a.waitFor("还没有故事节点");
  await a.press("新建第一个节点");
  await a.press("保存草稿");
  await a.waitFor("请填写节点名称");
  await a.type("id:storyName", "初见");
  await a.type("id:storySummary", "回到故乡");
  await a.press("添加绑定");
  await a.waitFor("解除绑定");
  await a.press("保存并更新导图");
  await a.waitFor("初见");
  await a.press("新建节点");
  await a.type("id:storyName", "重逢");
  await a.press("id:storyTarget");
  await a.press("初见");
  await a.type("id:storyEdge", "前缘");
  await a.press("添加连线");
  await a.waitFor("断开连线");
  await a.press("保存草稿");
  await a.waitFor("重逢");
  await a.drag("编辑节点 · 重逢", { x: 0, y: 96 });
  await a.press("编辑节点 · 重逢");
  await a.type("id:storyPlace", "渡口");
  await a.press("保存并更新导图");
  await a.press("绑定关系");
  await a.waitFor("风起江南");
  await a.wait(420);
  const { books } = JSON.parse(a.storage()["library.v1"]);
  expect(books[0].cards.length).toBe(0);
  expect(books[1].stories).toBe(undefined);
  expect(books[0].stories.storylineNodes[1].location).toBe("渡口");
  expect(books[0].stories.storylineNodes[1].positionY > 90).toBe(true);
  expect(books[0].stories.storylineNodeRelations[0].description).toBe("前缘");
  expect(books[0].stories.plotBindings[0].anchorText).toBe("风起江南");
  const next = await open("../../App.tsx", { ...options, storage: a.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.waitFor("id:storyPopout");
  await next.press("编辑节点 · 初见");
  await next.press("删除节点");
  await next.press("确认删除节点");
  await next.wait(430);
  const graph = JSON.parse(next.storage()["library.v1"]).books[0].stories;
  expect(graph.storylineNodeRelations.length).toBe(0);
  expect(graph.storylineNodes.length).toBe(1);
  expect(graph.plotBindings.length).toBe(0);
  expect(next.requests().length).toBe(0);
});
test("线路管理新建支线，窄屏全屏打开节点表单后取消不保存", async () => {
  const a = await open("../../App.tsx", { ...options, width: 650, height: 600 });
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.press("素材");
  await a.press("打开故事线");
  await a.press("id:storyFullscreen");
  await a.press("线路管理");
  await a.press("新建故事线");
  await a.type("id:storyName", "暗流");
  await a.press("id:storyType");
  await a.press("支线");
  await a.press("保存故事线");
  await a.waitFor("暗流");
  await a.press("思维导图");
  await a.press("新建节点");
  await a.type("id:storyName", "放弃稿");
  await a.press("取消");
  await a.waitFor("还没有故事节点");
  await a.wait(380);
  const graph = JSON.parse(a.storage()["library.v1"]).books[0].stories;
  expect(graph.storylines[0].lineType).toBe("branch");
  expect(graph.storylineNodes.length).toBe(0);
  expect(a.requests().length).toBe(0);
});
test("书架单书导入的同名节点可单独编辑，新增子节点并导出保留父子关联和其他字段", async () => {
  const a = await open("../../App.tsx", options);
  const json = JSON.stringify({
    version: 1,
    book: { title: "孤舟", id: 9 },
    volumes: [{ title: "卷一", id: 5, bookId: "9" }],
    chapters: [
      { title: "起航", textContent: "风来", volumeId: "5", id: 8, bookId: "9" },
    ],
    reference: {
      storylines: [{ id: 4, bookId: "9", title: "主线", lineType: "main" }],
      storylineNodes: [
        {
          id: 12,
          bookId: "9",
          storylineId: "4",
          title: "相逢",
          positionX: 80,
          positionY: 80,
          payload: { extra: 55 },
        },
        {
          id: 13,
          bookId: "9",
          storylineId: "4",
          title: "相逢",
          positionX: 350,
          positionY: 80,
        },
      ],
      characters: [{ id: 42, bookId: "9", name: "书生" }],
    },
  });
  await a.waitFor("尚未写入");
  await a.press("我的作品");
  await a.press("导入");
  a.onPick(() => [{ name: "孤舟.json", data: new TextEncoder().encode(json) }]);
  await a.press("选择文件");
  await a.press("解析预览");
  await a.press("确认导入");
  await a.waitFor("导入完成");
  await a.press("打开写作");
  await a.press("id:rail-故事线");
  await a.press("id:storyNode-13");
  await a.type("id:storyName", "旧识");
  await a.press("选择关联角色");
  await a.press("关联角色 · 书生");
  await a.press("完成选择");
  await a.press("保存并更新导图");
  await a.waitFor("相逢旧识");
  await a.hover("id:storyNode-12");
  await a.press("新增子节点 · 相逢");
  await a.type("id:storyName", "次日");
  await a.press("保存并更新导图");
  await a.wait(430);
  await a.press("书架");
  await a.press("我的作品");
  await a.press("导出作品");
  await a.press("JSON");
  await a.press("开始导出");
  await a.press("复制导出内容");
  const ref = JSON.parse(a.clipboard()!).reference;
  expect(ref.storylineNodes[0].payload.extra).toBe(55);
  expect(ref.storylineNodes[1].title).toBe("相逢旧识");
  expect(ref.storylineNodes[1].characterIds).toEqual(["42"]);
  expect(ref.storylineNodeRelations[0].fromNodeId).toBe("12");
  expect(ref.storylineNodeRelations[0].toNodeId).toBe(
    String(ref.storylineNodes[2].id),
  );
  expect(a.requests().length).toBe(0);
});
