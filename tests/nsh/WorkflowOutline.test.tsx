import { open, expect, test } from "nsh/test";
import { initial, decode } from "../../src/core/library";
const desktop = { platform: "macos" as const, width: 1320, height: 864 };
const save = "library.v1";
async function launch() {
  const lib = initial(),
    owner = lib.books[0];
  owner.name = "岭南";
  owner.workflowModel = "fiction";
  owner.volumeNames = ["第一卷"];
  owner.prosePlan = {
    targetWords: "",
    chapterTargetWords: "3000",
    settings: "",
    perspective: "第三人称",
    volumes: [{ title: "第一卷", summary: "夜访" }],
  };
  owner.chapters[0].prosePlan = {
    detail: "",
    summary: "访友",
    expanded: false,
  };
  const a = await open("../../App.tsx", {
    ...desktop,
    storage: { [save]: JSON.stringify(lib) },
    network: {
      ["POST http://127.0.0.1:11434/api/generate"]: {
        body: { done: true, response: "夜访旧友。" },
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("自动生文");
  await a.press("id:workflow-大纲");
  await a.waitFor("夜访");
  return a;
}
test("分卷与章纲原位编辑，可折叠和放弃草稿，目录、规划和材料同步", async () => {
  const a = await launch();
  await a.press("编辑卷纲");
  await a.type("id:workflowOutlineName", " 岭南篇");
  await a.type("id:workflowSynopsis", "城楼");
  await a.press("保存卷纲");
  await a.waitFor("夜访城楼");
  await a.press("编辑章纲");
  await a.type("id:workflowOutlineName", " 细雨");
  await a.type("id:workflowSynopsis", "迷路");
  await a.press("保存章纲");
  await a.waitFor("访友迷路");
  await a.press("编辑章纲");
  await a.type("id:workflowSynopsis", "没写进去");
  await a.press("取消编辑");
  await a.wait(300);
  const owner = decode(a.storage()[save]).books[0];
  expect(owner.chapters[0].volume).toBe("第一卷 岭南篇");
  expect(owner.prosePlan?.volumes[0].title).toBe("第一卷 岭南篇");
  expect(owner.prosePlan?.volumes[0].summary).toBe("夜访城楼");
  expect(owner.materials?.volumes?.[0].summary).toBe("夜访城楼");
  expect(owner.chapters[0].title).toBe("第1章 细雨");
  expect(owner.chapters[0].prosePlan?.summary).toBe("访友迷路");
  expect(a.requests().length).toBe(0);
});
test("细纲草稿跨面板保留，至少三拍，手写细纲与钩子直接用于正文", async () => {
  const a = await launch();
  await a.press("手动编写细纲");
  await a.type("id:workflowBeat0", "撑伞");
  await a.press("保存细纲");
  await a.waitFor("细纲需要 3 至 10 拍");
  await a.press("id:workflow-任务");
  await a.press("id:workflow-大纲");
  expect(a.value("id:workflowBeat0")).toBe("撑伞");
  await a.type("id:workflowBeat1", "翻墙");
  await a.type("id:workflowBeat2", "废稿");
  await a.press("新增一拍");
  await a.type("id:workflowBeat3", "跌入池塘");
  await a.press("删除第3拍");
  expect(a.value("id:workflowBeat2")).toBe("跌入池塘");
  await a.type("id:workflowEndHook", "池底有光");
  await a.press("保存细纲");
  await a.waitFor("编辑细纲");
  await a.press("id:workflow-任务");
  await a.press("开始生成");
  await a.waitFor("等待确认");
  await a.wait(300);
  expect(a.requests().length).toBe(1);
  const input = JSON.parse(a.requests()[0].body!);
  expect(input.stream).toBe(true);
  expect(
    input.prompt.includes("1. 撑伞\n2. 翻墙\n3. 跌入池塘\n章末钩子：池底有光"),
  ).toBe(true);
  const c = decode(a.storage()[save]).books[0].chapters[0];
  expect(c.prosePlan?.outlineSource).toBe("user");
  expect(c.body).toBe("夜访旧友。");
});
