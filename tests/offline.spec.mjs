import test from "node:test";
import assert from "node:assert/strict";
import { bundledVersion, compareRelease } from "../src/core/release.ts";
import { parseCommand } from "../src/core/weixin.ts";
test("版本清单异常拒绝，构建标识不参与排序", () => {
  for (const v of [
    null,
    [],
    ["2.0.0"],
    "1.0",
    "1.01.0",
    "v2.0.1-01",
    "3.0.1+",
    "2.0.0\n",
    "4.0.0-beta..1",
  ])
    assert.match(compareRelease(JSON.stringify({ version: v })), /^清单无效/);
  for (const text of [
    "{",
    JSON.stringify({ version: "2.0.0", body: 3 }),
    " ".repeat(65536) + "{}",
  ])
    assert.match(compareRelease(text), /^清单无效/);
  assert.match(compareRelease(JSON.stringify({version: "v"+bundledVersion+"+local"})), /^与本机版本相同/);
  assert.match(compareRelease('{"version":"0.99.99"}'), /^清单版本较旧/);
  const [major, minor, patch] = bundledVersion.split(".").map(Number);
  const next = `${major}.${minor}.${patch + 1}-beta.1`;
  assert.equal(
    compareRelease(JSON.stringify({ version: next, body: "说明" })),
    `清单版本较新\n${next}\n说明`,
  );
  assert.match(
    compareRelease(JSON.stringify({ version: bundledVersion + "-beta.1" })),
    /^清单版本较旧/,
  );
});
test("微信命令别名，纯文本不透传", () => {
  for (const [text, kind] of [
    ["/切换作品 2", "book"],
    ["／作品", "books"],
    ["/书单", "books"],
    ["/reset", "clear"],
    ["/status", "status"],
    ["/停止", "stop"],
    ["保存", "confirm"],
    ["不用", "cancel"],
    ["／？", "help"],
    ["/不存在", "help"],
  ])
    assert.equal(parseCommand(text).kind, kind);
  assert.deepEqual(parseCommand("普通文本"), { kind: "message", arg: "" });
});
