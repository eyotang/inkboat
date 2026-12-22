import test from "node:test";
import assert from "node:assert/strict";
import { measureDirectory } from "../src/persistence/space.ts";
import {
  category,
  cleanable,
  rankLabel,
  showBytes,
} from "../src/core/space.ts";

test("目录统计仅使用模拟元数据，跳过链接、无法读取的条目和非法路径", async () => {
  const tree = {
    "/mock": [
      "inkboat-library.json",
      "rank-4-1-0.json",
      "rank-1-0-6.json",
      "inkboat-archives-归档",
      "砚舟提示词",
      "failed",
      "gone",
      "linked",
      "../private",
      "..",
    ],
    "/mock/inkboat-archives-归档": ["inkboat-auto-1.json", "rank-1-0-1.json"],
    "/mock/砚舟提示词": ["test"],
    "/mock/砚舟提示词/test": ["标题.md"],
    "/mock/failed": [],
  };
  const paths = [];
  const stat = async (path) => {
    paths.push(path);
    if (path === "/mock/gone") throw Error("ENOENT");
    return {
      size: 2,
      isSymbolicLink: () => path === "/mock/linked",
      isDirectory: () => !!tree[path],
      isFile: () => !tree[path],
    };
  };
  const list = async (path) => {
    if (path === "/mock/failed") throw Error("EACCES");
    return tree[path];
  };
  const r = await measureDirectory("/mock", list, stat);
  assert.equal(r.files, 6);
  assert.equal(r.skipped, 5);
  assert.equal(r.bytes, 12);
  assert.equal(r.groups.find((g) => g.name === "榜单缓存").bytes, 2);
  assert.equal(r.groups.find((g) => g.name === "备份与归档").count, 2);
  assert.equal(r.groups.find((g) => g.name === "提示词").count, 1);
  assert.ok(paths.every((path) => !path.includes("..")));
  await assert.rejects(measureDirectory("/mock/linked", list, stat));
  await assert.rejects(measureDirectory(null, list, stat));
});
test("目录类别与榜单删除名单相互独立", () => {
  const rows = [
    "inkboat-recovery.json",
    "legacy-9-abc.sqlite",
    "before-restore-9.json",
    "inkboat-part-abb.json",
    "cover-history.json",
    "study-1-2.md",
    "qimao-1-1-2.csv",
    "rank-1-0-1.json",
    "rank-2-1-5.json",
    "rank-4-0-0.json",
    "rank-1-0-6.json",
    "rank-2-1-3.json.tmp",
    "dir/rank-2-1-3.json",
  ];
  assert.deepEqual(rows.slice(0, 7).map(category), [
    "作品与恢复副本",
    "导入源文件",
    "备份与归档",
    "备份与归档",
    "封面与字体",
    "导出文件",
    "导出文件",
  ]);
  const allowed = cleanable(
    rows.map((name, i) => ({ name, size: i, time: 1 })),
  );
  assert.deepEqual(
    allowed.map((a) => a.name),
    rows.slice(7, 10).reverse(),
  );
  assert.equal(rankLabel("rank-4-0-0.json"), "男频 · 收藏榜 · 跨日历史");
  assert.deepEqual([10, 1024, 1024 ** 2, 1024 ** 3].map(showBytes), [
    "10 B",
    "1.00 KB",
    "1.00 MB",
    "1.00 GB",
  ]);
});

test("单书和数据库导出目录计入导出文件，数据库导入副本独立统计", () => {
  assert.equal(category("单书导出-202612-xyz/山河.txt"), "导出文件");
  assert.equal(category("inkboat-202612-xyz/ew-writing.db"), "导出文件");
  assert.equal(
    category("inkboat-202612-xyz/assets/images/cover.png"),
    "导出文件",
  );
  assert.equal(category("legacy-" + "b".repeat(64) + ".sqlite"), "导入源文件");
});
