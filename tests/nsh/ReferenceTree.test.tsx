import { initial, book } from "../../src/core/library";
import { open, test, expect } from "nsh/test";
const viewport = { platform: "macos" as const, width: 1320, height: 820 };
test("右栏大纲建文件夹、搜索、绑定、修改、重开及删除确认", async () => {
  const a = await open("../../App.tsx", viewport);
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.type("id:draft", "合成章节");
  await a.press("id:rail-大纲");
  await a.waitFor("默认分类");
  await a.press("id:ref-新建文件夹");
  await a.waitFor("重命名");
  await a.clear("id:ref-rename");
  await a.type("id:ref-rename", "第一幕");
  await a.press("id:ref-confirm");
  await a.waitFor("第一幕");
  await a.press("id:ref-新建大纲");
  await a.clear("id:ref-title");
  await a.type("id:ref-title", "风暴");
  await a.type("id:ref-content", "船长驶离港口");
  expect(a.value("id:ref-content")).toBe("船长驶离港口");
  await a.type("id:ref-search", "港口");
  await a.waitFor("风暴");
  await a.type("id:ref-search", "无关资料");
  await a.waitFor("未找到匹配的大纲");
  await a.clear("id:ref-search");
  await a.press("id:ref-actions");
  await a.press("绑定章节");
  await a.press("id:ref-confirm");
  await a.waitFor("已将当前大纲绑定到章节摘要");
  await a.wait(550);
  const saved = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(saved.chapters[0].prosePlan.summary).toBe("船长驶离港口");
  expect(saved.chapters[0].body).toBe("合成章节");
  expect(saved.cards[0].material.parentId).toBe(
    String(saved.materials.folders[0].id),
  );
  const b = await open("../../App.tsx", { ...viewport, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  if (!b.shows("id:ref-title")) await b.press("id:rail-大纲");
  expect(b.value("id:ref-content")).toBe("船长驶离港口");
  await b.press("id:ref-actions");
  await b.press("删除大纲");
  await b.press("取消");
  expect(b.value("id:ref-title")).toBe("风暴");
  await b.press("id:ref-actions");
  await b.press("删除大纲");
  await b.press("确认删除");
  await b.waitFor("请选择左侧大纲进行编辑");
  await b.wait(550);
  expect(JSON.parse(b.storage()["library.v1"]).books[0].cards[0].removed).toBe(
    true,
  );
});
test("设定建组、跨组拖动、删除分组保留条目", async () => {
  const a = await open("../../App.tsx", viewport);
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.press("id:rail-设定");
  await a.press("id:ref-新建设定");
  await a.clear("id:ref-title");
  await a.type("id:ref-title", "山海图");
  await a.type("id:ref-content", "虚构的设定详情");
  await a.press("id:ref-新建分组");
  await a.waitFor("重命名");
  await a.clear("id:ref-rename");
  await a.type("id:ref-rename", "名山");
  await a.press("id:ref-confirm");
  await a.waitFor("名山");
  await a.drag("id:ref-file-0-0", "id:ref-branch-1");
  await a.wait(550);
  const book = () => JSON.parse(a.storage()["library.v1"]).books[0];
  expect(book().cards[0].world.group).toBe("名山");
  await a.press("id:ref-manage-1");
  await a.press("删除分组");
  await a.press("确认删除");
  await a.waitFor("未分组");
  await a.wait(550);
  expect(book().cards[0].material.groupId).toBe(null);
  expect(book().cards[0].content).toBe("虚构的设定详情");
  expect(book().cards[0].removed).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("大纲润色预览只引用所选卡，采用可撤销，切书不串内容", async () => {
  const data = initial();
  data.books[0].cards.push(
    { kind: "大纲", title: "旧大纲", content: "暗潮", removed: false },
    {
      kind: "大纲",
      title: "不相关",
      content: "无关紧要的另一张卡",
      removed: false,
    },
  );
  data.books.push({ ...book(2), name: "邻书", localBookId: 2 });
  const a = await open("../../App.tsx", {
    ...viewport,
    storage: {
      "library.v1": JSON.stringify(data),
      "model.local.scene.writer": "fixture",
    },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: {
          response: "<p><strong>起因</strong>：夜色</p><p>浪高</p>",
          done: true,
        },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("id:rail-大纲");
  expect(a.value("id:ref-content")).toBe("暗潮");
  await a.press("AI润色");
  await a.waitFor("确认生成");
  expect(a.requests().length).toBe(0);
  expect(a.texts().join("\n").includes("无关紧要的另一张卡")).toBe(false);
  await a.press("确认生成");
  await a.waitFor("采用");
  await a.press("采用");
  expect(a.value("id:ref-content")).toBe("起因：夜色\n浪高");
  await a.press("id:ref-undo");
  expect(a.value("id:ref-content")).toBe("暗潮");
  await a.press("id:ref-select-0-1");
  await a.press("id:writingPopout");
  const floating = a.window("inkboat-大纲");
  await a.waitUntil(() => !!floating.state());
  await a.press("id:rail-大纲");
  await a.waitUntil(() => !floating.state());
  expect(a.value("id:ref-content")).toBe("无关紧要的另一张卡");
  await a.keyboard.press("mod+k");
  await a.type("id:globalQuery", "邻书");
  await a.waitFor("id:searchActive-2");
  await a.keyboard.press("enter");
  if (!a.shows("id:ref-search")) await a.press("id:rail-大纲");
  await a.waitFor("请选择左侧大纲进行编辑");
  expect(a.shows("旧大纲")).toBe(false);
  expect(a.requests().length).toBe(1);
});
test("导入富文本可连续编辑与右键改名，保留格式和未知字段", async () => {
  const data = initial();
  data.books[0].cards.push({
    kind: "大纲",
    title: "北风",
    content: "<p><strong>原稿</strong></p>",
    material: { parentId: "0" },
    removed: false,
  });
  const a = await open("../../App.tsx", {
    ...viewport,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("id:rail-大纲");
  expect(a.value("id:ref-content")).toBe("原稿");
  await a.type("id:ref-content", "与后续");
  expect(a.value("id:ref-content")).toBe("原稿与后续");
  await a.rightClick("id:ref-file-0-0");
  await a.press("重命名");
  await a.clear("id:ref-rename");
  await a.type("id:ref-rename", "山海");
  await a.press("id:ref-confirm");
  await a.wait(550);
  const saved = JSON.parse(a.storage()["library.v1"]).books[0].cards[0];
  expect(saved.title).toBe("山海");
  expect(saved.content).toBe("<p><strong>原稿与后续</strong></p>");
  expect(saved.material.parentId).toBe("0");
  expect(saved.materialId < 0).toBe(true);
});
