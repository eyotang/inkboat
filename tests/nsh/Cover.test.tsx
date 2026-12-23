import { open, test, expect } from "nsh/test";
const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
test("封面仅发手填描述，无界面宿主不能解码时保护原稿", async () => {
  let i = 0;
  const app = await open("../../App.tsx", {
    platform: "macos",
    width: 1100,
    height: 900,
    network: {
      "POST http://127.0.0.1:7860/sdapi/v1/txt2img": () => ({
        body: { images: [++i === 2 ? "bad" : png] },
      }),
    },
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "私密正文");
  await app.press("书架");
  await app.press("管理书架");
  await app.press("本机 AI 封面");
  await app.type("id:coverPrompt", "海景");
  expect(app.requests().length).toBe(0);
  await app.press("确认本机生成封面");
  await app.waitFor("生成失败，请检查本机接口或图片格式和大小");
  expect(JSON.parse(app.storage()["library.v1"]).books[0].coverOverride).toBe(
    null,
  );
  expect(app.requests()[0].body!.includes("私密")).toBe(false);
  expect(JSON.parse(app.requests()[0].body!).prompt).toBe("海景");
  expect(app.shows("应用预览封面")).toBe(false);
  expect(app.requests().length).toBe(1);
});
