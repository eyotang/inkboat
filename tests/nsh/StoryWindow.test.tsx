import { test, open, expect } from "nsh/test";
import { book, initial } from "../../src/core/library";
import { emptyStories } from "../../src/core/stories";

async function desk(local = false) {
  const data = initial(),
    main = data.books[0];
  main.name = "南港";
  main.chapters[0].title = "海上的来信";
  main.stories = emptyStories();
  main.stories.storylines.push({ id: 1, title: "归航", lineType: "main" });
  main.stories.storylineNodes.push({
    id: 2,
    title: "远处的灯塔",
    storylineId: "1",
    positionX: 100,
    positionY: 80,
  });
  data.books.push({ ...book(2), localBookId: 2, name: "暮山" });
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    width: 1216,
    height: 780,
    platform: "macos",
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        delay: 800,
        body: {
          done: true,
          response: JSON.stringify({
            storylines: [
              { title: "迟到的剧情", summary: "不应保留", lineType: "main" },
            ],
          }),
        },
      },
    },
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      "model.local.scene.analysis": local
        ? "fixture"
        : "[远程:deepseek] fixture",
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("id:rail-故事线");
  await a.waitFor("远处的灯塔");
  return a;
}
test("独立故事线窗口保留标签和缩放，收回侧栏后使用同一张导图", async () => {
  const a = await desk();
  const w = a.window("inkboat-story");
  await a.press("放大导图");
  await a.waitFor("88%");
  await a.press("线路管理");
  await a.press("新窗口打开");
  await a.waitUntil(() => !!w.state());
  expect(w.state()?.bounds.size.width).toBe(1180);
  expect(a.shows("id:storyPopout")).toBe(false);
  await a.press("id:rail-故事线");
  await a.waitUntil(() => !w.state());
  await a.waitFor("归航");
  await a.press("思维导图");
  await a.waitFor("88%");
  await a.press("远处的灯塔");
  await a.type("id:storyName", "亮了");
  await a.press("保存并更新导图");
  await a.waitFor("远处的灯塔亮了");
  expect(a.requests().length).toBe(0);
});
test("全局搜索直接切书，关闭旧窗口且不带入它的角色、线路和模型预览", async () => {
  const a = await desk();
  const w = a.window("inkboat-story");
  await a.press("AI生成");
  await a.press("id:storyPopout");
  await a.waitUntil(() => !!w.state());
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "暮山");
  await a.waitFor("id:searchActive-2");
  await a.keyboard.press("enter");
  await a.waitUntil(() => !w.state());
  await a.press("id:rail-故事线");
  await a.waitFor("还没有故事节点");
  expect(a.shows("核对云端请求")).toBe(false);
  expect(a.shows("远处的灯塔")).toBe(false);
  await a.press("AI生成");
  const prompt = a.texts().join("\n");
  expect(prompt.includes("海上的来信")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("原窗口生成中关闭并重开，迟到的建议不能替换当前预览", async () => {
  const a = await desk(true);
  const w = a.window("inkboat-story");
  await a.press("AI生成");
  await a.press("确认生成故事线");
  await a.waitFor("生成中…");
  await a.press("id:storyPopout");
  await a.waitUntil(() => !!w.state());
  await w.pressClose();
  await a.waitUntil(() => !w.state());
  await a.press("id:rail-故事线");
  await a.press("AI生成");
  await a.wait(900);
  expect(a.shows("迟到的剧情")).toBe(false);
  expect(a.shows("确认生成故事线")).toBe(true);
  expect(a.requests().length).toBe(1);
});
test("侧栏可独立查看角色，关闭故事线窗口不丢失侧栏也不保留 AI 预览", async () => {
  const a = await desk();
  const w = a.window("inkboat-story");
  await a.press("AI生成");
  await a.waitFor("核对云端请求");
  await a.press("id:storyPopout");
  await a.waitUntil(() => !!w.state());
  await a.press("id:rail-角色");
  await a.waitFor("id:loreAdd");
  expect(!!w.state()).toBe(true);
  await w.pressClose();
  await a.waitUntil(() => !w.state());
  expect(a.shows("id:loreAdd")).toBe(true);
  await a.press("id:rail-故事线");
  await a.waitFor("远处的灯塔");
  expect(a.shows("核对云端请求")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("独立故事线收回时保留预览，关闭作品后清理窗口和旧作品提示", async () => {
  const a = await desk();
  const w = a.window("inkboat-story");
  await a.press("AI生成");
  await a.press("id:storyPopout");
  await a.waitUntil(() => !!w.state());
  await a.press("id:rail-故事线");
  await a.waitFor("核对云端请求");
  await a.press("id:storyPopout");
  await a.waitUntil(() => !!w.state());
  await a.press("书架");
  await a.waitUntil(() => !w.state());
  await a.press("继续写作");
  await a.press("id:rail-故事线");
  await a.waitFor("远处的灯塔");
  expect(a.shows("核对云端请求")).toBe(false);
  expect(a.requests().length).toBe(0);
});
