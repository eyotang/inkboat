import { open, expect, test } from "nsh/test";
import { initial, decode } from "../../src/core/library";
const native = "POST http://127.0.0.1:11434/api/chat";
function request(name: string, args: unknown = {}) {
  return {
    body: {
      done: true,
      message: {
        role: "assistant",
        content: "",
        tool_calls: [{ function: { name, arguments: args } }],
      },
    },
  };
}
const answer = (content: string) => ({
  body: { done: true, message: { role: "assistant", content } },
});
const text = "雨落下来。船头的灯一闪。港口渐渐远了。";
const options = { width: 1160, height: 840, platform: "macos" as const };
async function start(
  question: string,
  queue: (ReturnType<typeof request> | ReturnType<typeof answer>)[],
  body = text,
) {
  const data = initial(),
    owner = data.books[0];
  owner.chapters[0].body = body;
  owner.notes = "未选中的书设定";
  owner.skills = [
    {
      name: "夜航",
      body: "营造雨夜场景",
      enabled: true,
      summary: "写夜景",
      files: [{ path: "references/old.md", content: "不应夹带的旧参考" }],
    },
  ];
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [native]: () => queue.shift()! },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", question);
  if (question.startsWith("/夜航")) await a.press("使用 /夜航");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  return a;
}
const read = request("read_chapter", { chapterId: "1", purpose: "revision" });
test("选段改稿沿用完整读取的版本，仅拼接唯一选段，前后文和原章不变", async () => {
  const a = await start("把灯写得更暗", [
    read,
    request("write_prose", { chapterId: "1", selection: "船头的灯一闪。" }),
    answer("船头只剩一点微光。"),
  ]);
  await a.waitFor("本书工具 · 读取章节");
  await a.press("确认回传本次结果");
  await a.waitFor("确认生成选段改稿");
  await a.press("确认生成选段改稿");
  await a.waitFor("已保存改稿候选，原文未改动");
  await a.wait(510);
  const b = decode(a.storage()["library.v1"]!).books[0];
  expect(b.chapters[0].body).toBe(text);
  expect(b.runs[0].output).toBe("雨落下来。船头只剩一点微光。港口渐渐远了。");
  expect(
    JSON.parse(a.requests()[2].body!).messages[0].content.includes("替换选段"),
  ).toBe(true);
  await a.press("对照原文");
  await a.press("确认采用候选正文");
  await a.wait(490);
  const adopted = decode(a.storage()["library.v1"]!).books[0].chapters[0];
  expect(adopted.history.includes(text)).toBe(true);
  expect(adopted.body).toBe("雨落下来。船头只剩一点微光。港口渐渐远了。");
});
test("重复选段等待作者选择，取消不发送独立生成请求", async () => {
  const a = await start(
    "改灯光",
    [read, request("write_prose", { chapterId: "1", selection: "灯" })],
    "灯亮了。灯灭了。",
  );
  await a.waitFor("本书工具 · 读取章节");
  await a.press("确认回传本次结果");
  await a.waitFor("原章里有多处相同文字，要改哪一处？");
  expect(a.shows("确认生成选段改稿")).toBe(false);
  await a.press("id:passage-2");
  await a.press("取消本次选择");
  expect(a.value("id:studioQuestion")).toBe("改灯光");
  expect(a.requests().length).toBe(2);
});
for (const standalone of ["text", "short_story"]) {
  test("独立写作 " + standalone + " 不读书稿且不变更章节", async () => {
    const a = await start("根据以下文字创作：短笛响起。", [
      request("write_prose", {
        standalone,
        ...(standalone === "text"
          ? { original: "短笛响起。" }
          : { title: "空城" }),
      }),
      answer("乌云低垂。"),
    ]);
    await a.waitFor("确认生成独立文本");
    await a.press("确认生成独立文本");
    await a.waitFor("独立文本已保存到当前对话，章节未改动");
    await a.wait(470);
    const b = decode(a.storage()["library.v1"]!).books[0];
    expect(b.chapters[0].body).toBe(text);
    expect(b.runs[0].output).toBe("乌云低垂。");
    expect(!!b.runs[0].revision).toBe(false);
    expect(a.requests()[1].body!.includes("未选中的书设定")).toBe(false);
    expect(a.requests()[1].body!.includes("港口渐渐远了")).toBe(false);
  });
}
test("原版章节准备与结构化章纲可直接写空章，正文等待采用", async () => {
  const a = await start(
    "给首章写开场",
    [
      request("prepare_writing", { target: "chapter", chapterId: "1" }),
      request("write_prose", {
        chapterId: "1",
        plan: { summary: "临别", beats: ["汽笛响起", "解缆"] },
        facts: ["最后一班船"],
      }),
      answer("天亮了。"),
    ],
    "",
  );
  await a.waitFor("本书工具 · 准备写作");
  await a.press("确认回传本次结果");
  await a.waitFor("确认生成改稿候选");
  await a.press("确认生成改稿候选");
  await a.waitFor("已保存改稿候选，原文未改动");
  await a.wait(480);
  const b = decode(a.storage()["library.v1"]!).books[0];
  expect(b.chapters[0].body).toBe("");
  expect(b.chapters[0].prosePlan?.planMeta?.beats.join()).toBe("汽笛响起,解缆");
  expect(b.runs[0].output).toBe("天亮了。");
});
test("已选技能可确认替换正文和附件，静态脚本不自动回传", async () => {
  const files = [{ path: "scripts/draft.js", content: "// 仅作静态文件保留" }];
  const a = await start("/夜航 修改技能", [
    request("read", { path: "SKILL.md" }),
    request("save_skill_draft", {
      name: "夜航",
      description: "写夜晚",
      instructions: "用听觉线索",
      replaceId: "夜航",
      files,
    }),
  ]);
  await a.waitFor("本书工具 · 读取技能文件");
  await a.press("确认回传本次结果");
  await a.waitFor("确认替换技能");
  expect(a.requests()[1].body!.includes("不应夹带的旧参考")).toBe(false);
  await a.press("确认替换技能");
  await a.waitFor("已采用技能 · 夜航");
  await a.wait(510);
  const b = decode(a.storage()["library.v1"]!).books[0];
  expect(b.skills.length).toBe(1);
  expect(b.skills[0].files?.[0].content).toBe(files[0].content);
  expect(b.skills[0].body).toBe("用听觉线索");
  expect(a.requests().length).toBe(2);
});
for (const action of ["pause", "end"]) {
  test("作者决定 " + action + " 后不再请求模型", async () => {
    const a = await start("暂停或结束这一阶段", [
      request("control_session", { action }),
    ]);
    const button = action === "pause" ? "确认暂停" : "确认结束本阶段";
    await a.waitFor(button);
    await a.press(button);
    await a.waitFor(action === "pause" ? "已暂停本轮写作" : "已结束本轮写作");
    await a.wait(510);
    const b = decode(a.storage()["library.v1"]!).books[0];
    expect(b.runs[0].turn?.paused).toBe(action === "pause");
    expect(a.requests().length).toBe(1);
  });
}
const imageRoute = "POST http://127.0.0.1:7860/sdapi/v1/txt2img";
const brief = {
  summary: "旧时海港",
  prompt: "一道灯光穿过海雾",
  style: "水墨",
  negativePrompt: "水印",
};
for (const allow of [false, true]) {
  test(
    allow
      ? "确认本机出图只发画面信息，图片无效时保留原封面"
      : "先读取本书并预览，取消封面不触发出图",
    async () => {
      const data = initial();
      data.books[0].name = "浮灯";
      data.books[0].notes = "勿外传的作品设定";
      data.books[0].chapters[0].body = "渔船上的夜灯";
      const raw = JSON.stringify(data);
      const queue = [request("read_book", {}), request("make_cover", brief)];
      const a = await open("../../App.tsx", {
        ...options,
        storage: { "library.v1": raw, "library.v1.backup": raw },
        network: {
          [native]: () => queue.shift()!,
          [imageRoute]: { body: { images: ["bad"] } },
        },
      });
      await a.waitFor("已保存");
      await a.press("Agent 写作");
      await a.type("id:agentModel", "fixture");
      await a.type("id:studioQuestion", "生成封面");
      await a.press("预览本书工具对话");
      await a.press("确认请求工具对话");
      await a.waitFor("本书工具 · 作品信息");
      await a.press("确认回传本次结果");
      await a.waitFor("确认生成本书封面");
      await a.waitFor("生成后自动接着说，可在任务卡关闭。");
      expect(a.requests().length).toBe(2);
      if (allow) {
        await a.press("确认生成本书封面");
        await a.waitFor("生成失败，请检查本机接口、图片格式和大小");
        const body = JSON.parse(a.requests()[2].body!);
        expect(body.prompt).toBe("一道灯光穿过海雾，水墨风格");
        expect(body.width).toBe(768);
        expect(body.height).toBe(1024);
        expect(body.negative_prompt).toBe("水印");
        expect(a.requests()[2].body!.includes("勿外传")).toBe(false);
        expect(a.requests()[2].body!.includes("夜灯")).toBe(false);
        expect(a.shows("采用为封面")).toBe(false);
      } else await a.press("取消本次封面");
      await a.wait(420);
      expect(a.requests().length).toBe(allow ? 3 : 2);
      const owner = decode(a.storage()["library.v1"]!).books[0];
      expect(owner.coverOverride).toBe(null);
      expect(owner.agentCovers?.length ?? 0).toBe(allow ? 1 : 0);
      if (allow) {
        expect(owner.agentCovers![0].status).toBe("failed");
        expect(owner.agentCovers![0].imageUrl).toBe(undefined);
        expect(owner.agentCovers![0].id).toBe(owner.runs[0].agentTaskId);
      }
    },
  );
}

const image =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
async function dispatchCover(delay: number, background = true) {
  const data = initial();
  data.books[0].name = "浮灯";
  const raw = JSON.stringify(data);
  const queue = [
    request("read_book", {}),
    request("make_cover", brief),
    answer("封面生成好了，满意后可手动采用。"),
  ];
  const a = await open(
    background ? "../AgentCoverHarness.tsx" : "../../App.tsx",
    {
      ...options,
      modules: background
        ? {
            nsh: {
              "Image.getSize": () => ({ width: 768, height: 1024 }),
              "Image.prefetch": () => true,
            },
          }
        : undefined,
      storage: { "library.v1": raw, "library.v1.backup": raw },
      network: {
        [native]: () => queue.shift()!,
        [imageRoute]: delay
          ? {
              body: '{"images":[',
              parts: [{ body: JSON.stringify(image) + "]}", delay }],
            }
          : { body: { images: [image] } },
      },
    },
  );
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", "生成封面");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("本书工具 · 作品信息");
  await a.press("确认回传本次结果");
  await a.waitFor("确认生成本书封面");
  await a.press("确认生成本书封面");
  return a;
}
test("本机生成独立运行，作者可取消出图，迟到结果不替换原图", async () => {
  const a = await dispatchCover(1250, false);
  await a.waitFor("完成后自动让 Agent 接着说");
  await a.waitFor("已保存");
  const id = decode(a.storage()["library.v1"]!).books[0].agentCovers![0].id;
  await a.press("id:task-auto-" + id);
  await a.press("id:task-" + id + "-cancel");
  await a.waitFor("取消生成");
  await a.press("取消生成");
  await a.waitFor("已取消");
  await a.wait(1300);
  const owner = decode(a.storage()["library.v1"]!).books[0];
  expect(owner.agentCovers![0].status).toBe("cancelled");
  expect(owner.agentCovers![0].autoContinue).toBe(false);
  expect(owner.agentCovers![0].imageUrl).toBe(undefined);
  expect(owner.coverOverride).toBe(null);
  expect(a.requests().length).toBe(3);
});
test("作者关闭自动接说后仅保留候选，保留未发送的输入", async () => {
  const a = await dispatchCover(1050);
  await a.waitFor("完成后自动让 Agent 接着说");
  await a.waitFor("已保存");
  const id = decode(a.storage()["library.v1"]!).books[0].agentCovers![0].id;
  await a.press("id:task-auto-" + id);
  await a.type("id:studioQuestion", "改为港口的近景");
  await a.waitFor("预览并采用");
  await a.waitFor("已保存");
  const owner = decode(a.storage()["library.v1"]!).books[0];
  expect(owner.agentCovers![0].autoContinue).toBe(false);
  expect(owner.agentCovers![0].continuedAt).toBe(undefined);
  expect(owner.agentCovers![0].imageUrl).toBe("data:image/png;base64," + image);
  expect(owner.coverOverride).toBe(null);
  expect(a.shows("改为港口的近景")).toBe(true);
  expect(a.requests().length).toBe(3);
});
test("已确认的生图成功接回当前会话，作者点击采用才写入本书", async () => {
  const a = await dispatchCover(0);
  await a.waitFor("预览并采用");
  await a.waitFor("封面生成好了，满意后可手动采用。");
  await a.press("预览并采用");
  await a.waitFor("采用为封面");
  await a.press("采用为封面");
  await a.waitFor("已采用为作品封面");
  await a.waitFor("已保存");
  const owner = decode(a.storage()["library.v1"]!).books[0];
  expect(!!owner.agentCovers![0].continuedAt).toBe(true);
  expect(!!owner.agentCovers![0].appliedAt).toBe(true);
  expect(!!owner.coverOverride).toBe(true);
  expect(a.requests().length).toBe(4);
  expect(a.requests()[3].body!.includes(image)).toBe(false);
});
test("重复选段翻页和重选只发送最终位置，重启后仅替换选中的一句", async () => {
  const body = "🌊灯亮了。灯亮了。灯亮了。灯亮了。灯亮了。灯亮了。";
  const a = await start(
    "只改最后一盏灯",
    [
      read,
      request("write_prose", { chapterId: "1", selection: "灯亮了。" }),
      answer("天亮了。"),
    ],
    body,
  );
  await a.waitFor("本书工具 · 读取章节");
  await a.press("确认回传本次结果");
  await a.waitFor("id:passageChoice");
  await a.press("id:passage-1");
  await a.press("确认位置");
  await a.waitFor("重新选择位置");
  await a.press("重新选择位置");
  await a.press("下一页");
  await a.press("id:passage-6");
  await a.press("确认位置");
  await a.waitFor("确认生成选段改稿");
  expect(a.requests().length).toBe(2);
  await a.press("确认生成选段改稿");
  await a.waitFor("已保存改稿候选，原文未改动");
  const sent = JSON.parse(
    JSON.parse(a.requests()[2].body!).messages.at(-1).content,
  );
  expect(sent.选段改写.occurrence).toBe(6);
  expect(sent.选段改写.start).toBe(body.lastIndexOf("灯亮了。"));
  await a.wait(480);
  const b = await open("../../App.tsx", { ...options, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("Agent 写作");
  await b.press("对照原文");
  await b.press("确认采用候选正文");
  await b.wait(490);
  const c = decode(b.storage()["library.v1"]).books[0].chapters[0];
  expect(c.body).toBe(body.slice(0, -4) + "天亮了。");
  expect(c.history[0]).toBe(body);
});
test("模型不能代替作者指定第几处", async () => {
  const a = await start(
    "只改灯",
    [
      read,
      request("write_prose", {
        chapterId: "1",
        selection: "灯",
        occurrence: 2,
      }),
    ],
    "灯。灯。",
  );
  await a.waitFor("本书工具 · 读取章节");
  await a.press("确认回传本次结果");
  await a.waitFor("工具对话未完成，未写入历史");
  expect(a.requests().length).toBe(2);
});
