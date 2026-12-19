import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  saveIncrement,
  loadIncrement,
} from "../src/persistence/incremental.ts";
import { initial, chapter } from "../src/core/library.ts";
const fixture = () => {
  const files = new Map();
  const disk = {
    fingerprint: (v) => createHash("sha256").update(v).digest("hex"),
    readText: async (k) => {
      if (!files.has(k)) throw Error("missing");
      return files.get(k);
    },
    atomic: async (k, v) => files.set(k, v),
  };
  return { disk, files };
};
test("210 万字增量只写变化章节，格式和历史逐字一致，中断保留旧清单", async () => {
  const { disk, files } = fixture(),
    data = initial();
  data.books[0].chapters = Array.from({ length: 210 }, (_, i) => ({
    ...chapter(i + 1),
    body: "舟".repeat(10000),
  }));
  const raw = JSON.stringify(data);
  assert.equal((await saveIncrement(disk, "dir", 0, raw)).writes, 210);
  assert.equal((await saveIncrement(disk, "dir", 1, raw)).writes, 0);
  const c = data.books[0].chapters[17];
  c.history.push("原历史");
  c.formatted = {
    body: c.body,
    doc: {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: c.body, marks: [{ type: "bold" }] }],
        },
      ],
    },
  };
  const changed = JSON.stringify(data);
  assert.equal((await saveIncrement(disk, "dir", 1, changed)).writes, 1);
  assert.ok((await loadIncrement(disk, "dir", 1)) === changed);
  assert.ok((await loadIncrement(disk, "dir", 0)) === raw);
  c.body += "中断";
  await assert.rejects(() =>
    saveIncrement(
      {
        ...disk,
        atomic: async (k, v) => {
          if (k.includes("inc-")) throw Error();
          files.set(k, v);
        },
      },
      "dir",
      0,
      JSON.stringify(data),
    ),
  );
  assert.ok((await loadIncrement(disk, "dir", 0)) === raw);
  files.set("dir/inkboat-inc-0.json", "{}");
  await assert.rejects(() => loadIncrement(disk, "dir", 0));
});
test("破损和缺块均拒绝，路径及编号校验", async () => {
  const { disk, files } = fixture(),
    raw = JSON.stringify(initial());
  await saveIncrement(disk, "dir", 1, raw);
  const block = [...files.keys()].find((k) => k.includes("part-"));
  files.set(block, "broken");
  await assert.rejects(() => loadIncrement(disk, "dir", 1));
  await assert.rejects(() => saveIncrement(disk, "dir", 2, raw));
  assert.equal(files.get(block), "broken");
  files.delete(block);
  await assert.rejects(() => loadIncrement(disk, "dir", 1));
  await assert.rejects(() => loadIncrement(disk, "dir", -1));
});
