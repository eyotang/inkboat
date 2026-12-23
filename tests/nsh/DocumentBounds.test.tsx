import { test, open, expect } from "nsh/test";
import { zipSync } from "../../vendor/codec.mjs";
function fixture(mode: string) {
  const bytes = (s: string) => new TextEncoder().encode(s);
  const doc = mode.startsWith("DOCX");
  const files: Record<string, Uint8Array> = {};
  if (doc)
    files["word/document.xml"] = bytes(
      "<w:document><w:body><w:p><w:r><w:t>甲</w:t></w:r></w:p>" +
        (mode === "DOCX短" ? "<w:p/>" : "<w:p></w:p>") +
        "<w:p><w:r><w:t>乙</w:t></w:r></w:p></w:body></w:document>",
    );
  else {
    files["META-INF/container.xml"] = bytes(
      '<container><rootfile full-path="OPS/book.opf"/></container>',
    );
    const path = mode === "点路径" ? "./Text/a%201.xhtml" : "Text/a%201.xhtml";
    const m =
      mode === "注释"
        ? '<!-- <itemref idref="m"/> -->'
        : mode === "空格"
          ? '<itemref idref="m" linear = "no"/>'
          : '<itemref idref="m" linear="no"/>';
    files["OPS/book.opf"] = bytes(
      '<package><manifest><item id="a" href="' +
        path +
        '"/><item id="m" href="m.xhtml"/><item id="b" href="b.xhtml"/></manifest><spine><itemref idref="a"/>' +
        m +
        '<itemref idref="b"/></spine></package>',
    );
    files["OPS/Text/a 1.xhtml"] = bytes("<body><p>甲</p></body>");
    files["OPS/m.xhtml"] = bytes("<body><p>非主线</p></body>");
    files["OPS/b.xhtml"] = bytes("<body><p>乙</p></body>");
  }
  return {
    name: doc ? "合成.docx" : "合成.epub",
    data: zipSync(files, { level: 0 }),
  };
}
for (const mode of ["空格", "注释", "点路径", "普通", "DOCX短", "DOCX长"])
  test("文档边界 " + mode, async () => {
    const expected = mode.startsWith("DOCX") ? "甲\n\n乙" : "甲\n乙";
    const opts = { width: 1100, height: 850, platform: "macos" as const };
    const a = await open("../../App.tsx", {
      ...opts,
      network: {
        "POST http://127.0.0.1:11434/api/generate": {
          body: { done:true,response: "摘录" },
        },
      },
    });
    await a.waitFor("尚未写入");
    await a.press("继续写作");
    await a.press("工具");
    await a.type("id:localModel", "fixture");
    await a.press("拆解与写作对话");
    a.onPick(() => [fixture(mode)]);
    await a.press("选择 Markdown、Word DOCX 或 EPUB 提取文字");
    await a.press("仅本轮带入文件文字");
    await a.type("id:studioQuestion", "读文");
    await a.press("预览对话输入");
    expect(a.requests().length).toBe(0);
    await a.press("确认本机生成");
    await a.waitFor("摘录");
    const prompt = JSON.parse(a.requests()[0].body!).prompt;
    const sent = JSON.parse(prompt.slice(prompt.indexOf("{"))).本轮参考.文件
      .content;
    await a.type("id:studioQuestion", "再问");
    await a.press("预览对话输入");
    await a.press("确认本机生成");
    await a.waitFor("已保存");
    expect(a.requests().length).toBe(2);
    expect(a.requests()[1].body!.includes("本轮参考")).toBe(false);
    await a.press("另建拆解作品");
    await a.waitFor("已保存");
    const cold = await open("../../App.tsx", { ...opts, storage: a.storage() });
    await cold.waitFor("已保存");
    await cold.press("继续写作");
    console.log(
      mode,
      JSON.stringify({ sent, reopened: cold.value("id:draft") }),
    );
    expect(sent).toBe(expected);
    expect(cold.value("id:draft")).toBe(expected);
  });
