import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decode,
  initial,
  chapter,
  write,
  restore,
} from "../src/core/library.ts";
import { plainSpan, richSpan } from "../src/core/textBlocks.ts";
import {
  cleanDocument,
  retainedFormat,
  needsRichView,
} from "../src/core/richFormat.ts";

const run = (text, mark) => ({
  type: "text",
  text,
  ...(mark ? { marks: [{ type: mark }] } : {}),
});
const para = (...content) => ({ type: "paragraph", content });
const doc = (...content) => ({ type: "doc", content });
const soft = { type: "hardBreak" };

test("一键排版仅清理段首、空段及标点空格，保留标记、词间空格与段内不换行空格", () => {
  const input = doc(
    para(run("　\u00a0", "italic"), run("  春 风 ，海 岸。", "bold")),
    para(run("　 \u00a0\t")),
    para(run("  Sea\t  of\u00a0Stars"), run("  《 晚 风 》", "underline")),
  );
  const original = structuredClone(input);
  assert.deepEqual(
    cleanDocument(input),
    doc(
      para(run("春风，海岸。", "bold")),
      para(run("Sea of\u00a0Stars"), run(" 《晚风》", "underline")),
    ),
  );
  assert.deepEqual(input, original);
  assert.deepEqual(
    cleanDocument(doc(para(run("  \u3000")), para())),
    doc({ type: "paragraph" }),
  );
});

test("一键排版处理软换行及混合行尾，引用、标题、编号起点和嵌入对象不被抹除", () => {
  const image = { type: "image", attrs: { src: "本地" } };
  const quote = (...content) => ({ type: "blockquote", content });
  const heading = (text) => ({
    type: "heading",
    attrs: { level: 2 },
    content: [run(text)],
  });
  const list = (...content) => ({
    type: "orderedList",
    attrs: { start: 3 },
    content: [{ type: "listItem", content }],
  });
  const input = doc(
    quote(para(run(" \t A\r\n\n B\rC", "italic"), soft, run("  D"))),
    heading(" 相 逢"),
    list(para(run("　")), para(run("  风"), soft, run("  潮"))),
    para(image, run("  尾声")),
  );
  assert.deepEqual(
    cleanDocument(input),
    doc(
      quote(
        para(run("A", "italic")),
        para(run("B", "italic")),
        para(run("C", "italic")),
        para(run("D")),
      ),
      heading(" 相逢"),
      list(para(run("风")), para(run("潮"))),
      para(image, run(" 尾声")),
    ),
  );
});

test("原生格式兼容检查允许附加缺省属性，拒绝丢失自定义标记、属性及文本", () => {
  const input = doc(para(run("海", "bold")));
  const native = structuredClone(input);
  native.content[0].attrs = { textAlign: null };
  assert.equal(retainedFormat(input, native), true);
  assert.equal(retainedFormat(native, input), false);
  assert.equal(retainedFormat(input, doc(para(run("海")))), false);
  assert.equal(retainedFormat(input, doc(para(run("风", "bold")))), false);
  assert.equal(needsRichView(input, "海"), true);
  assert.equal(needsRichView(input, "风"), false);
  assert.equal(needsRichView(doc(para(run("文"))), "文"), true);
  assert.equal(
    needsRichView(
      doc({ type: "blockquote", content: [para(run("海"))] }),
      "海",
    ),
    true,
  );
  assert.equal(
    needsRichView(doc(para(run("春"), soft, run("秋"))), "春\n秋"),
    true,
  );
});

test("正文标记与原生光标经过空行、表情和多层引用可双向换算，原选区 API 仍拒绝空范围", () => {
  const text = "海🌊\n\n秋";
  const native = doc(para(run("海🌊")), para(), {
    type: "blockquote",
    content: [para(run("秋"))],
  });
  for (const i of [0, 1, 3, 4, 5, 6]) {
    assert.equal(richSpan(native, text, i, i), null);
    const span = richSpan(native, text, i, i, true);
    assert.ok(span);
    const selection = { type: "text", anchor: span.from, head: span.to };
    assert.equal(plainSpan(native, text, selection), null);
    assert.deepEqual(plainSpan(native, text, selection, true), {
      start: i,
      end: i,
    });
  }
  assert.equal(richSpan(native, text, 7, 7, true), null);
});

test("原生输入原子保存全文、格式和统计，历史还原后标记与旧版一致", () => {
  const c = chapter(1);
  c.body = "旧文";
  c.rich = doc(para(run("旧文", "bold")));
  c.formatted = { body: c.body, doc: c.rich };
  const before = structuredClone(c.formatted);
  const native = doc(para(run("旧文", "bold"), run("归", "italic")));
  const ledger = [];
  write(
    c,
    "旧文归",
    new Date(2026, 1, 2),
    false,
    "key",
    (day, delta) => ledger.push([day, delta]),
    native,
  );
  assert.deepEqual(ledger, [["2026-02-02", 1]]);
  assert.equal(c.formatted.doc, native);
  assert.deepEqual(c.formats[0], before);
  restore(c, 0);
  assert.deepEqual(c.formatted, before);
  assert.deepEqual(c.rich, before.doc);
});

test("段间空行补全旧库设置，不覆盖用户选择并拒绝异常数据", () => {
  const data = initial();
  delete data.preferences.paragraphGap;
  assert.equal(decode(JSON.stringify(data)).preferences.paragraphGap, true);
  data.preferences.paragraphGap = false;
  assert.equal(decode(JSON.stringify(data)).preferences.paragraphGap, false);
  data.preferences.paragraphGap = "true";
  assert.throws(() => decode(JSON.stringify(data)));
});
