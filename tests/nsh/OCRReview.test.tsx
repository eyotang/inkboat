import { open, test, expect } from "nsh/test";
import { decode } from "../../src/core/library";
const png = new Uint8Array(
  [
    ...atob(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    ),
  ].map((c) => c.charCodeAt(0)),
);
async function review(text = "I") {
  const a = await open("./OCRFixture.tsx", {
    platform: "linux",
    network: {},
    storage: { "ocr-output": text },
    width: 484,
    height: 650,
  });
  await a.waitFor("尚未写入");
  await a.press("竞品拆书");
  a.onPick(() => [{ name: "装饰图.png", data: png }]);
  await a.press("选择文件");
  await a.wait(540);
  return a;
}
test("装饰图误识别一个字母时先校对，取消与离开都不会建项目", async () => {
  const a = await review();
  expect(a.shows("项目已创建")).toBe(false);
  await a.waitFor("校对识别文字");
  expect(a.texts().join("").includes("装饰图")).toBe(true);
  expect(a.value("id:ocrDraft")).toBe("I");
  await a.press("取消导入");
  await a.waitFor("选择文件");
  expect(
    decode(a.storage()["library.v1"]).books.some((b) => !!b.studySource),
  ).toBe(false);
  await a.press("选择文件");
  await a.waitFor("校对识别文字");
  await a.press("返回首页");
  await a.press("竞品拆书");
  await a.waitFor("选择文件");
  expect(a.shows("项目已创建")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("可逐页纠错与还原，空白拒绝，明确确认后冷启只见最终正文", async () => {
  const a = await review("I");
  await a.waitFor("校对识别文字");
  await a.clear("id:ocrDraft");
  await a.type("id:ocrDraft", "改字");
  await a.press("还原本段");
  expect(a.value("id:ocrDraft")).toBe("I");
  await a.clear("id:ocrDraft");
  await a.press("确认导入正文");
  await a.waitFor("没有可用正文，请修正或取消导入");
  await a.type("id:ocrDraft", "第一章 海风\n船入港。\n第二章 云\n天晴。");
  await a.press("确认导入正文");
  await a.waitFor("项目已创建");
  await a.press("查看章节预览");
  await a.waitFor("船入港。");
  await a.wait(530);
  const disk = a.storage();
  expect(disk["library.v1"]).toBe(disk["library.v1.backup"]);
  const b = await open("../../App.tsx", {
    platform: "linux",
    network: {},
    storage: disk,
  });
  await b.waitFor("已保存");
  const books = decode(b.storage()["library.v1"]).books.filter(
    (x) => x.studySource,
  );
  expect(books.length).toBe(1);
  expect(books[0].chapters.map((c) => c.body)).toEqual(["船入港。", "天晴。"]);
  expect(books[0].studyScan?.ocr).toBe(1);
  expect(a.requests().length + b.requests().length).toBe(0);
});
test("长页校对分段不截断代理对，跨段编辑保留", async () => {
  const original = "岛".repeat(1599) + "𠀀" + "潮".repeat(130);
  const a = await review(original);
  await a.waitFor("校对识别文字");
  const first = a.value("id:ocrDraft");
  await a.type("id:ocrDraft", "风");
  await a.press("下一段");
  const last = a.value("id:ocrDraft");
  if (first === null || last === null) throw Error("缺少校对段落输入框");
  expect(first + last).toBe(original);
  expect(last.startsWith("𠀀")).toBe(true);
  await a.press("上一段");
  expect(a.value("id:ocrDraft")).toBe(first + "风");
  await a.press("确认导入正文");
  await a.waitFor("项目已创建");
  const book = decode(a.storage()["library.v1"]).books.find(
    (x) => x.studySource,
  )!;
  expect(book.chapters.map((c) => c.body).join("")).toBe(first + "风" + last);
});
