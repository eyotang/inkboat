import { open, test, expect } from "nsh/test";
const route = "POST http://127.0.0.1:11434/api/generate";
const opts = { width: 1100, height: 900, platform: "macos" as const };
test("TXT 拆解重启后只发送剩余章节，完整汇总仅含报告", async () => {
  const app = await open("./App.tsx", {
    ...opts,
    network: { [route]: { body: { response: "报告甲" } } },
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "无关原文");
  await app.press("工具");
  await app.type("id:localModel", "fixture");
  await app.press("拆解与写作对话");
  app.onPick(() => [
    {
      name: "合成.txt",
      data: new TextEncoder().encode("第一章 序\n合成甲\n第二章 终\n合成乙"),
    },
  ]);
  await app.press("选择 TXT 分章拆解");
  await app.waitFor("合成 · 共 2 章");
  await app.press("另建拆解作品");
  await app.press("拆解与写作对话");
  await app.press("预览全书汇总");
  await app.waitFor("请先完成逐章拆解");
  await app.press("预览下一章拆解");
  expect(app.requests().length).toBe(0);
  await app.press("确认本机生成");
  await app.waitFor("报告甲");
  const body = app.requests()[0].body!;
  expect(
    body.includes("合成甲") &&
      !body.includes("合成乙") &&
      !body.includes("无关原文"),
  ).toBe(true);
  await app.waitFor("已保存");
  let i = 0;
  const next = await open("./App.tsx", {
    ...opts,
    storage: app.storage(),
    network: {
      [route]: () => ({
        body: { response: ++i === 1 ? "报告乙" : "全书小结" },
      }),
    },
  });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("工具");
  await next.type("id:localModel", "fixture");
  await next.press("拆解与写作对话");
  await next.press("预览下一章拆解");
  await next.press("确认本机生成");
  await next.waitFor("报告乙");
  expect(next.requests()[0].body!.includes("合成乙")).toBe(true);
  await next.press("预览全书汇总");
  await next.press("确认本机生成");
  await next.waitFor("全书小结");
  const summary = next.requests()[1].body!;
  expect(
    summary.includes("报告甲") &&
      summary.includes("报告乙") &&
      !summary.includes("合成甲"),
  ).toBe(true);
});
test("多轮对话主动确认、失败重试、新线程隔离和灵感留存", async () => {
  let i = 0;
  const app = await open("./App.tsx", {
    ...opts,
    network: {
      [route]: () =>
        ++i === 1 ? { error: "offline" } : { body: { response: "答复" + i } },
    },
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.press("工具");
  await app.type("id:localModel", "fixture");
  await app.press("拆解与写作对话");
  await app.type("id:studioQuestion", "春");
  await app.press("预览对话输入");
  await app.press("确认本机生成");
  await app.waitFor("未能生成，请检查模型后手动重试");
  await app.press("确认本机生成");
  await app.waitFor("答复2");
  await app.press("留作灵感卡");
  await app.type("id:studioQuestion", "夏");
  await app.press("预览对话输入");
  await app.press("确认本机生成");
  await app.waitFor("答复3");
  expect(app.requests()[2].body!.includes("答复2")).toBe(true);
  await app.press("新对话");
  await app.type("id:studioQuestion", "秋");
  await app.press("预览对话输入");
  await app.press("确认本机生成");
  await app.waitFor("答复4");
  expect(app.requests()[3].body!.includes("答复2")).toBe(false);
  await app.press("参考与素材");
  await app.press("灵感卡");
  await app.press("春");
  expect(app.value("id:cardContent")).toBe("答复2");
});
