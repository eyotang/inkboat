import { initial } from "../../src/core/library";
import { test, open, expect } from "nsh/test";
import { characters, petDefaults } from "../../src/core/pets";
const options = {
  width: 1216,
  height: 780,
  platform: "macos" as const,
  clock: {},
};
const key = "desktop-pet.v1";
test("切换八种桌宠和三档尺寸，重启后保留设备偏好，独立窗口不改书库", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  const read = () => JSON.parse(a.storage()[key]);
  const pet = a.window("inkboat-pet");
  await a.press("设置");
  await a.press("桌宠");
  expect(pet.state()).toBe(null);
  await a.press("id:petEnabled");
  await a.waitUntil(() => !!pet.state());
  expect(pet.state()?.bounds.size.width).toBe(264);
  expect(pet.state()?.bounds.size.height).toBe(300);
  for (const { id, name } of characters) {
    await a.press(name);
    expect(read().character).toBe(id);
    await a.wait(220);
  }
  await a.press("小");
  expect(pet.state()?.bounds.size.width).toBe(224);
  await a.press("大");
  expect(pet.state()?.bounds.size.height).toBe(360);
  await a.press("id:petMotion");
  await a.press("id:petBubbles");
  await a.press("重置到桌面右下角");
  expect(read().reducedMotion).toBe(true);
  expect(read().bubbles).toBe(false);
  expect(read().enabled).toBe(true);
  expect(a.storage()["library.v1"]).toBe(undefined);
  const b = await open("../../App.tsx", { ...options, storage: a.storage() });
  await b.waitFor("尚未写入");
  const reopened = b.window("inkboat-pet");
  await b.waitUntil(() => !!reopened.state());
  expect(reopened.state()?.bounds.size.width).toBe(324);
  await b.press("设置");
  await b.press("桌宠");
  await b.press("id:petEnabled");
  await b.waitUntil(() => !reopened.state());
  expect(JSON.parse(b.storage()[key]).enabled).toBe(false);
  expect(b.storage()["library.v1"]).toBe(undefined);
  expect(b.requests().length).toBe(0);
});
test("窄窗可换伙伴，用系统关闭按钮隐藏，损坏的设置保留", async () => {
  const enabled = JSON.stringify({ ...petDefaults, enabled: true });
  const a = await open("../../App.tsx", {
    ...options,
    width: 510,
    height: 510,
    storage: { [key]: enabled },
  });
  await a.waitFor("尚未写入");
  const pet = a.window("inkboat-pet");
  await a.waitUntil(() => !!pet.state());
  await a.press("设置");
  await a.press("桌宠");
  await a.press("纸尾狐");
  expect(JSON.parse(a.storage()[key]).character).toBe("fox");
  await pet.pressClose();
  await a.waitUntil(() => !pet.state());
  expect(JSON.parse(a.storage()[key]).enabled).toBe(false);
  const b = await open("../../App.tsx", { ...options, storage: { [key]: "{" } });
  await b.waitFor("尚未写入");
  await b.press("设置");
  await b.press("桌宠");
  await b.waitFor("桌宠设置读取失败，已保留原设置并暂停桌宠。");
  expect(b.enabled("id:petEnabled")).toBe(false);
  expect(b.storage()[key]).toBe("{");
});
test("输入时优先码字，暂停后显示进度，达标可查看统计，专注模式仅提示错误", async () => {
  const a = await open("./PetProbe.tsx", options);
  await a.waitFor("idle");
  await a.press("输入");
  await a.waitFor("typing");
  expect(a.shows("id:petBubble")).toBe(false);
  await a.wait(2550);
  await a.waitFor("今日手写目标已完成 25%，继续慢慢写。");
  await a.press("手写");
  await a.waitFor("celebrate");
  await a.waitFor("今日手写目标已完成，辛苦啦！");
  await a.press("id:petBubble");
  await a.waitFor("码字统计");
  await a.press("采纳");
  await a.waitFor("今日AI目标已完成，辛苦啦！");
  await a.press("专注");
  expect(a.shows("id:petBubble")).toBe(false);
  await a.press("保存异常");
  await a.waitFor("error");
  await a.waitFor("当前保存遇到问题，请回到平台处理。");
  expect(a.requests().length).toBe(0);
});
test("右键菜单、任务完成、取消与失败的气泡不会触发任何网络请求", async () => {
  const a = await open("./PetProbe.tsx", options);
  await a.waitFor("idle");
  await a.press("id:petSprite");
  await a.waitFor("我在这里，陪你慢慢写。");
  await a.wait(2510);
  expect(a.shows("id:petBubble")).toBe(false);
  await a.rightClick("id:petSprite");
  await a.press("桌宠设置");
  await a.waitFor("桌宠");
  await a.press("完成");
  expect(a.shows("id:petBubble")).toBe(false);
  await a.press("执行");
  await a.waitFor("thinking");
  await a.press("取消");
  await a.waitFor("idle");
  await a.press("执行");
  await a.press("完成");
  await a.waitFor("celebrate");
  await a.wait(2900);
  await a.waitFor("idle");
  await a.press("执行");
  await a.press("完成");
  await a.waitFor("idle");
  await a.press("执行");
  await a.press("失败");
  await a.waitFor("error");
  await a.press("id:petBubble");
  await a.waitFor("AI 调用记录");
  await a.rightClick("id:petSprite");
  await a.press("隐藏桌宠");
  await a.waitFor("隐藏");
  expect(a.requests().length).toBe(0);
});
test("真实写作台只记录本日进度档位，桌宠偏好不保存正文", async () => {
  const data = initial();
  data.preferences.otherDaily = 20;
  const a = await open("../../App.tsx", {
    ...options,
    storage: {
      "library.v1": JSON.stringify(data),
      [key]: JSON.stringify({ ...petDefaults, enabled: true }),
    },
  });
  await a.waitFor("已保存");
  await a.press("进入写作模式");
  const writing = "我的私人原稿";
  await a.type("id:draft", writing);
  await a.waitUntil(
    () => JSON.parse(a.storage()[key]).milestones?.manual === 25,
  );
  expect(a.storage()[key].includes("私人原稿")).toBe(false);
  expect(a.value("id:draft")).toBe(writing);
});
