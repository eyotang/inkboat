import { open, test, expect } from "nsh/test";
test("听书选项、停笔倒计时重开，重新输入取消警告", async () => {
  const app = await open("../../App.tsx", {
    platform: "macos",
    width: 1100,
    height: 900,
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.press("工具");
  await app.press("停笔 10 秒");
  await app.press("粤语");
  await app.press("语速 140");
  await app.press("从头朗读本章");
  await app.waitFor("本章暂无正文");
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", {
    platform: "macos",
    width: 1100,
    height: 900,
    storage: app.storage(),
    clock: {},
  });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("工具");
  await next.waitFor("听书 · macOS 本地语音 · Sinji · 140");
  await next.press("工具");
  await next.type("id:draft", "初");
  await next.wait(10200);
  expect(next.shows("id:challengeWarning")).toBe(true);
  await next.type("id:draft", "晴");
  expect(next.shows("id:challengeWarning")).toBe(false);
  await next.wait(13200);
  await next.waitFor("id:challengeReminder");
  expect(next.value("id:draft")).toBe("初晴");
  await next.press("id:challengeLayer");
  expect(next.shows("id:challengeLayer")).toBe(false);
  await next.press("工具");
  await next.press("关闭挑战");
  await next.press("工具");
  await next.type("id:draft", "雪");
  await next.wait(13200);
  expect(next.shows("id:challengeReminder")).toBe(false);
});
