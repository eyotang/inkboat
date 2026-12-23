import { test, open, expect } from "nsh/test";
const route = "POST http://127.0.0.1:11434/api/generate",
  body = "船已经靠岸，码头上仍然没有人。";
const opts = { platform: "macos" as const, width: 500, height: 475 };
const reply =
  JSON.stringify({
    response: "远处灯亮了。",
    done: true,
    done_reason: "stop",
    eval_count: 4,
  }) + "\n";
async function setup(response = reply, delay = 0) {
  const a = await open("../../App.tsx", {
    ...opts,
    network: {
      [route]: delay
        ? {
            body: response.slice(0, 5),
            parts: [{ body: response.slice(5), delay }],
          }
        : { body: response },
    },
  });
  await a.waitFor("尚未写入");
  await a.press("继续写作");
  await a.press("工具");
  await a.type("id:localModel", "fiction");
  await a.press("仅本章开启行内续写");
  await a.waitFor("关闭行内续写");
  return a;
}
test("停笔后章末显示灰字，Tab 只采纳一次，保存后重开关闭", async () => {
  const a = await setup();
  await a.type("id:draft", body);
  expect(a.requests().length).toBe(0);
  await a.waitFor("id:inlineGhost", { timeout: 3200 });
  const rect = a.layout("id:draft")!,
    ghost = a.layout("id:inlineGhost")!;
  console.log("光标建议", rect, ghost, a.requests()[0].body);
  expect(
    ghost.x > rect.x &&
      ghost.y >= rect.y &&
      ghost.x + ghost.width <= rect.x + rect.width + 1 &&
      !ghost.clipped,
  ).toBe(true);
  expect(a.value("id:draft")).toBe(body);
  expect(a.requests().length).toBe(1);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].runs.length).toBe(0);
  await a.keyboard.press("tab");
  await a.wait(400);
  const b = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(b.chapters[0].body).toBe(body + "远处灯亮了。");
  expect(b.runs.length).toBe(1);
  expect(b.runs[0].applied).toBe(true);
  expect(Object.values(b.chapters[0].aiDays)[0]).toBe(6);
  expect(a.shows("id:inlineGhost")).toBe(false);
  const saved = a.storage();
  await a.keyboard.press("x");
  expect(a.value("id:draft")).toBe(body + "远处灯亮了。x");
  const cold = await open("../../App.tsx", { ...opts, storage: saved });
  await cold.waitFor("已保存");
  await cold.press("继续写作");
  expect(cold.value("id:draft")).toBe(body + "远处灯亮了。");
  expect(cold.shows("关闭行内续写")).toBe(false);
});
test("Esc 放弃，不落正文、历史和统计", async () => {
  const a = await setup();
  await a.type("id:draft", body);
  await a.waitFor("id:inlineGhost", { timeout: 3200 });
  await a.keyboard.press("escape");
  await a.wait(150);
  expect(a.shows("id:inlineGhost")).toBe(false);
  expect(a.value("id:draft")).toBe(body);
  const b = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(b.runs.length).toBe(0);
  expect(Object.keys(b.chapters[0].aiDays).length).toBe(0);
});
test("退回书架不再发送，重新进同一本书不继承授权", async () => {
  const a = await setup();
  await a.type("id:draft", body);
  await a.press("书架");
  await a.press("继续写作");
  await a.type("id:draft", "船还在原处，没有人走过去。");
  await a.wait(1950);
  expect(a.requests().length).toBe(0);
  expect(a.shows("关闭行内续写")).toBe(false);
});
test("章末改字拒绝迟到的建议，不在冷却期间连发", async () => {
  const a = await setup(reply, 900);
  await a.type("id:draft", body);
  await a.wait(1950);
  expect(a.requests().length).toBe(1);
  await a.keyboard.press("x");
  await a.wait(1950);
  expect(a.requests().length).toBe(1);
  expect(a.shows("id:inlineGhost")).toBe(false);
  expect(a.value("id:draft")).toBe(body + "x");
});
test("截断流绝不显示或落入历史", async () => {
  const a = await setup(reply.replace("stop", "length"));
  await a.type("id:draft", body);
  await a.wait(2000);
  expect(a.requests().length).toBe(1);
  expect(a.shows("id:inlineGhost")).toBe(false);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].runs.length).toBe(0);
});
test("首页开启后切章即关闭，新章不沿用自动请求", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    network: { [route]: { body: reply } },
  });
  await a.waitFor("尚未写入");
  await a.press("模型管理");
  await a.press("id:models-more");
  await a.type("id:localModel", "fiction");
  await a.press("仅本章开启行内续写");
  await a.type("id:draft", body);
  await a.press("目录");
  await a.press("新建章节");
  if (a.shows("返回写作")) await a.press("返回写作");
  await a.type("id:draft", "现在已经是完全不同的另一章了。");
  await a.wait(1950);
  expect(a.requests().length).toBe(0);
  expect(a.shows("关闭行内续写")).toBe(false);
});
