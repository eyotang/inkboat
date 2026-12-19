import { open, test, expect } from "nsh/test";
test("读取本机模型不带正文、过滤云端条目、记住及清除默认项、选区带入对话不自动发送", async () => {
  const opts = { platform: "macos" as const, width: 1100, height: 900 };
  const app = await open("./App.tsx", {
    ...opts,
    network: {
      "GET http://127.0.0.1:11434/api/tags": {
        body: {
          models: [
            { name: "fixture" },
            { name: "fixture" },
            { name: "xx-cloud" },
            { name: "remote", remote_host: "example" },
          ],
        },
      },
    },
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "合成稿");
  await app.keyboard.press("mod+l");
  await app.press("带入模型草稿预览对话");
  expect(app.value("id:studioQuestion")).toBe("合成稿");
  expect(app.requests().length).toBe(0);
  await app.press("读取本机模型");
  await app.waitFor("fixture");
  expect(app.requests().length).toBe(1);
  expect(app.requests()[0].body || "").toBe("");
  expect(app.shows("remote") || app.shows("xx-cloud")).toBe(false);
  await app.press("fixture");
  await app.press("记住此模型");
  await app.waitFor("已在此设备记住模型名");
  await app.waitFor("已保存");
  const next = await open("./App.tsx", { ...opts, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("工具");
  expect(next.value("id:localModel")).toBe("fixture");
  expect(next.requests().length).toBe(0);
  await next.press("清除默认模型");
  await next.waitFor("已清除默认模型");
  expect(!!next.storage()["model.local.remembered"]).toBe(false);
});
