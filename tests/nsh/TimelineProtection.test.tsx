import { test, open, expect } from "nsh/test";
import { initial, chapter, decode } from "../../src/core/library";
import { saveEvent, eventForm, bindEvent } from "../../src/core/timeline";
import { sectionAt, recycleSection } from "../../src/core/sections";
function fixture() {
  const data = initial(),
    b = data.books[0],
    ch = b.chapters[0];
  ch.title = "回航";
  ch.body = "🌧潮落。潮落。";
  b.chapters.push({ ...chapter(2), title: "归来", body: "番外" });
  const card = saveEvent(b, {
    ...eventForm(b),
    title: "入港",
    timeLabel: "深秋",
  });
  bindEvent(b, card, undefined, {
    chapter: ch,
    body: ch.body,
    start: 5,
    end: 7,
  });
  b.index = 1;
  return data;
}
async function desk(data = fixture()) {
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    width: 1512,
    height: 932,
    platform: "macos",
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("id:rail-时间线");
  await a.waitFor("id:time-edit");
  return a;
}
test("跳转跨章时准确定位第二次出现的选区，重复跳转仍定位同一处", async () => {
  const a = await desk();
  await a.press("跳转");
  await a.wait(60);
  expect(a.value("id:draft")).toBe("🌧潮落。潮落。");
  await a.press("跳转");
  await a.wait(60);
  await a.type("id:draft", "风起");
  expect(a.value("id:draft")).toBe("🌧潮落。风起。");
  await a.press("跳转");
  await a.waitFor("原文已变化，无法定位锚点");
  expect(a.value("id:draft")).toBe("🌧潮落。风起。");
});
test("编辑已回收章节的事件不会解除章节，取消编辑提示确认", async () => {
  const data = fixture(),
    b = data.books[0];
  const old = b.cards[0].material?.chapterId;
  recycleSection(b, sectionAt(b, "chapter", 0)!);
  const a = await desk(data);
  await a.press("id:time-edit");
  await a.type("id:time-summary", "新航线");
  await a.press("取消");
  await a.waitFor("放弃未保存的节点修改？");
  await a.press("继续编辑");
  expect(a.value("id:time-summary")).toBe("新航线");
  await a.press("id:time-save");
  await a.waitFor("已保存时间节点");
  await a.wait(420);
  const card = decode(a.storage()["library.v1"]).books[0].cards[0];
  expect(card.content).toBe("新航线");
  expect(card.material?.chapterId).toBe(old);
  await a.press("id:time-edit");
  await a.type("id:time-summary", "草稿");
  await a.press("取消");
  await a.press("放弃修改");
  await a.press("id:time-edit");
  expect(a.value("id:time-summary")).toBe("新航线");
});
for (const ai of [true, false])
  test(
    ai
      ? "采纳后来源章切换，保留手改内容，由作者确认转为手动新增"
      : "另一窗口修改事件后保留作者输入，转为新节点不覆盖旧节点",
    async () => {
      const raw = JSON.stringify(fixture());
      const a = await open("../TimelineHarness.tsx", {
        width: 1512,
        height: 932,
        platform: "macos",
        storage: { "library.v1": raw, "model.local.scene.analysis": "fixture" },
        network: {
          "POST http://127.0.0.1:11434/api/generate": {
            body: {
              done: true,
              response: JSON.stringify({
                events: [
                  {
                    title: "远航",
                    timeLabel: "日落",
                    summary: "出海",
                    lineType: "main",
                  },
                ],
              }),
            },
          },
        },
      });
      await a.waitFor("已保存");
      await a.press("继续写作");
      await a.press("id:rail-时间线");
      if (ai) {
        await a.press("AI提取");
        await a.press("确认生成建议");
        await a.waitFor("采纳");
        await a.press("采纳");
      } else await a.press("id:time-edit");
      await a.type("id:time-summary", "手改");
      await a.press("id:time-save");
      await a.waitFor("转为手动新增");
      expect(a.enabled("id:time-save")).toBe(false);
      const expected = (ai ? "出海" : "") + "手改";
      expect(a.value("id:time-summary")).toBe(expected);
      await a.press("转为手动新增");
      expect(a.enabled("id:time-save")).toBe(true);
      await a.press("id:time-save");
      await a.waitFor("已保存时间节点");
      await a.wait(410);
      const b = decode(a.storage()["library.v1"]).books[0];
      expect(b.cards.length).toBe(2);
      expect(b.cards[1].content).toBe(expected);
      expect(b.cards[0].content).toBe(ai ? "" : "另一窗口编辑");
      expect(b.cards[1].material?.chapterId).toBe(
        b.chapters[ai ? 1 : 0].storyKey,
      );
    },
  );
test("时间线按原版 560 宽分栏，窄窗上下排列且按钮不裁切", async () => {
  const data = initial(),
    raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    width: 1440,
    height: 900,
    platform: "macos",
    storage: { "library.v1": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("id:rail-时间线");
  await a.waitFor("选择时间节点查看详情");
  for (const width of [1440, 850]) {
    await a.setViewport(width, 780);
    await a.wait(160);
    const pane = a.layout("id:timelinePanel")!,
      list = a.layout("id:timelineList")!,
      detail = a.layout("id:timelineDetail")!;
    expect(a.layout("id:timelineSort")!.width).toBe(123);
    expect(a.layout("id:time-tab-时间轴")!.height).toBe(28);
    if (width === 1440) {
      expect(a.layout("id:writingPanel")!.width).toBe(560);
      expect(pane.width).toBe(559);
      expect(detail.width).toBe(220);
      expect(list.y).toBe(detail.y);
      expect(list.x + list.width).toBe(detail.x);
      expect(list.y - pane.y).toBe(138);
    } else {
      expect(list.x).toBe(detail.x);
      expect(list.y + list.height).toBe(detail.y);
    }
    for (const id of [
      "id:time-tab-时间轴",
      "id:time-tab-未绑定",
      "role:button[新建时间节点]",
      "role:button[AI提取]",
      "role:button[检测]",
      "id:timelineSort",
      "role:button[新建第一个节点]",
    ]) {
      const rect = a.layout(id)!;
      if (
        !rect ||
        rect.clipped ||
        rect.x + rect.width > pane.x + pane.width ||
        rect.x < pane.x
      )
        throw Error(id + " " + JSON.stringify([pane, rect]));
    }
  }
  await a.press("新建第一个节点");
  await a.waitFor("id:time-save");
  expect(a.requests().length).toBe(0);
});
for (const closing of [true, false])
  test(
    closing
      ? "模拟另一窗口收起时间线时保留未提交修改，可继续编辑或放弃"
      : "删除确认期间另一窗口编辑，保留最新节点并重新确认",
    async () => {
      const data = fixture();
      if (closing) data.books[0].cards[0].title = "窗口关闭";
      const a = await open("../TimelineHarness.tsx", {
        width: 1440,
        height: 900,
        platform: "macos",
        storage: { "library.v1": JSON.stringify(data) },
      });
      await a.waitFor("已保存");
      await a.press("继续写作");
      await a.press("id:rail-时间线");
      if (closing) {
        await a.press("id:time-edit");
        await a.type("id:time-summary", "改");
        await a.waitFor("时间节点尚未保存，请先保存或取消");
        expect(a.value("id:time-summary")).toBe("改");
        await a.type("id:time-summary", "完再关");
        expect(a.value("id:time-summary")).toBe("改完再关");
        await a.press("取消");
        await a.press("放弃修改");
        await a.press("id:writingPanelClose");
        expect(a.shows("id:timelinePanel")).toBe(false);
      } else {
        await a.press("删除");
        await a.press("确认删除节点");
        await a.waitFor("时间节点已变更，请重新确认删除");
        expect(a.shows("确认删除节点")).toBe(false);
        await a.wait(420);
        const card = decode(a.storage()["library.v1"]).books[0].cards[0];
        expect(card.removed).toBe(false);
        expect(card.content).toBe("另一窗口编辑");
      }
      expect(a.requests().length).toBe(0);
    },
  );
