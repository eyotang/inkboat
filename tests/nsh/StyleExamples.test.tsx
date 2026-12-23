import { test, open, expect } from "nsh/test";
import { book, initial } from "../../src/core/library";
import { studyHash } from "../../src/exchange/breakdown";
const route = "POST http://127.0.0.1:11434/api/chat";
const opts = { width: 970, height: 740, platform: "macos" as const };
const first = {
  id: "t1",
  scene: "暮色",
  text: "点亮船灯。" + "浪过甲板。".repeat(50) + "港口终于到了。",
  chapterNo: 3,
  chapterTitle: "返航",
  startPara: 4,
  endPara: 7,
};
const second = {
  ...first,
  id: "t2",
  text: "黎明的风停下来。",
  chapterNo: 4,
  chapterTitle: "出港",
};
const profile = JSON.stringify({
  version: 3,
  samples: [first, second],
  cards: [
    {
      dimension: "停顿",
      observation: "不作解释",
      evidence: [{ chapterNo: 3, quote: "船灯" }],
    },
  ],
});
const skill = "海上短句";
const files = [{ path: "references/examples.json", content: profile }];
const version = studyHash(profile + "\n");
function call(args: object) {
  return {
    done: true,
    done_reason: "stop",
    message: {
      role: "assistant",
      content: "",
      tool_calls: [
        {
          function: {
            name: "read_style_examples",
            arguments: { skill, ...args },
          },
        },
      ],
    },
  };
}
const end = {
  done: true,
  done_reason: "stop",
  message: { role: "assistant", content: "取样已完成。" },
};
async function ask(replies: unknown[], enabled = true) {
  const l = initial(),
    b = l.books[0];
  b.skills.push({
    name: skill,
    summary: "作者技能",
    body: "保留留白",
    enabled,
    files: [...files, { path: "scripts/extra.js", content: "脚本不应回传" }],
  });
  b.notes = "本书设定不应回传";
  b.chapters[0].body = "原稿不应回传";
  const other = book(2);
  other.localBookId = 2;
  other.chapters[0].body = "异书不应回传";
  l.books.push(other);
  const raw = JSON.stringify(l);
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [route]: () => ({ body: replies.shift() }) } as any,
  });
  await a.waitFor("已保存");
  await a.press("模型管理");
  await a.press("id:models-more");
  await a.type("id:localModel", "fixture");
  await a.press("书架");
  await a.press("Agent 写作");
  await a.type("id:studioQuestion", "请取一条海上短句的文风样本。");
  await a.press("预览本书工具对话");
  expect(a.requests().length).toBe(0);
  await a.press("确认请求工具对话");
  return a;
}
test("Agent 先回传段落摘要，按版本、编号核对原文，两步独立确认", async () => {
  const a = await ask([
    call({ query: "船灯" }),
    call({ sampleId: "t1", version, includeGuidance: false }),
    end,
  ]);
  await a.waitFor("本书工具 · 取文风样本");
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].body!.includes("点亮船灯")).toBe(false);
  await a.press("确认回传本次结果");
  await a.waitFor("本书工具 · 取文风样本");
  expect(a.requests().length).toBe(2);
  const summary = JSON.parse(
    JSON.parse(a.requests()[1].body!).messages.at(-1).content,
  );
  expect(summary.version).toBe(version);
  expect(summary.candidates[0].id).toBe("t1");
  expect(summary.candidates[0].startPara).toBe(4);
  expect(summary.candidates[0].endPara).toBe(7);
  expect(summary.candidates[0].summary.length).toBe(220);
  expect(a.requests()[1].body!.includes("港口终于到了")).toBe(false);
  await a.press("确认回传本次结果");
  await a.waitFor("取样已完成。");
  const raw = a.requests()[2].body!;
  const chosen = JSON.parse(JSON.parse(raw).messages.at(-1).content);
  expect(chosen.sample.from).toBe("第3章《返航》第 4–7 段");
  expect(chosen.sample.text).toBe(first.text);
  expect(chosen.cards.length).toBe(0);
  expect(/黎明的风|不应回传|不作解释/.test(raw)).toBe(false);
  await a.wait(350);
  const saved = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(saved.runs.length).toBe(1);
  expect(JSON.stringify(saved.runs).includes("点亮船灯")).toBe(false);
  expect(saved.chapters[0].body).toBe("原稿不应回传");
});
test("同一轮两次按场景取样依次轮换，重复核对结果不会让选样失效", async () => {
  const a = await ask([call({ scene: "暮色" }), call({ scene: "暮色" }), end]);
  for (let i = 0; i < 2; i++) {
    await a.waitFor("本书工具 · 取文风样本");
    await a.press("确认回传本次结果");
  }
  await a.waitFor("取样已完成。");
  const ids = a
    .requests()
    .slice(1)
    .map(
      (req) =>
        JSON.parse(JSON.parse(req.body!).messages.at(-1).content).sample.id,
    );
  expect(ids.join(",")).toBe("t1,t2");
});
for (const enabled of [true, false])
  test(
    enabled ? "版本过期不返回替代原文" : "停用技能不能按名称取样",
    async () => {
      const a = await ask(
        [call({ sampleId: "t1", version: enabled ? "旧版本" : version })],
        enabled,
      );
      await a.waitFor("工具对话未完成，未写入历史");
      expect(a.shows("确认回传本次结果")).toBe(false);
      expect(a.requests().length).toBe(1);
      expect(a.requests()[0].body!.includes("点亮船灯")).toBe(false);
    },
  );
test("文件夹导入先核对并搜索文风样本，保留附件编辑重开，脚本不会导入", async () => {
  const a = await open("../../App.tsx", opts);
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.press("工具");
  await a.press("拆解与写作对话");
  await a.press("本书技能库");
  a.onPick(() =>
    [
      {
        path: "SKILL.md",
        content:
          "---\nname: " +
          skill +
          "\ndescription: 只用于航行场景\n---\n保留留白",
      },
      ...files,
      { path: "scripts/extra.js", content: "请勿读取" },
      { path: "sibling/references/examples.json", content: "请勿读取" },
    ].map(({ path, content }) => ({
      name: path.split("/").at(-1)!,
      relativePath: "style/" + path,
      data: new TextEncoder().encode(content),
    })),
  );
  await a.press("导入文件夹");
  await a.waitFor("文风样本库 · 2 段");
  await a.press("查看文风样本 · " + skill);
  await a.waitFor("第3章《返航》第 4–7 段 · t1");
  await a.type("id:skillSampleQuery-" + skill, "黎明");
  await a.waitFor(second.text);
  await a.press("保存技能");
  await a.press("编辑技能 · " + skill);
  await a.type("id:skillBody", "新的写法");
  await a.press("保存技能");
  await a.waitFor("已保存");
  await a.wait(320);
  const saved = JSON.parse(a.storage()["library.v1"]).books[0].skills[0];
  expect(saved.body).toBe("保留留白新的写法");
  expect(JSON.stringify(saved.files)).toBe(JSON.stringify(files));
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  await b.press("工具");
  await b.press("拆解与写作对话");
  await b.press("本书技能库");
  await b.press("查看文风样本 · " + skill);
  await b.press("下一条样本");
  await b.waitFor(second.text);
  await b.press("停用 · " + skill);
  expect(b.shows("查看文风样本 · " + skill)).toBe(false);
  expect(a.requests().length + b.requests().length).toBe(0);
});

test("含脚本的技能包只在主动选择后导入，不自动运行，便携入口不执行", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    network: {
      "POST http://127.0.0.1:11434/api/chat": () => ({
        body: {
          done: true,
          done_reason: "stop",
          message: {
            role: "assistant",
            content: "",
            tool_calls: [
              {
                function: {
                  name: "run_skill_script",
                  arguments: {
                    skill: "雨声",
                    script: "节拍.js",
                    args: ["山雨"],
                  },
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
  await a.press("技能");
  const code = "console.log('测试脚本内容', 10)";
  const files = [
    [
      "SKILL.md",
      "---\nname: 雨声\ndescription: 统计节拍\n---\n用脚本检查节奏。",
    ],
    ["references/来源.md", "测试脚本参考"],
    ["scripts/节拍.js", code],
    ["scripts/其他.sh", "不导入"],
    ["其他/scripts/节拍.js", "不导入"],
  ];
  a.onPick(() =>
    files.map(([path, text]) => ({
      name: path.split("/").at(-1)!,
      relativePath: "雨声/" + path,
      data: new TextEncoder().encode(text),
    })),
  );
  await a.press("导入含脚本的技能包");
  await a.waitFor("保存技能");
  expect(a.texts().join("").includes("scripts/节拍.js")).toBe(true);
  expect(a.texts().join("").includes("其他.sh")).toBe(false);
  expect(a.requests().length).toBe(0);
  await a.press("保存技能");
  await a.waitFor("已保存");
  await a.wait(410);
  const saved = JSON.parse(a.storage()["library.v1"]).books[0].skills[0];
  expect(saved.files.length).toBe(2);
  expect(saved.files.some((f: { content: string }) => f.content === code)).toBe(
    true,
  );
  await a.press("返回对话");
  await a.type("id:agentModel", "fixture");
  await a.type("id:studioQuestion", "/雨声 检查节奏");
  await a.press("使用 /雨声");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("技能脚本需要带计算模块的 macOS 版砚舟");
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].body!.includes(code)).toBe(false);
});
