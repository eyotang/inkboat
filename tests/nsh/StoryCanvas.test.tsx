import { test, open, expect } from "nsh/test";
import { initial, book } from "../../src/core/library";
import { emptyStories } from "../../src/core/stories";
function sample() {
  const lib = initial(),
    b = lib.books[0],
    s = emptyStories();
  b.name = "山海信使";
  b.stories = s;
  b.chapters[0].title = "风起南港";
  b.chapters[0].body = "不上传正文";
  b.cards.push(
    { kind: "角色", title: "沈繁", content: "角色隐私", removed: false },
    { kind: "角色", title: "已删除角色", content: "", removed: true },
  );
  lib.books.push({ ...book(2), localBookId: 2, name: "山海信使" });
  lib.books[1].chapters[0].title = "另一本私有标题";
  s.storylines.push({ id: 2, title: "南港纪事", lineType: "main" });
  s.storylineNodes.push(
    {
      id: 10,
      title: "风起",
      summary: "沈繁在灯塔下捡到一封旧信。",
      positionX: 80,
      positionY: 80,
      storylineId: "2",
    },
    {
      id: 11,
      title: "远航",
      summary: "离港前，守塔人点燃信号灯。",
      positionX: 350,
      positionY: 80,
      storylineId: "2",
    },
  );
  const raw = JSON.stringify(lib);
  return {
    platform: "macos" as const,
    width: 1216,
    height: 780,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  };
}
const first = "id:storyNode-10",
  second = "id:storyNode-11",
  handle = "id:storyPort-10-right";
async function canvas() {
  const a = await open("../../App.tsx", sample());
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("id:rail-故事线");
  await a.waitFor(first);
  return a;
}
test("四边拖线到节点，拒绝重复，右键删除，拖到空白处新建并连线", async () => {
  const a = await canvas();
  await a.hover(first);
  await a.drag(handle, second);
  await a.waitFor("连线已保存");
  await a.wait(450);
  const graph = () => JSON.parse(a.storage()["library.v1"]).books[0].stories;
  expect(graph().storylineNodeRelations[0].relationType).toBe("link");
  await a.hover(first);
  await a.drag(handle, second);
  await a.waitFor("这两个节点已有同向连线");
  await a.rightClick("id:storyEdge-10-11-link");
  await a.press("删除连线");
  await a.waitFor("连线已删除");
  await a.hover(first);
  await a.drag("id:storyPort-10-top", { x: 15, y: -70 });
  await a.press("新建节点并连线");
  await a.type("id:storyName", "灯塔");
  await a.press("保存并更新导图");
  await a.waitFor("灯塔");
  await a.wait(450);
  const s = graph();
  expect(s.storylineNodes.length).toBe(3);
  expect(s.storylineNodes[2].positionY < 0).toBe(true);
  expect(s.storylineNodeRelations.length).toBe(1);
  expect(s.storylineNodeRelations[0].fromNodeId).toBe("10");
  expect(s.storylineNodeRelations[0].toNodeId).toBe(
    String(s.storylineNodes[2].id),
  );
  expect(a.requests().length).toBe(0);
});
test("全屏导图支持缩放、小地图平移、适应画布和节点同级菜单", async () => {
  const a = await canvas();
  await a.press("id:storyFullscreen");
  await a.waitFor("100%");
  const start = a.layout(first)!;
  await a.press("放大导图");
  await a.waitFor("110%");
  expect(a.layout(first)!.width > start.width).toBe(true);
  await a.drag("id:storyMinimap", { x: 20, y: 0 });
  expect(a.layout(first)!.x < start.x - 50).toBe(true);
  await a.press("适应画布");
  await a.waitFor("100%");
  expect(a.layout(first)!.x).toBe(start.x);
  await a.rightClick(second);
  await a.press("加同级");
  await a.type("id:storyName", "回信");
  await a.press("保存并更新导图");
  await a.waitFor("回信");
  await a.wait(410);
  const graph = JSON.parse(a.storage()["library.v1"]).books[0].stories;
  expect(graph.storylineNodeRelations[0].relationType).toBe("peer");
  await a.press("退出全屏");
  await a.waitFor("id:storyMap");
  expect(a.requests().length).toBe(0);
});
test("故事线 AI 预览仅含当前作品指定字段，人工采纳一步加入线路和节点", async () => {
  const a = await open("../../App.tsx", {
    ...sample(),
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: {
          done: true,
          response: JSON.stringify({
            storylines: [
              {
                title: "旧信的来处",
                summary: "寻找寄信者",
                lineType: "branch",
              },
            ],
          }),
        },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("模型管理");
  await a.press("id:models-more");
  await a.type("id:localModel", "fixture");
  await a.press("书架");
  await a.press("继续写作");
  await a.press("id:rail-故事线");
  await a.press("AI生成");
  await a.waitFor("确认生成故事线");
  expect(a.requests().length).toBe(0);
  await a.press("确认生成故事线");
  await a.waitFor("旧信的来处");
  const body = a.requests()[0].body!;
  expect(body.includes("风起南港")).toBe(true);
  expect(body.includes("沈繁")).toBe(true);
  expect(/另一本私有标题|不上传正文|角色隐私|已删除角色/.test(body)).toBe(
    false,
  );
  expect(
    JSON.parse(a.storage()["library.v1"]).books[0].stories.storylineNodes
      .length,
  ).toBe(2);
  await a.press("采纳");
  await a.waitFor("已采纳");
  await a.press("清空");
  await a.waitFor("旧信的来处");
  await a.press("仅看主线");
  expect(a.shows("旧信的来处")).toBe(false);
  await a.wait(480);
  const books = JSON.parse(a.storage()["library.v1"]).books;
  expect(books[0].stories.storylines[1].lineType).toBe("branch");
  expect(books[0].stories.storylineNodes[2].storylineId).toBe(
    String(books[0].stories.storylines[1].id),
  );
  expect(books[1].stories).toBe(undefined);
  expect(a.requests().length).toBe(1);
});
test("全屏故事线生成也需单独云端授权，取消不会发出请求", async () => {
  const options = sample();
  const a = await open("../../App.tsx", {
    ...options,
    storage: {
      ...options.storage,
      "model.local.scene.analysis": "[远程:deepseek] fixture",
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("id:rail-故事线");
  await a.press("id:storyFullscreen");
  await a.press("AI生成");
  await a.press("核对云端请求");
  await a.waitFor("核对云端请求 · DeepSeek");
  await a.press("取消请求");
  await a.waitFor("已取消云端请求");
  await a.press("取消");
  await a.waitFor("id:storyNode-10");
  expect(a.requests().length).toBe(0);
  expect(
    JSON.parse(a.storage()["library.v1"]).books[0].stories.storylineNodes
      .length,
  ).toBe(2);
});
test("导图空白处可平移、滚轮缩放和右键新建，取消后图谱不变", async () => {
  const a = await canvas();
  await a.press("id:storyFullscreen");
  await a.waitFor("100%");
  const before = a.layout(first)!;
  await a.drag("id:storyMap", { x: 45, y: 35 });
  expect(a.layout(first)!.x > before.x + 30).toBe(true);
  await a.wheel("id:storyMap", { y: -100 });
  expect(a.layout(first)!.width > before.width).toBe(true);
  await a.press("适应画布");
  await a.rightClick("id:storyMap");
  await a.press("id:storyAction-新建节点");
  await a.waitFor("id:storyName");
  await a.press("取消");
  expect(
    JSON.parse(a.storage()["library.v1"]).books[0].stories.storylineNodes
      .length,
  ).toBe(2);
});
