import { open, test, expect } from "nsh/test";
import { decode } from "../../src/core/library";
const recognized =
  "第二章 海风\n海 风 吹 过 船 帆。\nBlue  Boat  2026 年。\nI /\\ =\n岸边的灯亮了。";
const layer = "第一章 晴\n文 字 层 保 留 空 格。";
const image = new Uint8Array(
  [
    ...atob(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    ),
  ].map((c) => c.charCodeAt(0)),
);
async function review(file: string, raw = recognized) {
  const a = await open("./ProofingFixture.tsx", {
    platform: "linux",
    width: 460,
    height: 680,
    network: {},
    storage: {
      recognized: raw,
      "pdf-layer": file === "mixed.pdf" ? layer + "\f\f" : "\f",
    },
  });
  await a.waitFor("尚未写入");
  await a.press("竞品拆书");
  a.onPick(() => [
    {
      name: file,
      data: file.endsWith("pdf") ? new TextEncoder().encode("%PDF-1.4") : image,
    },
  ]);
  await a.press("选择文件");
  await a.waitFor("校对识别文字");
  console.log(file, "before", JSON.stringify(a.value("id:ocrDraft")));
  return a;
}
test("扫描 PNG 疑似装饰与汉字空格只给预览，撤销保留手改，未应用不丢字", async () => {
  const a = await review("blue-boat.png");
  expect(a.value("id:ocrDraft")).toBe(recognized);
  expect(a.texts().join("").includes("疑似装饰")).toBe(true);
  await a.press("预览合并汉字间空格");
  expect(a.value("id:ocrDraft")).toBe(recognized);
  await a.waitFor("请先应用或放弃本段调整");
  let blocked = false;
  try { await a.press("确认导入正文"); }
  catch (e) { blocked = String(e).includes("disabled"); }
  expect(blocked).toBe(true);
  expect(a.value("id:ocrDraft")).toBe(recognized);
  await a.press("放弃调整");
  await a.press("预览移除此行");
  await a.press("应用到本段");
  expect(a.value("id:ocrDraft")).toBe(recognized.replace("I /\\ =\n", ""));
  await a.press("还原本段");
  await a.type("id:ocrDraft", "手改");
  await a.press("预览合并汉字间空格");
  await a.press("应用到本段");
  expect(a.value("id:ocrDraft")).toBe(
    recognized.replace("海 风 吹 过 船 帆", "海风吹过船帆") + "手改",
  );
  await a.press("撤销调整");
  expect(a.value("id:ocrDraft")).toBe(recognized + "手改");
  await a.press("预览移除此行");
  await a.type("id:ocrDraft", "新");
  expect(a.shows("应用到本段")).toBe(false);
  await a.press("确认导入正文");
  await a.waitFor("项目已创建");
  await a.wait(480);
  const body = decode(a.storage()["library.v1"]).books.find(
    (b) => b.studySource,
  )!.chapters[0].body;
  expect(body).toBe(recognized.split("\n").slice(1).join("\n") + "手改新");
  expect(a.requests().length).toBe(0);
});
for (const name of ["scanned.pdf", "mixed.pdf"]) {
  test(
    name + " 逐页定位、只校对扫描页，原文不变且确认前不创建项目",
    async () => {
      const a = await review(name);
      expect(a.value("id:ocrDraft")).toBe(recognized);
      if (name === "mixed.pdf") {
        await a.press("预览移除此行");
        await a.press("上一段");
        expect(a.shows("应用到本段")).toBe(false);
        expect(a.value("id:ocrDraft")).toBe(layer);
        expect(a.shows("预览合并汉字间空格")).toBe(false);
        await a.press("下一段");
      }
      expect(
        a
          .texts()
          .join("")
          .includes(
            name === "mixed.pdf" ? "第 2 / 2 页 · OCR" : "第 1 / 1 页 · OCR",
          ),
      ).toBe(true);
      await a.press("预览移除此行");
      await a.press("应用到本段");
      await a.press("预览合并汉字间空格");
      await a.press("应用到本段");
      await a.press("对照识别原文");
      expect(a.texts().join("").includes("I /\\ =")).toBe(true);
      expect(
        decode(a.storage()["library.v1"]).books.some((b) => b.studySource),
      ).toBe(false);
      await a.press("确认导入正文");
      await a.waitFor("项目已创建");
      await a.wait(520);
      const storage = a.storage();
      expect(storage["library.v1"]).toBe(storage["library.v1.backup"]);
      const b = await open("../../App.tsx", {
        platform: "linux",
        network: {},
        storage,
      });
      await b.waitFor("已保存");
      const book = decode(b.storage()["library.v1"]).books.find(
        (b) => b.studySource,
      )!;
      expect(book.studyScan).toEqual({
        pages: name === "mixed.pdf" ? 2 : 1,
        ocr: 1,
        blank: 0,
      });
      const bodies = book.chapters.map((c) => c.body);
      if (name === "mixed.pdf")
        expect(bodies[0]).toBe("文 字 层 保 留 空 格。");
      expect(bodies.at(-1)).toBe(
        "海风吹过船帆。\nBlue  Boat  2026 年。\n岸边的灯亮了。",
      );
      expect(a.requests().length + b.requests().length).toBe(0);
    },
  );
}
