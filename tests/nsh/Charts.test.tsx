import { open, test, expect } from "nsh/test";
test("榜单解读仅发送确认的公开数据，换页作废，重启保留历史用量", async () => {
  const app = await open("../../App.tsx", {
    platform: "macos",
    width: 1100,
    height: 900,
    network: {
      "GET https://www.qimao.com/*": {
        body: JSON.stringify({
          data: {
            table_data: [
              {
                book_id: 1,
                title: "孤帆",
                author: "作者甲",
                category2_name: "历史",
                number: 12,
              },
            ],
          },
        }),
      },
      "POST http://127.0.0.1:11434/api/generate": {
        body: JSON.stringify({
          done: true,
          response: "样本有限",
          prompt_eval_count: 18,
          eval_count: 5,
        }),
      },
    },
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "私密正文");
  await app.press("工具");
  await app.type("id:localModel", "fixture");
  await app.type("id:modelDraft", "私密草稿");
  await app.press("读取女频");
  await app.waitFor("预览本页解读数据");
  await app.press("预览本页解读数据");
  await app.press("下一页");
  await app.waitFor("预览本页解读数据");
  expect(app.shows("确认本机解读")).toBe(false);
  await app.press("预览本页解读数据");
  await app.press("取消解读");
  expect(app.requests().length).toBe(2);
  await app.press("预览本页解读数据");
  await app.press("确认本机解读");
  await app.waitFor("样本有限");
  expect(app.requests().length).toBe(3);
  const body = app.requests()[2].body ?? "";
  expect(
    body.includes("孤帆") &&
      body.includes("第 2 页") &&
      !body.includes("私密") &&
      !body.includes("作者甲"),
  ).toBe(true);
  expect(app.value("id:modelDraft")).toBe("私密草稿");
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", {
    platform: "macos",
    width: 1100,
    height: 900,
    storage: app.storage(),
  });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.value("id:draft")).toBe("私密正文");
  await next.press("工具");
  await next.waitFor("本书工作流历史 · 输入 / 输出 token 合计 18 / 5");
  expect(next.requests().length).toBe(0);
});
test("菜单隐藏重开后可恢复，快捷润色只预览选区", async () => {
  const opts = { platform: "macos" as const, width: 1100, height: 900 };
  const app = await open("../../App.tsx", opts);
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "云散雨停");
  await app.press("工具");
  await app.press("隐藏替换入口");
  await app.press("关闭快捷润色");
  await app.press("开启快捷润色");
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", { ...opts, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.shows("替换")).toBe(false);
  await next.press("工具");
  await next.press("显示替换入口");
  await next.press("工具");
  await next.press("替换");
  await next.type("id:find", "雨停");
  await next.press("下一个匹配");
  expect(next.shows("清除选择")).toBe(false);
  await next.keyboard.press("right");
  await next.keyboard.press("shift+left");
  await next.keyboard.press("shift+left");
  await next.press("润色选区 · 先预览");
  expect(next.value("id:modelDraft")).toBe("雨停");
  expect(next.requests().length).toBe(0);
});
for (const fail of [false, true])
  test(
    "五页榜单汇总" + (fail ? "缺页不发布" : "按书去重并可预览"),
    async () => {
      let i = 0;
      const app = await open("../../App.tsx", {
        platform: "macos",
        width: 1100,
        height: 900,
        network: {
          "POST http://127.0.0.1:11434/api/generate": {
            body: { done: true, response: "仅限样本" },
          },
          "GET https://www.qimao.com/*": () => {
            i++;
            if (fail && i === 3) return { error: "offline" };
            return {
              body: {
                data: {
                  table_data: [
                    {
                      book_id: Math.max(2, i),
                      title: "合成" + i,
                      author: "甲",
                      category2_name: "奇幻",
                      number: i,
                    },
                  ],
                },
              },
            };
          },
        },
      });
      await app.waitFor("尚未写入");
      await app.press("继续写作");
      await app.press("工具");
      await app.type("id:localModel", "fixture");
      await app.type("id:modelDraft", "私密草稿");
      await app.press("读取当前榜前五页并对比历史");
      if (fail) {
        await app.waitFor(
          "汇总未完成，请核对网络和历史缓存；没有写入不完整样本",
        );
        expect(app.shows("汇总 CSV")).toBe(false);
        expect(app.requests().length).toBe(3);
      } else {
        await app.waitFor("预览汇总解读数据");
        await app.waitFor("无文件目录，CSV 导出不可用");
        await app.press("预览汇总解读数据");
        expect(app.requests().length).toBe(5);
        expect(app.shows("确认本机解读")).toBe(true);
        await app.press("确认本机解读");
        await app.waitFor("仅限样本");
        const prompt = JSON.parse(app.requests()[5].body!).prompt;
        console.log("确认请求", prompt);
        expect(prompt.includes("仅根据本次样本")).toBe(true);
        expect(prompt.includes("私密草稿") || prompt.includes("甲")).toBe(
          false,
        );
        await app.press("预览汇总解读数据");
        await app.press("读取女频");
        expect(app.shows("确认本机解读")).toBe(false);
      }
    },
  );
