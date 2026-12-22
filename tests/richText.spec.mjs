import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chapter,
  snapshot,
  write,
  restore,
  replace,
} from "../src/core/library.ts";
import { richSpan, plainSpan, textBlocks } from "../src/core/textBlocks.ts";

const line = (text, mark = "bold") => ({
  type: "paragraph",
  content: [{ type: "text", text, marks: [{ type: mark }] }],
});
const item = (...content) => ({ type: "listItem", content });
function sample() {
  const c = chapter(1);
  c.body = "海🌊风\n云影\n初晴\n渔歌\n归航";
  c.rich = {
    type: "doc",
    content: [
      { type: "blockquote", content: [line("海🌊风"), line("云影", "italic")] },
      {
        type: "orderedList",
        attrs: { start: 4 },
        content: [item(line("初晴")), item(line("渔歌"))],
      },
      { type: "heading", attrs: { level: 2 }, content: line("归航").content },
    ],
  };
  c.formatted = { doc: c.rich, body: c.body };
  snapshot(c);
  return c;
}

test("富文本 · 引用、表项和标题混选，反向选区往返，拒绝失效正文及容器位置", () => {
  const { rich, body } = sample();
  const start = body.indexOf("风");
  const end = body.indexOf("航");
  const s = richSpan(rich, body, start, end);
  assert.deepEqual(
    plainSpan(rich, body, { type: "text", anchor: s.to, head: s.from }),
    { start, end },
  );
  assert.deepEqual(plainSpan(rich, body, { type: "all" }), {
    start: 0,
    end: body.length,
  });
  assert.equal(
    plainSpan(rich, body + "!", { type: "text", anchor: s.to, head: s.from }),
    null,
  );
  assert.equal(
    plainSpan(rich, body, { type: "text", anchor: 0, head: s.to }),
    null,
  );
});

test("富文本 · 普通正文给引用换行与分割列表，未改段和旧快照不变", () => {
  const c = sample();
  const original = structuredClone(c.formatted);
  const heading = c.rich.content[2];
  write(c, c.body.replace("海🌊风", "海🌊\n风"));
  assert.equal(c.rich.content[0].content.length, 3);
  assert.equal(c.rich.content[0].content[1].content[0].marks[0].type, "bold");
  write(c, c.body.replace("初晴", "初\n出\n晴"));
  const list = c.rich.content[1];
  assert.equal(list.attrs.start, 4);
  assert.equal(list.content.length, 4);
  assert.equal(list.content[1].content[0].content[0].text, "出");
  assert.equal(list.content[2].content[0].content[0].marks[0].type, "bold");
  assert.equal(c.rich.content[2], heading);
  assert.deepEqual(c.formats[0], original);
  restore(c, 0);
  assert.deepEqual(c.formatted, original);
});

test("富文本 · 删除完整引用段不改变随后列表归属，跨列表替换保留首尾样式", () => {
  const c = sample();
  replace(c, "海🌊风\n云影\n", "");
  assert.equal(c.rich.content[0].type, "orderedList");
  replace(c, "晴\n渔", "阳\n长风");
  assert.equal(c.rich.content[0].content.length, 2);
  assert.equal(
    c.rich.content[0].content[1].content[0].content[0].text,
    "长风歌",
  );
  assert.equal(c.rich.content[1].attrs.level, 2);
  write(c, "初阳长风歌\n归航");
  assert.equal(c.rich.content[0].content.length, 1);
  assert.equal(c.rich.content[1].type, "heading");
});

test("富文本 · 逐个区间执行粘贴、剪切、连续空段，不改变正文及旧文档", () => {
  const c = sample();
  const original = structuredClone(c.formatted);
  for (let a = 0; a < c.body.length; a++)
    for (let z = a; z <= c.body.length; z++)
      for (const insert of ["", "新", "起\n\n止"]) {
        const next = structuredClone(c);
        const text = c.body.slice(0, a) + insert + c.body.slice(z);
        write(next, text);
        assert.ok(next.rich, JSON.stringify([a, z, insert]));
        assert.ok(
          textBlocks(next.rich, text).length,
          JSON.stringify([a, z, insert]),
        );
        assert.deepEqual(next.formats[0], original);
      }
});
test("富文本 · 新起空行后连续输入只续接字形，不越过容器或延长网址", () => {
  const c = sample();
  c.rich.content[0].content[1].content[0].marks.push({
    type: "link",
    attrs: { href: "https://example.com" },
  });
  write(c, c.body.replace("云影", "云影\n"));
  write(c, c.body.replace("云影\n", "云影\n静"));
  assert.deepEqual(c.rich.content[0].content[2].content[0].marks, [
    { type: "italic" },
  ]);
  const plain = chapter(1);
  plain.body = "已加粗";
  plain.rich = { type: "doc", content: [line(plain.body)] };
  plain.formatted = { body: plain.body, doc: plain.rich };
  write(plain, "已加粗\n");
  write(plain, "已加粗\n继续");
  assert.equal(plain.rich.content[1].content[0].marks[0].type, "bold");
});
test("富文本 · 连续软换行各占一个位置，不会合并原始节点，删除后可恢复", () => {
  const c = chapter(1);
  c.body = "春\n\n秋";
  c.rich = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          ...line("春").content,
          { type: "hardBreak" },
          { type: "hardBreak" },
          ...line("秋").content,
        ],
      },
    ],
  };
  c.formatted = { body: c.body, doc: c.rich };
  const before = structuredClone(c.formatted);
  snapshot(c);
  assert.deepEqual(richSpan(c.rich, c.body, 3, 4), { from: 4, to: 5 });
  write(c, c.body + "天");
  assert.equal(c.rich.content[0].content[2].type, "hardBreak");
  assert.deepEqual(c.formats[0], before);
  write(c, "春秋天");
  assert.equal(c.rich.content[0].content[0].text, "春秋天");
  assert.equal(c.rich.content[0].content[0].marks[0].type, "bold");
  restore(c, 0);
  assert.deepEqual(c.formatted, before);
});
