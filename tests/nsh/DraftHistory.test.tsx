import { open, expect, test } from "nsh/test";
import { initial } from "../../src/core/library";

const opts = {
  width: 1216,
  height: 780,
  platform: "macos" as const,
  clock: {},
};
test("工具栏撤销按连续输入分组，仅影响当前章节，新输入清空重做", async () => {
  const app = await open("../../App.tsx", opts);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  expect(app.enabled("id:draft-undo")).toBe(false);
  expect(app.enabled("id:draft-redo")).toBe(false);
  await app.type("id:draft", "山海");
  await app.wait(710);
  await app.type("id:draft", "之间");
  await app.press("撤销");
  expect(app.value("id:draft")).toBe("山海");
  expect(app.enabled("id:draft-redo")).toBe(true);
  await app.press("新建章节");
  expect(app.enabled("id:draft-undo")).toBe(false);
  expect(app.enabled("id:draft-redo")).toBe(false);
  await app.type("id:draft", "故人");
  await app.press("id:chapter-0");
  await app.press("重做");
  expect(app.value("id:draft")).toBe("山海之间");
  await app.press("撤销");
  await app.type("id:draft", "有信");
  expect(app.enabled("id:draft-redo")).toBe(false);
  await app.waitFor("已保存");
  const saved = JSON.parse(app.storage()["library.v1"]);
  expect(saved.books[0].chapters.map((c: { body: string }) => c.body)).toEqual([
    "山海有信",
    "故人",
  ]);
  const b = await open("../../App.tsx", { ...opts, storage: app.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  expect(b.value("id:draft")).toBe("山海有信");
  expect(b.enabled("id:draft-undo")).toBe(false);
});

test("本章替换与前一次输入可逐步撤销和重做，保留原文格式", async () => {
  const data = initial();
  const c = data.books[0].chapters[0];
  c.body = "旧文";
  const doc = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: c.body, marks: [{ type: "bold" }] }],
      },
    ],
  };
  c.formatted = { body: c.body, doc };
  c.rich = doc;
  const app = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(data) },
  });
  const read = () =>
    JSON.parse(app.storage()["library.v1"]).books[0].chapters[0];
  await app.waitFor("已保存");
  await app.press("继续写作");
  await app.type("id:draft", "续篇");
  await app.waitFor("已保存");
  const after = read();
  await app.press("撤销");
  await app.waitFor("已保存");
  expect(read().body).toBe("旧文");
  expect(read().formatted).toEqual(c.formatted);
  expect(read().rich).toEqual(doc);
  await app.press("重做");
  await app.waitFor("已保存");
  expect(read().formatted).toEqual(after.formatted);
  expect(read().rich).toEqual(after.rich);
  await app.press("替换");
  await app.type("id:find", "旧文");
  await app.type("id:replacement", "新稿");
  await app.press("本章替换");
  expect(app.value("id:draft")).toBe("新稿续篇");
  expect(app.enabled("id:draft-undo")).toBe(true);
  expect(app.enabled("id:draft-redo")).toBe(false);
  await app.press("id:draft-undo");
  await app.waitFor("已保存");
  expect(read().body).toBe("旧文续篇");
  expect(read().formatted).toEqual(after.formatted);
  await app.press("id:draft-undo");
  expect(app.value("id:draft")).toBe("旧文");
  await app.press("id:draft-redo");
  await app.press("id:draft-redo");
  expect(app.value("id:draft")).toBe("新稿续篇");
});

test("目录侧边收放，偏好与字体弹窗不遮断编辑，窄窗按钮可用", async () => {
  const app = await open("../../App.tsx", opts);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  expect(app.layout("id:writingDirectory")?.width).toBe(280);
  await app.press("id:directoryHandle");
  expect(app.shows("id:bookSearch")).toBe(false);
  await app.press("id:directoryHandle");
  expect(app.shows("id:bookSearch")).toBe(true);
  await app.press("偏好");
  expect(app.layout("id:writingPopover")?.width).toBe(320);
  expect(app.layout("id:writingPopover")?.clipped).toBe(false);
  await app.press("青轴机械键");
  expect(app.accessibility("role:button[青轴机械键]")?.selected).toBe(true);
  await app.press("完成");
  await app.press("字体");
  await app.press("选择字体");
  await app.press("霞鹜文楷");
  await app.press("完成");
  await app.type("id:draft", "江南");
  for (const width of [1100, 850, 756, 540, 500, 390]) {
    await app.setViewport(width, width >= 850 ? 640 : 475);
    expect(app.layout("id:draft-undo")?.clipped).toBe(false);
    expect(app.layout("role:button[工具]")?.clipped).toBe(false);
  }
  await app.press("撤销");
  expect(app.value("id:draft")).toBe("");
  await app.press("重做");
  expect(app.value("id:draft")).toBe("江南");
  expect(app.requests().length).toBe(0);
});
