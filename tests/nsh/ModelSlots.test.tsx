import { test, open, expect } from "nsh/test";
import { initial, decode } from "../../src/core/library";
import { blankLedger } from "../../src/core/storyLedger";

const opts = { platform: "macos" as const, width: 1216, height: 850 };
const profiles = "model.local.profiles.v1";
const imageKey = "model.image.profiles.v1";
const profile = (code: string, enabled = true) => ({
  code,
  name: code,
  enabled,
  wait: 120,
  parameters: {},
});
const choices = JSON.stringify([
  profile("disabled", false),
  profile("alpha"),
  profile("beta"),
]);
async function probe(storage: Record<string, string> = {}) {
  const a = await open("../ModelSlotsHarness.tsx", { ...opts, storage });
  await a.waitFor("准备完成");
  return a;
}
type Probe = Awaited<ReturnType<typeof probe>>;
async function click(a: Probe, label: string, ok = true) {
  await a.press(label);
  await a.waitFor(label + ":" + ok);
}
test("九槽位按启用顺序跟随，工作流要求明确选择，规划与正文可单独指定", async () => {
  const a = await probe({ [profiles]: choices });
  await a.waitFor("当前=alpha，工作流=，正文=");
  for (const key of [
    "text_assist",
    "weixin",
    "background",
    "agent_planner",
    "agent_writer",
    "agent_critic",
    "agent_indexer",
  ])
    expect(a.shows(key + "=|alpha")).toBe(true);
  expect(a.shows("workflow_book=|")).toBe(true);
  await click(a, "禁用项", false);
  await click(a, "规划");
  expect(a.shows("agent_planner=planner|planner")).toBe(true);
  expect(a.shows("agent_writer=|planner")).toBe(true);
  expect(a.shows("agent_critic=|alpha")).toBe(true);
  await click(a, "手输");
  expect(a.shows("当前=manual，工作流=manual，正文=manual")).toBe(true);
  await click(a, "绑定");
  const b = await probe(a.storage());
  for (const key of [
    "text_assist",
    "workflow_book",
    "weixin",
    "background",
    "agent_planner",
    "agent_writer",
    "agent_critic",
    "agent_indexer",
  ])
    expect(b.shows(key + "=alpha|alpha")).toBe(true);
  expect(b.shows("当前=alpha，工作流=alpha，正文=alpha")).toBe(true);
  expect(a.requests().length + b.requests().length).toBe(0);
});
test("首次添加自动启用且手填优先，原对话兼容并可明确解除，重开不复原旧值", async () => {
  const a = await probe({ "model.local.scene.chat": "old" });
  expect(a.shows("agent_planner=old|old")).toBe(true);
  await click(a, "添加");
  await a.waitFor("当前=beta，工作流=，正文=");
  await click(a, "跟随");
  const b = await probe(a.storage());
  expect(b.shows("agent_planner=|beta")).toBe(true);
  expect(b.storage()["model.local.scene.chat"]).toBe("old");
  const manual = await probe();
  await click(manual, "手输");
  await click(manual, "添加");
  expect(manual.shows("当前=manual，工作流=manual，正文=manual")).toBe(true);
  expect(manual.shows("text_assist=|beta")).toBe(true);
  expect(manual.requests().length).toBe(0);
});
test("编辑和删除同步所有设备引用，第三项写后失败回滚已写值，不改变书内模型", async () => {
  const data = initial();
  data.books[0].workflowModel = "alpha";
  const a = await probe({
    "library.v1": JSON.stringify(data),
    "model.local.scene.writer": "alpha",
    "model.local.scene.chat": "alpha",
  });
  await a.waitFor("已保存");
  await click(a, "绑定");
  const saved = a.storage();
  for (const label of ["改名失败", "删除失败"]) {
    await click(a, label, false);
    await a.waitFor("保存失败，已恢复原模型选择");
    for (const key of Object.keys(saved).filter((k) => k.startsWith("model.")))
      expect(a.storage()[key]).toBe(saved[key]);
    expect(a.shows("agent_planner=alpha|alpha")).toBe(true);
  }
  await click(a, "改名");
  const renamed = await probe(a.storage());
  await renamed.waitFor("当前=renamed，工作流=renamed，正文=alpha");
  expect(renamed.storage()["model.local.scene.writer"]).toBe("renamed");
  const removed = await probe(saved);
  await click(removed, "删除");
  const cold = await probe(removed.storage());
  await cold.waitFor("当前=，工作流=，正文=alpha");
  expect(cold.shows("agent_planner=|")).toBe(true);
  expect(cold.shows("agent_indexer=|")).toBe(true);
  expect(a.requests().length).toBe(0);
});
test("画师内建模型未登记不参与回退，图像跟随启用顺序，刷新异常保留原列表", async () => {
  const a = await probe();
  expect(a.shows("图片=，内建=sd-webui")).toBe(true);
  expect(a.shows("image_generation=|")).toBe(true);
  await click(a, "生图");
  expect(a.shows("image_generation=|[v1] paint")).toBe(true);
  await click(a, "选后项");
  expect(a.shows("image_generation=[v1] other|[v1] other")).toBe(true);
  await click(a, "图片跟随");
  await click(a, "关闭首项");
  await click(a, "加入内建");
  const b = await probe(a.storage());
  expect(b.shows("图片=[v1] paint,[v1] other,sd-webui，内建=sd-webui")).toBe(
    true,
  );
  expect(b.shows("image_generation=|[v1] other")).toBe(true);
  await click(b, "删除内建");
  const c = await probe(b.storage());
  expect(c.shows("图片=[v1] paint,[v1] other，内建=sd-webui")).toBe(true);
  await click(c, "损坏", false);
  expect(c.shows("图片=[v1] paint,[v1] other，内建=")).toBe(true);
  await click(c, "选后项", false);
  expect(c.storage()[imageKey]).toBe("{");
  await click(c, "修复");
  expect(c.shows("图片=，内建=sd-webui")).toBe(true);
  expect(c.requests().length).toBe(0);
});

test("Agent 规划和独立写作分开调用，正文只在明确确认后交给指定写作模型", async () => {
  let i = 0;
  const a = await open("../../App.tsx", {
    ...opts,
    storage: {
      "model.local.remembered": "base",
      "model.local.scene.agent_planner": "plan",
      "model.local.scene.agent_writer": "draft",
    },
    network: {
      "POST http://127.0.0.1:11434/api/chat": () => ({
        body: {
          done: true,
          message: i++
            ? { role: "assistant", content: "远处笛声响起。" }
            : {
                role: "assistant",
                content: "",
                tool_calls: [
                  {
                    function: {
                      name: "write_prose",
                      arguments: { standalone: "text", original: "短笛响起。" },
                    },
                  },
                ],
              },
        },
      }),
    },
  });
  await a.waitFor("尚未写入");
  await a.press("Agent 写作");
  await a.type("id:studioQuestion", "根据以下文字创作：短笛响起。");
  await a.press("预览本书工具对话");
  expect(a.requests().length).toBe(0);
  await a.press("确认请求工具对话");
  await a.waitFor("确认生成独立文本");
  expect(a.requests().length).toBe(1);
  expect(JSON.parse(a.requests()[0].body!).model).toBe("plan");
  expect(a.texts().some((t) => t.endsWith(" · draft"))).toBe(true);
  await a.press("确认生成独立文本");
  await a.waitFor("独立文本已保存到当前对话，章节未改动");
  expect(JSON.parse(a.requests()[1].body!).model).toBe("draft");
  await a.wait(400);
  expect(decode(a.storage()["library.v1"]).books[0].runs[0].model).toBe(
    "draft",
  );
});
test("故事状态补记走索引，保留原文与待核对来源", async () => {
  const data = initial();
  const text = "夜航船开走了。";
  data.books[0].chapters[0].body = text;
  const a = await open("../../App.tsx", {
    ...opts,
    storage: {
      "library.v1": JSON.stringify(data),
      "model.local.remembered": "base",
      "model.local.scene.agent_planner": "plan",
      "model.local.scene.agent_indexer": "memory",
    },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: {
          done: true,
          response: JSON.stringify({
            ...blankLedger(),
            summary: "出海",
            quote: text,
          }),
        },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.press("故事状态");
  await a.press("全书补记");
  expect(a.requests().length).toBe(0);
  await a.press("开始整理");
  await a.waitFor("补记已完成，请逐章核对后使用。");
  expect(JSON.parse(a.requests()[0].body!).model).toBe("memory");
  await a.wait(480);
  const c = decode(a.storage()["library.v1"]).books[0].chapters[0];
  expect(c.body).toBe(text);
  expect(c.proposedPage?.model).toBe("memory");
  expect(c.storyPage).toBe(undefined);
});
test("后台故事状态走整理槽位，正文保留单书模型", async () => {
  const data = initial();
  const owner = data.books[0];
  owner.workflowModel = "book";
  owner.prosePlan = {
    perspective: "第三人称",
    settings: "旧港",
    volumes: [{ title: "第一卷", summary: "封港", chapterCount: 1 }],
    targetWords: "2000",
    chapterTargetWords: "60",
    writingRules: "主角为掌灯人",
  };
  owner.volumeNames = ["第一卷"];
  owner.chapters[0].prosePlan = {
    summary: "抵港",
    detail: "灯灭",
    expanded: true,
  };
  const a = await probe({
    "library.v1": JSON.stringify(data),
    "model.local.remembered": "base",
    "model.local.scene.background": "ledger",
    "model.local.scene.agent_indexer": "memory",
    "model.local.scene.agent_critic": "critic",
  });
  await a.waitFor("已保存");
  await click(a, "开始");
  await a.waitFor("succeeded");
  expect(a.shows("建书·正文=book")).toBe(true);
  expect(a.shows("建书·正文核对=critic")).toBe(true);
  expect(a.shows("建书·故事状态=ledger")).toBe(true);
  await a.wait(430);
  const c = decode(a.storage()["library.v1"]).books[0].chapters[0];
  expect(c.proposedPage?.model).toBe("ledger");
  expect(a.requests().length).toBe(0);
});
test("写入前检测其他窗口变动，已删除模型不能在回滚时被当成手填项调用", async () => {
  const a = await probe({ [profiles]: choices });
  await click(a, "绑定");
  const b = await probe(a.storage());
  await click(a, "异窗改动", false);
  expect(a.storage()["model.local.scene.background"]).toBe("external");
  expect(a.storage()["model.local.scene.agent_planner"]).toBe("alpha");
  expect(a.shows("设备设置未确认，请重开核对")).toBe(true);
  await click(b, "删后失败", false);
  expect(b.shows("当前=beta，工作流=，正文=")).toBe(true);
  expect(b.shows("agent_writer=alpha|beta")).toBe(true);
  expect(b.requests().length).toBe(0);
});

test("主模型更名、停用和删除与八个文本槽位成组保存，直到最后一项写后出错也完整恢复", async () => {
  const a = await probe({ [profiles]: choices });
  await click(a, "绑定");
  const saved = a.storage();
  for (const label of ["禁用失败", "更名失败", "主表失败"]) {
    await click(a, label, false);
    await a.waitFor("保存失败，已恢复原模型选择");
    for (const key of Object.keys(saved).filter((k) => k.startsWith("model.")))
      expect(a.storage()[key]).toBe(saved[key]);
    expect(a.shows("当前=alpha，工作流=alpha，正文=alpha")).toBe(true);
  }
  await click(a, "主表改名");
  expect(a.shows("当前=renamed，工作流=renamed，正文=renamed")).toBe(true);
  const renamed = await probe(a.storage());
  expect(renamed.shows("agent_indexer=renamed|renamed")).toBe(true);
  await click(renamed, "主表停用");
  expect(renamed.shows("agent_writer=|beta")).toBe(true);
  const disabled = await probe(renamed.storage());
  expect(disabled.shows("当前=beta，工作流=，正文=")).toBe(true);
  expect(JSON.parse(disabled.storage()[profiles])[1].enabled).toBe(false);
  const b = await probe(saved);
  await click(b, "主表删除");
  const removed = await probe(b.storage());
  expect(removed.shows("当前=beta，工作流=，正文=")).toBe(true);
  expect(removed.shows("agent_indexer=|beta")).toBe(true);
  expect(removed.shows("weixin=|beta")).toBe(true);
  expect(JSON.parse(removed.storage()[profiles]).length).toBe(2);
  expect(a.requests().length + b.requests().length).toBe(0);
});

test("旧版已明确选用的内建图片模型在恢复自动后仍算登记过，重开不丢失", async () => {
  const a = await probe({
    [imageKey]: JSON.stringify({
      profiles: [
        { code: "sd-webui", name: "Stable Diffusion WebUI", enabled: true },
      ],
      selected: "sd-webui",
    }),
  });
  expect(a.shows("image_generation=sd-webui|sd-webui")).toBe(true);
  await click(a, "图片跟随");
  const b = await probe(a.storage());
  expect(b.shows("image_generation=|sd-webui")).toBe(true);
  expect(b.shows("图片=sd-webui，内建=sd-webui")).toBe(true);
  expect(a.requests().length + b.requests().length).toBe(0);
});
