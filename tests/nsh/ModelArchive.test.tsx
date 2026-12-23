import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import { exportArchive, pack, unpack } from "../../src/exchange/archive";
const text = "model.local.profiles.v1",
  image = "model.image.profiles.v1",
  choice = "model.local.remembered",
  writer = "model.local.scene.agent_writer";
const local = JSON.stringify([
  {
    code: "local:1",
    name: "本机",
    enabled: true,
    wait: 300,
    parameters: { context: 32768, output: 4096 },
    ewId: -1,
  },
]);
async function stage(fault = false, unsupported = false, late = false) {
  const raw = JSON.stringify(initial());
  const p = unpack(exportArchive(initial()));
  delete p.files["local-storage.json"];
  const row = {
    scene: "text",
    name: "写作",
    modelCode: "ink",
    id: -1,
    baseUrl: "http://127.0.0.1:11434/v1",
    apiKey: "source-only",
  };
  p.settings["ew-local-ai-models"] = JSON.stringify({
    version: 1,
    models: unsupported
      ? [{ ...row, baseUrl: "https://example.invalid" }]
      : [
          row,
          { ...row, id: -2, modelCode: "agent" },
          { ...row, id: -3, modelCode: "cover", scene: "image" },
        ],
    preferences: {
      text_assist: "-1",
      agent_writer: "-2",
      image_generation: "-3",
    },
  });
  const a = await open("../CenterSyncHarness.tsx", {
    platform: "macos",
    width: 1512,
    height: 1250,
    network: {},
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      "fixture-safety": JSON.stringify([...pack(p)]),
      "fixture-model-fail": late ? "1" : "",
      "font.commitFail": fault ? "1" : "",
      [text]: local,
      [choice]: "local:1",
    },
  });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("id:settings-sync");
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() => a.texts().some((t) => t.includes("文字模型")));
  expect(a.storage()[text]).toBe(local);
  expect(a.storage()[choice]).toBe("local:1");
  return a;
}
for (const merge of [false, true])
  test(
    merge
      ? "同号保留本机，补齐其他模型和用途"
      : "完整覆盖并恢复覆盖前的模型配置",
    async () => {
      const a = await stage();
      if (merge) await a.press("合并到现有数据");
      await a.press("开始恢复");
      if (!merge) await a.press("确认完整覆盖");
      await a.waitFor(merge ? "新增模型配置 2 个。" : "恢复模型配置 3 个。");
      await a.press("id:sync-finish");
      await a.waitUntil(() => !a.shows("id:settings-sync"));
      const s = a.storage();
      expect(s[choice]).toBe(merge ? "local:1" : "[v1] ink");
      expect(s[writer]).toBe("[v1] agent");
      expect(JSON.parse(s[image]).selected).toBe("[v1] cover");
      expect(JSON.parse(s[text]).length).toBe(2);
      expect((s[image] + s[text]).includes("source-only")).toBe(false);
      if (!merge) {
        await a.press("设置");
        await a.press("id:settings-sync");
        await a.press("恢复覆盖前快照");
        await a.press("完整覆盖");
        await a.press("确认完整覆盖");
        await a.waitFor("作品总数 1");
        await a.waitUntil(() => a.storage()[choice] === "local:1");
        expect(JSON.parse(a.storage()[text])[0].name).toBe("本机");
        expect(JSON.parse(a.storage()[image]).selected).toBe("");
        expect(a.storage()[writer] || "").toBe("");
      }
      expect(a.requests().length).toBe(0);
    },
  );
for (const fault of [false, true])
  test(
    fault ? "主库提交失败不替换模型" : "全部模型不支持时保留原配置",
    async () => {
      const a = await stage(fault, !fault);
      await a.press("开始恢复");
      await a.press("确认完整覆盖");
      await a.waitUntil(
        () =>
          a
            .texts()
            .some((t) => t.includes(fault ? "恢复未提交" : "仅保留在来源包")) &&
          (fault || a.shows("id:sync-result")),
      );
      expect(a.storage()[choice]).toBe("local:1");
      expect(a.storage()[text]).toBe(local);
    },
  );

test("写入最后一项后报错，回滚模型和各用途并提示已恢复的作品", async () => {
  const a = await stage(false, false, true);
  await a.press("开始恢复");
  await a.press("确认完整覆盖");
  await a.waitFor("模型设置未恢复，请在模型管理中核对原有选择。");
  expect(a.storage()[text]).toBe(local);
  expect(a.storage()[choice]).toBe("local:1");
  expect(a.storage()[writer] || "").toBe("");
  expect(a.storage()[image] || "").toBe("");
});
