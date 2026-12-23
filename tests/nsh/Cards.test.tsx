import { open, test, expect } from "nsh/test";
test("独立卡片、废稿、检索、填入模型前预览和重开", async () => {
  const app = await open("../../App.tsx", {
    platform: "macos",
    width: 1100,
    height: 900,
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "正文未改");
  await app.press("工具");
  await app.press("参考与素材");
  await app.press("角色卡");
  await app.press("新建卡片");
  await app.type("id:cardTitle", "船长");
  await app.type("id:cardContent", "擅长航海");
  await app.press("移至废稿");
  await app.press("查看废稿");
  await app.press("船长");
  await app.press("恢复卡片");
  await app.press("提示词卡");
  await app.press("新建卡片");
  await app.type("id:cardContent", "听风声");
  await app.press("填入模型草稿");
  expect(app.value("id:modelDraft")).toBe("听风声");
  await app.press("收起模型草稿");
  await app.waitFor("已保存");
  const next = await open("../../App.tsx", {
    platform: "macos",
    width: 1100,
    height: 900,
    storage: app.storage(),
  });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("工具");
  await next.press("参考与素材");
  await next.press("角色卡");
  await next.type("id:cardQuery", "航海");
  await next.press("船长");
  expect(next.value("id:cardContent")).toBe("擅长航海");
  expect(next.value("id:draft")).toBe("正文未改");
});
test("模型草稿快捷键只填草稿，另可打开词库", async () => {
  const app = await open("../../App.tsx", {
    platform: "macos",
    width: 1150,
    height: 900,
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "合成对话");
  await app.keyboard.press("mod+shift+/");
  await app.waitFor("收起模型草稿");
  expect(app.value("id:modelDraft")).toBe("合成对话");
  await app.press("收起模型草稿");
  await app.type("id:draft", "");
  await app.keyboard.press("mod+shift+l");
  await app.waitFor("id:wordPickerSearch");
});
test("补全预览不自动外发、分片到达、Tab 单次采纳及重启", async () => {
  const app = await open("../../App.tsx", {
    platform: "macos",
    width: 1100,
    height: 900,
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: '{"response":"海","done":false}\n',
        parts: [
          {
            body: '{"response":"风","done":true,"eval_count":2}\n',
            delay: 400,
          },
        ],
      },
    },
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "合成");
  await app.keyboard.press("mod+shift+/");
  await app.waitFor("收起模型草稿");
  expect(app.requests().length).toBe(0);
  await app.type("id:localModel", "fixture");
  await app.press("生成流式续写");
  await app.waitFor("海");
  expect(app.value("id:draft")).toBe("合成");
  await app.waitFor("Tab 采纳续写");
  await app.keyboard.press("tab");
  await app.waitFor("已保存");
  expect(app.value("id:draft")).toBe("合成海风");
  expect(app.requests().length).toBe(1);
  const saved = JSON.parse(app.storage()["library.v1"]).books[0];
  expect(saved.runs[0].applied).toBe(true);
  expect(saved.runs[0].outputTokens).toBe(2);
  expect(saved.chapters[0].history[0]).toBe("合成");
  const next = await open("../../App.tsx", { width: 1150, storage: app.storage() });
  await next.waitFor("已保存");
  await next.press("继续写作");
  expect(next.value("id:draft")).toBe("合成海风");
});
test("划选末字后快捷键只填选区，切换作品模型输入隔离", async () => {
  const app = await open("../../App.tsx", {
    platform: "macos",
    width: 1100,
    height: 920,
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "晨风");
  await app.press("替换");
  await app.type("id:find", "风");
  await app.press("下一个匹配");
  await app.keyboard.press("mod+shift+/");
  await app.waitFor("收起模型草稿");
  expect(app.value("id:modelDraft")).toBe("风");
  await app.press("书架");
  await app.press("新建作品");
  await app.press("工具");
  expect(app.value("id:modelDraft")).toBe("");
  expect(app.requests().length).toBe(0);
});
test("润色只替换第二处，保留版本，可还原原文", async () => {
  const app = await open("../../App.tsx", {
    width: 1100,
    height: 950,
    platform: "macos",
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done:true,response: "暮色" },
      },
    },
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "晚风，晚风");
  await app.press("替换");
  await app.type("id:find", "晚风");
  await app.press("下一个匹配");
  await app.keyboard.press("mod+shift+/");
  expect(app.value("id:modelDraft")).toBe("晚风");
  await app.type("id:localModel", "fixture");
  await app.press("润色");
  await app.waitFor("替换原选区");
  expect(app.value("id:draft")).toBe("晚风，晚风");
  await app.press("替换原选区");
  expect(app.value("id:draft")).toBe("晚风，暮色");
  await app.press("历史");
  await app.press("恢复上版");
  await app.press("确认恢复");
  expect(app.value("id:draft")).toBe("晚风，晚风");
});
test("流式中断或取消后原文不变、无半条历史", async () => {
  const app = await open("../../App.tsx", {
    width: 1100,
    height: 950,
    platform: "macos",
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: '{"response":"残片","done":false}\n',
        open: true,
      },
    },
  });
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.type("id:draft", "原稿");
  await app.keyboard.press("mod+shift+/");
  await app.type("id:localModel", "fixture");
  await app.press("生成流式续写");
  await app.waitFor("残片");
  await app.press("停止续写");
  await app.waitFor("生成流式续写");
  await app.waitFor("已保存");
  expect(app.value("id:draft")).toBe("原稿");
  expect(JSON.parse(app.storage()["library.v1"]).books[0].runs.length).toBe(0);
});
