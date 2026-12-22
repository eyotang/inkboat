import test from "node:test";
import assert from "node:assert/strict";
import { initial, decode } from "../src/core/library.ts";
import { appendLibrary } from "../src/core/identity.ts";
import { manageGroup, deleteGroup, groupNames } from "../src/core/catalog.ts";
import {
  exportArchive,
  importArchive,
  unpack,
  pack,
} from "../src/exchange/archive.ts";
function fixture() {
  const data = initial();
  data.groupNames = ["筹备", "连载", "完结"];
  data.books[0].groupOverride = "连载";
  const pkg = unpack(exportArchive(data));
  pkg.lib.groups[1].custom = "keep";
  pkg.lib.groups.reverse();
  return pack(pkg);
}
test("空组按 sortNo 显示，原包改名保留编号与扩展字段，删除留时间戳，重建分配新编号", () => {
  const source = fixture();
  const data = importArchive(source, "a").data;
  assert.deepEqual(groupNames(data), ["筹备", "连载", "完结"]);
  manageGroup(data, "筹备", "计划");
  manageGroup(data, "连载", "在写");
  deleteGroup(data, "完结");
  manageGroup(data, "", "完结");
  const saved = exportArchive(decode(JSON.stringify(data)), source);
  const { lib } = unpack(saved);
  assert.equal(lib.groups.length, 4);
  assert.ok(lib.groups[0].deletedAt);
  assert.equal(lib.groups[1].custom, "keep");
  assert.equal(lib.groups[1].title, "在写");
  assert.equal(String(lib.groups[1].id), String(lib.books[0].groupId));
  assert.notEqual(lib.groups[0].id, lib.groups[3].id);
  const next = importArchive(saved, "b").data;
  assert.deepEqual(groupNames(next), ["计划", "在写", "完结"]);
  assert.equal(next.books[0].originalGroup, "在写");
  deleteGroup(next, "在写");
  const removed = unpack(exportArchive(next, saved)).lib;
  assert.equal(removed.books[0].groupId, null);
  assert.ok(removed.groups[1].deletedAt);
});
test("砚舟已删分组不出现在书架，原书引用按未分组显示，不改变未编辑的原包", () => {
  const pkg = unpack(fixture());
  pkg.lib.groups[1].deletedAt = "2026-10-01T00:00:00Z";
  const source = pack(pkg);
  const data = importArchive(source, "c").data;
  assert.equal(data.books[0].originalGroup, "");
  assert.deepEqual(data.groupNames, ["筹备", "完结"]);
  assert.deepEqual(
    unpack(exportArchive(data, source)).lib.groups,
    pkg.lib.groups,
  );
});
test("同一个 ZIP 重复追加保留独立批次，导出空组不带其他批次或本地目录", () => {
  const data = initial(),
    source = fixture();
  manageGroup(data, "", "本地");
  appendLibrary(data, importArchive(source, "same").data);
  manageGroup(data, "", "甲");
  appendLibrary(data, importArchive(source, "same").data);
  manageGroup(data, "", "乙");
  manageGroup(data, "连载", "系列");
  const copy = decode(JSON.stringify(data));
  assert.notEqual(copy.books[1].archive.batch, copy.books[2].archive.batch);
  const names = (index) =>
    importArchive(
      exportArchive({ ...copy, index }, index ? source : undefined),
      "round",
    ).data.groupNames;
  assert.deepEqual(names(0), ["本地"]);
  assert.deepEqual(names(1), ["筹备", "系列", "完结", "甲"]);
  assert.deepEqual(names(2), ["筹备", "系列", "完结", "乙"]);
});
test("拒绝重复来源、越界编号和移出目录的来源", () => {
  const data = importArchive(fixture(), "a").data;
  const link = data.groupLinks[0];
  for (const extra of [
    link,
    { ...link, id: "9007199254740992" },
    { ...link, title: "其他", id: "80" },
  ]) {
    assert.throws(
      () => decode(JSON.stringify({ ...data, groupLinks: [link, extra] })),
      /分组来源/,
    );
  }
});

test("本地和原包都有同名空组，先后追加均不丢失任一批次的目录", () => {
  for (const localFirst of [true, false]) {
    const source = fixture(),
      local = initial(),
      remote = importArchive(source, "x").data;
    manageGroup(local, "", "筹备");
    const data = localFirst ? local : remote;
    appendLibrary(data, localFirst ? remote : local);
    manageGroup(data, "筹备", "草案");
    const copy = decode(JSON.stringify(data));
    const localIndex = localFirst ? 0 : 1;
    const names = (index) =>
      importArchive(
        exportArchive(
          { ...copy, index },
          index === localIndex ? undefined : source,
        ),
        "round",
      ).data.groupNames;
    assert.deepEqual(names(localIndex), ["草案"]);
    assert.deepEqual(names(1 - localIndex), ["草案", "连载", "完结"]);
  }
});
