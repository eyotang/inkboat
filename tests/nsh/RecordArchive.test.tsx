import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import { exportArchive, pack, unpack } from "../../src/exchange/archive";
const key = "ai.invocations.v1",
  options = { platform: "macos" as const, width: 1512, height: 1250 };
const local = JSON.stringify([
  {
    book: "旧港",
    bookId: 1,
    task: "设定",
    model: "本机模型",
    start: 1770000000000,
    duration: 600,
    inputTokens: 45,
    outputTokens: 22,
    image: false,
    status: "成功",
    ledger: { id: -31, scene: "setting", modelCode: "-5" },
  },
]);
function fixture(legacy = false) {
  const p = unpack(exportArchive(initial()));
  const base = {
    recordType: "text",
    scene: "write",
    sceneLabel: "改写",
    modelCode: "-12",
    modelName: "来稿模型",
    input: "潮声渐起",
    output: "夜航归来",
    inputTokens: 9,
    outputTokens: 4,
    status: 1,
    duration: 1234,
    createTime: "2026-02-10T21:00:00.000Z",
  };
  p.files["idb/ai-records.json"] = new TextEncoder().encode(
    JSON.stringify({
      db: "ew-local-ai-records",
      store: "records",
      keyPath: "id",
      records: legacy
        ? [{ key: 5, value: { descriptor: "unsupported" } }]
        : [
            { key: -31, value: { ...base, id: -31 } },
            {
              key: -32,
              value: {
                ...base,
                id: -32,
                recordType: "image",
                scene: "image",
                sceneLabel: "画师",
                input: "Authorization: Bearer private-fixture",
                output: "",
                errorMsg: "private-fixture",
                inputTokens: 0,
                outputTokens: 0,
                usageSource: "unavailable",
                status: 0,
              },
            },
          ],
    }),
  );
  return pack(p);
}
async function stage(fault = "") {
  const raw = JSON.stringify(initial());
  const a = await open("../CenterSyncHarness.tsx", {
    ...options,
    network: {},
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      [key]: local,
      "fixture-safety": JSON.stringify([...fixture(fault === "legacy")]),
      "fixture-record-fail": fault === "ledger" ? "1" : "",
      "font.commitFail": fault === "library" ? "1" : "",
    },
  });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("id:settings-sync");
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() =>
    a
      .texts()
      .some((t) =>
        t.includes(
          fault === "legacy" ? "AI 调用记录 0 条" : "AI 调用记录 2 条",
        ),
      ),
  );
  expect(a.storage()[key]).toBe(local);
  return a;
}
for (const merge of [false, true])
  test(
    merge
      ? "合并同号保留本机，补齐生图记录"
      : "覆盖并冷启动按输出查询，回退恢复原调用记录",
    async () => {
      const a = await stage();
      if (merge) await a.press("合并到现有数据");
      await a.press("开始恢复");
      if (!merge) await a.press("确认完整覆盖");
      await a.waitFor(
        merge ? "新增 AI 调用记录 1 条。" : "恢复 AI 调用记录 2 条。",
      );
      if (merge) await a.waitFor("保留本机同编号 AI 调用记录 1 条。");
      await a.press("id:sync-finish");
      await a.waitUntil(() => !a.shows("id:settings-sync"));
      const saved = a.storage()[key];
      expect(saved.includes("private-fixture")).toBe(false);
      expect(JSON.parse(saved).length).toBe(2);
      expect(saved.includes("夜航归来")).toBe(!merge);
      expect(saved.includes("本机模型")).toBe(merge);
      const b = await open("../../App.tsx", {
        ...options,
        storage: { [key]: saved },
      });
      await b.waitFor("尚未写入");
      await b.press("设置");
      await b.press("AI 调用记录");
      await b.waitFor("另有 1 次调用未获取到用量");
      await b.type("id:recordQuery", merge ? "本机模型" : "夜航归来");
      await b.waitFor(merge ? "输入 45 / 输出 22" : "输入 9 / 输出 4");
      await b.press("id:recordRow-0");
      if (!merge) {
        await b.waitFor("潮声渐起");
        await b.press("id:record-copy-输出");
        expect(b.clipboard()).toBe("夜航归来");
        await a.press("设置");
        await a.press("id:settings-sync");
        await a.press("恢复覆盖前快照");
        await a.press("完整覆盖");
        await a.press("确认完整覆盖");
        await a.waitFor("作品总数 1");
        await a.waitUntil(() => JSON.parse(a.storage()[key]).length === 1);
        expect(JSON.parse(a.storage()[key])[0].model).toBe("本机模型");
      }
      expect(b.requests().length).toBe(0);
    },
  );
for (const fault of ["ledger", "library"])
  test("恢复写入失败时保留原账本 " + fault, async () => {
    const a = await stage(fault);
    await a.press("开始恢复");
    await a.press("确认完整覆盖");
    await a.waitUntil(() =>
      a
        .texts()
        .some((t) =>
          t.includes(fault === "ledger" ? "AI 调用记录未恢复" : "恢复未提交"),
        ),
    );
    expect(a.storage()[key]).toBe(local);
  });
test("启用保留后，后续脱敏文本重开可查询，关闭后仅保存概要", async () => {
  let app = await open("../../App.tsx", {
    ...options,
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { response: "第一段摘录\napi_key=fixture-key", done: true },
      },
    },
  });
  await app.waitFor("尚未写入");
  for (const enabled of [true, false]) {
    await app.press("设置");
    await app.press("AI 调用记录");
    await app.press("id:recordRetain");
    await app.waitUntil(
      () => app.storage()["ai.invocations.retain"] === (enabled ? "1" : "0"),
    );
    await app.press("关闭");
    await app.press("继续写作");
    await app.type("id:draft", "故事");
    await app.press("工具");
    await app.type("id:localModel", "fixture");
    await app.type("id:modelDraft", enabled ? "第一段提示" : "下一段提示");
    await app.press("自定义");
    await app.waitUntil(
      () => JSON.parse(app.storage()[key] ?? "[]").length === (enabled ? 1 : 2),
    );
    expect(app.storage()[key].includes("fixture-key")).toBe(false);
    expect(app.storage()[key].includes("下一段提示")).toBe(false);
    expect(app.storage()[key].includes("第一段摘录")).toBe(true);
    app = await open("../../App.tsx", {
      ...options,
      storage: {
        [key]: app.storage()[key],
        "ai.invocations.retain": app.storage()["ai.invocations.retain"],
      },
      network: {
        "POST http://127.0.0.1:11434/api/generate": {
          body: { response: "后续摘录", done: true },
        },
      },
    });
    await app.waitFor("尚未写入");
  }
  await app.press("设置");
  await app.press("AI 调用记录");
  await app.type("id:recordQuery", "第一段提示");
  await app.press("id:recordRow-0");
  await app.waitFor("第一段提示");
  expect(app.storage()[key].includes("后续摘录")).toBe(false);
});

test("旧库仅有无类型条目时，覆盖恢复作品仍保留设备调用记录", async () => {
  const a = await stage("legacy");
  await a.press("开始恢复");
  await a.press("确认完整覆盖");
  await a.waitFor("id:sync-result");
  await a.waitFor("1 条无类型记录仅保留在来源包。");
  expect(a.storage()[key]).toBe(local);
});
