import { test, expect, open } from "nsh/test";
import { initial } from "../../src/core/library";
import { digest } from "../../src/exchange/archive";
const bytes = new Uint8Array([0, 1, 0, 0, 0, 1, 0, 16, 0, 0, 0, 0]);
const hash = digest(bytes),
  key = "editor.local.font",
  list = key + "s",
  pending = list + ".pending";
const raw = JSON.stringify(initial());
const seed = {
  "library.v1": raw,
  "library.v1.backup": raw,
  "fixture-font": "1",
  [key]: "@song",
};
async function load(storage: Record<string, string>) {
  const a = await open("../CenterSyncHarness.tsx", {
    platform: "macos",
    width: 1512,
    height: 1250,
    storage,
  });
  await a.waitFor("已保存");
  return a;
}
async function preview(storage: Record<string, string>) {
  const a = await load(storage);
  await a.press("设置");
  await a.press("id:settings-sync");
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() => a.texts().some((t) => t.includes("版本历史")), {
    timeout: 30000,
  });
  await a.waitFor("字体 · 纸上春风（正文）");
  return a;
}
test("预览取消不注册不落盘，合并后正文选择和字体列表可重开", async () => {
  const a = await preview(seed);
  await a.press("id:sync-dismiss");
  expect(a.storage()["probe.registered"]).toBe(undefined);
  expect(a.storage()[list]).toBe(undefined);
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() => a.texts().some((t) => t.includes("版本历史")), {
    timeout: 30000,
  });
  await a.press("合并到现有数据");
  await a.press("开始恢复");
  await a.waitFor("id:sync-result");
  expect(a.texts().some((t) => t.includes("新增字体 1 个"))).toBe(true);
  await a.press("id:sync-finish");
  await a.waitFor("已选字体 纸上春风");
  expect(a.storage()[key]).toBe(hash);
  expect(a.storage()[pending]).toBe(undefined);
  expect(JSON.parse(a.storage()[list])[0].createdAt).toBe(21);
  const b = await load(a.storage());
  await b.waitFor("已选字体 纸上春风");
});
test("同字体合并不覆盖本地名称，重装可修复丢失的字库", async () => {
  const a = await preview({
    ...seed,
    [list]: JSON.stringify([{ id: hash, label: "本机名称", createdAt: 11 }]),
  });
  await a.press("合并到现有数据");
  await a.press("开始恢复");
  await a.waitFor("id:sync-result");
  expect(a.texts().some((t) => t.includes("新增字体 0 个"))).toBe(true);
  await a.press("id:sync-finish");
  await a.waitFor("已选字体 本机名称");
  expect(JSON.parse(a.storage()[list]).length).toBe(1);
  expect(a.storage()["/合成测试/font-" + hash + ".bin"]).toBe(
    JSON.stringify([...bytes]),
  );
});
for (const fail of ["font.fail", "font.commitFail"])
  test("注册或提交失败时保留原选择和书库 " + fail, async () => {
    const a = await preview({ ...seed, [fail]: "1" });
    await a.press("合并到现有数据");
    await a.press("开始恢复");
    await a.waitUntil(() =>
      a
        .texts()
        .some((t) => t.includes("字体恢复失败") || t.includes("恢复未提交")),
    );
    expect(a.storage()[key]).toBe("@song");
    expect(a.storage()[list]).toBe(undefined);
    expect(a.storage()[pending]).toBe(undefined);
    expect(a.shows("作品总数 1")).toBe(true);
  });
for (const committed of [true, false])
  test("中断后按主库摘要决定是否应用待写字体 " + committed, async () => {
    const value = {
      rows: [{ id: hash, label: "恢复结果", createdAt: 33 }],
      selected: hash,
    };
    const a = await load({
      ...seed,
      "library.v1": "@file",
      "/合成测试/inkboat-library.json": raw,
      ["/合成测试/font-" + hash + ".bin"]: JSON.stringify([...bytes]),
      [pending]: JSON.stringify({
        value,
        hash: digest(new TextEncoder().encode(committed ? raw : "old")),
      }),
    });
    await a.waitFor(committed ? "已选字体 恢复结果" : "已选字体 宋体");
    expect(a.storage()[pending]).toBe(undefined);
    expect(a.storage()[key]).toBe(committed ? hash : "@song");
  });
