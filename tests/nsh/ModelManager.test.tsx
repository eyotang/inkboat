import { open, test, expect } from "nsh/test";
import { modelProbe } from "../../src/core/modelProfiles";
import { initialImages } from "../../src/core/imageModels";
const textKey = "model.local.profiles.v1",
  imageKey = "model.image.profiles.v1",
  planKey = "model.local.scene.plan";
const profile = {
  name: "云舟写作",
  code: "yunzhou-text",
  enabled: true,
  parameters: {},
  wait: 300,
};
const picture = { name: "云舟画师", code: "[v1] yunzhou-image", enabled: true };
const storage = {
  [textKey]: JSON.stringify([profile]),
  [imageKey]: JSON.stringify({
    profiles: [...initialImages().profiles, picture],
    selected: "",
    sdConfigured: false,
  }),
};
const start = async (initial: Record<string, string> = {}) => {
  const a = await open("../../App.tsx", {
    width: 1512,
    height: 875,
    platform: "macos",
    storage: initial,
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done: true, response: "收到" },
      },
      "GET http://127.0.0.1:11434/v1/models": {
        body: { data: [{ id: "yunzhou-image" }] },
      },
    },
  });
  await a.waitFor("尚未写入");
  await a.press("模型管理");
  await a.waitFor("id:models-add");
  return a;
};
type App = Awaited<ReturnType<typeof start>>;
const slots = [
  "text_assist",
  "workflow_book",
  "image_generation",
  "weixin",
  "background",
  "agent_planner",
  "agent_writer",
  "agent_critic",
  "agent_indexer",
];
const button = (id: string) => "id:models-" + id;
async function select(a: App, slot: string, code: string) {
  await a.press(button("default-" + slot));
  await a.press(button("option-" + slot + "-" + code));
}
test("模型管理空列表与原版相同顺序，窄窗折行，图像入口预选图像", async () => {
  const a = await start();
  for (const id of slots) expect(a.shows(button("add-" + id))).toBe(true);
  const card = a.layout(button("defaults"))!,
    library = a.layout(button("library"))!;
  expect(Math.abs(card.width - 1360) < 3).toBe(true);
  expect(Math.abs(library.y - card.y - card.height - 20) < 1).toBe(true);
  const first = a.layout(button("field-text_assist"))!;
  expect(a.layout(button("field-image_generation"))!.y).toBe(first.y);
  expect(a.layout(button("field-agent_writer"))!.x).toBe(first.x);
  await a.setViewport(500, 475);
  expect(
    a.layout(button("field-image_generation"))!.y >
      a.layout(button("field-workflow_book"))!.y,
  ).toBe(true);
  await a.press(button("add-image_generation"));
  await a.waitFor("id:model-editor");
  await a.press("id:model-close");
  await a.press(button("refresh"));
  await a.waitFor("模型列表已刷新");
  expect(a.layout("id:modelNotice")!.y).toBe(16);
  expect(a.requests().length).toBe(0);
  expect(!!a.storage()[textKey]).toBe(false);
});
test("进阶说明换行时，同一行的标题和模型选择框分别对齐", async () => {
  const a = await start(storage);
  await a.setViewport(1090, 880);
  for (const row of [slots.slice(3, 6), slots.slice(6)]) {
    const top = a.layout(button("default-" + row[0]))!.y;
    const title = a.layout(button("label-" + row[0]))!.y;
    for (const id of row) {
      expect(a.layout(button("default-" + id))!.y).toBe(top);
      expect(a.layout(button("label-" + id))!.y).toBe(title);
    }
  }
});
test("九个用途可独立指定，重开和改名保留，停用清掉文本引用且不改变图像模型", async () => {
  const a = await start(storage);
  await a.press(button("default-workflow_book"));
  await a.waitFor("未设置");
  expect(a.shows(button("option-workflow_book-" + picture.code))).toBe(false);
  await a.press(button("option-workflow_book-" + profile.code));
  await a.waitUntil(() => a.storage()[planKey] === profile.code);
  for (const slot of slots)
    if (slot !== "workflow_book")
      await select(
        a,
        slot,
        slot === "image_generation" ? picture.code : profile.code,
      );
  const saved = a.storage();
  expect(JSON.parse(saved[imageKey]).selected).toBe(picture.code);
  expect(saved["model.local.remembered"]).toBe(profile.code);
  expect(saved["model.local.scene.agent_writer"]).toBe(profile.code);
  const b = await start(saved);
  await b.waitFor("yunzhou-text");
  await select(b, "agent_planner", "auto");
  await b.press(button("edit-text-0"));
  await b.clear("id:model-code");
  await b.type("id:model-code", "yunzhou-new");
  await b.press("id:model-save");
  await b.waitUntil(() => !b.shows("id:model-editor"));
  expect(b.storage()[planKey]).toBe("yunzhou-new");
  expect(b.storage()["model.local.scene.agent_writer"]).toBe("yunzhou-new");
  expect(b.storage()["model.local.scene.agent_planner"] || "").toBe("");
  await b.press(button("toggle-text-0"));
  await b.waitFor(button("add-workflow_book"));
  expect(b.storage()[planKey] || "").toBe("");
  expect(b.storage()["model.local.remembered"] || "").toBe("");
  expect(b.storage()[imageKey]).toBe(saved[imageKey]);
  await b.press(button("switch-text-0"));
  await b.waitFor(button("default-workflow_book"));
  expect(b.storage()[planKey] || "").toBe("");
  expect(a.requests().length + b.requests().length).toBe(0);
});
test("名称代码和启停筛选可叠加，删除可撤回，确认后仅删除目标", async () => {
  const a = await start(storage);
  await a.type("id:modelSearch", "YUNZHOU-tex");
  expect(a.shows(button("row-image-0"))).toBe(false);
  await a.press(button("toggle-text-0"));
  await a.waitFor("已禁用");
  await a.press(button("status"));
  await a.press(button("filter-enabled"));
  await a.waitFor("没有符合筛选条件的模型");
  await a.press(button("clear"));
  await a.waitFor("云舟画师");
  await a.press(button("status"));
  await a.press(button("filter-disabled"));
  await a.waitFor("云舟写作");
  await a.press(button("delete-text-0"));
  await a.waitFor("确定删除「云舟写作」吗？");
  const title = a.layout(button("delete-title"))!;
  expect(title.y).toBe(16 + 12 + 1);
  expect(title.x + title.width / 2).toBe(756);
  await a.press(button("delete-cancel"));
  expect(JSON.parse(a.storage()[textKey]).length).toBe(1);
  await a.press(button("delete-text-0"));
  await a.press(button("delete-confirm"));
  await a.waitFor("模型已删除");
  expect(a.storage()[textKey]).toBe("[]");
  expect(a.storage()[imageKey]).toBe(storage[imageKey]);
  expect(a.requests().length).toBe(0);
});
test("测试文字只发送固定短句，图像仅检查清单，刷新不调用模型", async () => {
  const a = await start(storage);
  await a.press(button("test-text-0"));
  await a.waitFor("已通过");
  expect(a.layout("id:modelNotice")!.y).toBe(16);
  await a.waitFor("模型已返回有效回复，测试成功");
  expect(JSON.parse(a.requests()[0].body as string).prompt).toBe(
    "依照用户输入的写作指令完成任务。\n" + modelProbe,
  );
  await a.press(button("test-image-0"));
  await a.waitFor("列表可用");
  await a.waitFor("模型列表可访问，已找到此模型。尚未验证生图，本次未生成图片");
  expect(a.layout("id:modelNotice")!.y).toBe(16);
  expect(a.requests()[1].method).toBe("GET");
  await a.press(button("refresh"));
  await a.waitFor("模型列表已刷新");
  expect(a.layout("id:modelNotice")!.y).toBe(16);
  expect(a.shows("已通过")).toBe(false);
  expect(a.requests().length).toBe(2);
  expect(a.storage()[textKey]).toBe(storage[textKey]);
  expect(a.storage()[imageKey]).toBe(storage[imageKey]);
});
test("宽窄窗口下两种配色均可触达筛选、九个模型用途、编辑与删除", async () => {
  const a = await start(storage);
  for (const scheme of ["light", "dark"] as const) {
    await a.setColorScheme(scheme);
    for (const w of [480, 640, 756, 920, 1090, 1216, 1450, 1512]) {
      await a.setViewport(w, w < 950 ? 520 : 875);
      for (const id of [
        "id:modelSearch",
        ...slots.map((s) => button("default-" + s)),
        button("status"),
        button("add"),
        button("delete-text-0"),
        button("edit-image-0"),
        button("more"),
      ]) {
        const box = a.layout(id)!;
        if (!box || box.x < 0 || box.x + box.width > w || box.width < 28)
          throw Error(id + " at " + w + " " + JSON.stringify(box));
      }
    }
  }
  expect(a.requests().length).toBe(0);
});
test("删除弹窗按 Esc 仅关闭弹窗，回到更多连接设置再返回保留筛选", async () => {
  const a = await start(storage);
  await a.type("id:modelSearch", "云舟写作");
  await a.press(button("delete-text-0"));
  await a.keyboard.press("escape");
  await a.waitUntil(() => !a.shows(button("delete-confirm")));
  await a.press(button("more"));
  await a.waitFor("读取本机兼容模型");
  await a.press(button("return"));
  expect(a.value("id:modelSearch")).toBe("云舟写作");
  expect(a.shows(button("row-image-0"))).toBe(false);
  expect(a.storage()[textKey]).toBe(storage[textKey]);
  expect(a.requests().length).toBe(0);
});
