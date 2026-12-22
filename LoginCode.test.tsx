import { open, test, expect } from "nsh/test";
test("模拟登录码在深浅模式保持白色画布，刷新和出错时不泄露扫码原文", async () => {
  const app = await open("./LoginCodeProbe.tsx", {
    platform: "macos",
    width: 440,
    height: 512,
  });
  await app.waitFor("暂无登录二维码");
  for (const [scheme, label] of [
    ["light", "模拟二维码"],
    ["dark", "替换二维码"],
  ] as const) {
    await app.setColorScheme(scheme);
    await app.press(label);
    await app.waitFor("id:loginCode");
    const frame = app.layout("id:loginCode")!;
    expect(frame.width).toBe(212);
    expect(frame.height).toBe(212);
    expect(frame.clipped).toBe(false);
    expect(app.texts().some((x) => x.includes("offline"))).toBe(false);
  }
  await app.press("超长输入");
  await app.waitFor("扫码内容过长，请刷新二维码");
  expect(app.shows("id:loginCode")).toBe(false);
  await app.press("格式无效");
  await app.waitFor("扫码内容格式无效，请刷新二维码");
  expect(app.shows("id:loginCode")).toBe(false);
  await app.press("模拟二维码");
  await app.waitFor("id:loginCode");
  expect(app.requests().length).toBe(0);
  expect(Object.keys(app.storage()).length).toBe(0);
});
