import { open, test, expect } from "nsh/test";
import { initial, chapter } from "../../src/core/library";
import { emptyStories } from "../../src/core/stories";
async function start() {
  const data = initial(),
    b = data.books[0];
  b.chapters.push({ ...chapter(2), body: "另外一章不可上传" });
  b.stories = emptyStories();
  b.stories.storylineNodes.push({ id: 34, title: "海路" });
  b.cards.push({ kind: "角色", title: "水手", content: "", removed: false });
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    width: 1512,
    height: 982,
    platform: "macos",
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      "model.local.scene.analysis": "fixture",
    },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: {
          done: true,
          response: JSON.stringify({
            events: [
              {
                title: "回到港湾",
                timeLabel: "三日后",
                lineType: "main",
                summary: "归来",
              },
            ],
          }),
        },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.type("id:draft", "启明星照亮海面");
  await a.keyboard.press("mod+a");
  await a.press("id:rail-时间线");
  await a.waitFor("还没有时间节点");
  return a;
}
test("侧栏时间线可添加并列事件、筛选线路、跨视图详情、拖动重排及绑定选区", async () => {
  const a = await start();
  expect(a.layout("id:writingPanel")!.width).toBe(560);
  await a.press("新建第一个节点");
  await a.press("id:time-save");
  await a.waitFor("请填写事件名称");
  await a.type("id:time-title", "入港");
  await a.type("id:time-timeLabel", "初三");
  await a.type("id:time-location", "东岸");
  await a.type("id:time-summary", "航船靠岸");
  await a.press("id:time-characters-0");
  await a.press("id:time-addParallel");
  await a.type("id:time-parallel-0", "海雾散去");
  await a.press("id:time-save");
  await a.waitFor("海雾散去");
  await a.press("id:time-tab-支线");
  expect(a.shows("入港")).toBe(false);
  await a.press("id:time-tab-全部");
  await a.drag("id:time-event-1", "id:time-event-0");
  await a.press("id:time-tab-卡片列表");
  await a.press("id:time-event-1");
  await a.press("绑定选区");
  await a.waitFor("已关联");
  await a.press("关联");
  await a.press("海路");
  await a.press("id:time-tab-已绑定");
  await a.press("id:time-tab-关联章节");
  await a.waitFor("初三　入港　2个绑定");
  await a.wait(460);
  const b = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(b.cards.map((c: { title: string }) => c.title).join("/")).toBe(
    "水手/海雾散去/入港",
  );
  expect(b.cards[2].material.characterIds[0]).toBe(b.cards[0].storyKey);
  expect(b.stories.plotBindings[0].anchorText).toBe("启明星照亮海面");
  expect(b.stories.plotBindings[1].storylineNodeId).toBe("34");
  await a.press("跳转");
  expect(a.value("id:draft")).toBe("启明星照亮海面");
  expect(a.requests().length).toBe(0);
});
test("时间线 AI 提取逐次确认、只带本章，采纳前可以改名，移除先确认", async () => {
  const a = await start();
  await a.press("AI提取");
  await a.waitFor("确认生成建议");
  expect(a.requests().length).toBe(0);
  await a.press("确认生成建议");
  await a.waitFor("回到港湾");
  expect(a.requests()[0].body!.includes("另外一章不可上传")).toBe(false);
  await a.press("采纳");
  await a.type("id:time-title", "旧址");
  await a.press("id:time-save");
  await a.waitFor("回到港湾旧址");
  await a.press("id:time-edit");
  await a.type("id:time-effect", "得救");
  await a.press("id:time-save");
  await a.press("删除");
  await a.press("确认删除节点");
  await a.waitFor("还没有时间节点");
  await a.wait(430);
  const card = JSON.parse(a.storage()["library.v1"]).books[0].cards[1];
  expect(card.removed).toBe(true);
  expect(card.event.effect).toBe("得救");
  expect(a.requests().length).toBe(1);
});
