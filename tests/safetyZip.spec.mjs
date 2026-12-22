import test from "node:test";
import assert from "node:assert/strict";
import { safetyName, publishSafety } from "../src/persistence/safetyZip.ts";
import { reconcileMenus } from "../src/exchange/interfacePreferences.ts";
import { mergePreferenceJson } from "../src/exchange/editorPreferences.ts";
test("安全备份名称使用本地毫秒，外部目录仅传设备授权标识", async () => {
  assert.equal(
    safetyName(new Date(2026, 0, 2, 3, 4, 5, 6)),
    "砚舟安全备份-20260102-030405-006.zip",
  );
  const id = "c".repeat(32),
    file = new Uint8Array([11]);
  const disk = {
    dataDir: "/本机",
    backupFolder: { label: (key) => (key === id ? "/归档" : "") },
    saveSafetyZip: async (key, name, bytes) => {
      assert.equal(key, "@" + id);
      assert.match(name, /^砚舟安全备份-\d{8}-\d{6}-\d{3}\.zip$/);
      assert.equal(bytes, file);
    },
  };
  assert.match(
    await publishSafety(disk, "@" + id, file),
    /^\/归档\/砚舟安全备份-/,
  );
  await assert.rejects(publishSafety(disk, "@" + "d".repeat(32), file));
  await assert.rejects(publishSafety(disk, "../目录", file));
  await assert.rejects(
    publishSafety({ ...disk, saveSafetyZip: undefined }, "@" + id, file),
  );
});
test("发现同名文件或无法检查文件时不写入", async () => {
  let wrote = false;
  for (const droppedSize of [
    async () => 2,
    async () => {
      throw Error("无权限");
    },
  ]) {
    await assert.rejects(
      publishSafety(
        {
          dataDir: "/本机",
          ensureDirectory: async () => {},
          droppedSize,
          atomic: async () => {
            wrote = true;
          },
        },
        "",
        new Uint8Array([1]),
      ),
    );
  }
  assert.equal(wrote, false);
});
test("跨批保留未来菜单编号，实际可见性相异或其他偏好冲突仍中止", () => {
  const merge = (a, b) =>
    JSON.parse(
      mergePreferenceJson(
        ...reconcileMenus(JSON.stringify(a), JSON.stringify(b)),
      ),
    );
  const first = { hiddenMenus: ["books", "agentPi", "future"], uiFontSize: 18 };
  assert.deepEqual(
    merge(first, { hiddenMenus: ["agentPi", "future2", "books"] }).hiddenMenus,
    ["books", "agentPi", "future", "future2"],
  );
  assert.throws(() => merge(first, { hiddenMenus: ["books"] }));
  assert.throws(() => merge(first, { ...first, uiFontSize: 14 }));
  assert.throws(() => merge(first, { hiddenMenus: [5] }));
});
