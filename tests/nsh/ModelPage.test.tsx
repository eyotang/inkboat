import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import { modelProbe } from "../../src/core/modelProfiles";

const prefs = { platform: "macos" as const, width: 1216, height: 780 };
const profiles = "model.local.profiles.v1";
const native = "POST http://127.0.0.1:11434/api/generate";
const compatible = "POST http://127.0.0.1:11434/v1/chat/completions";
const response = { body: { done: true, response: "本地答复" } };
const compatibleResponse = {
  body: {
    choices: [{ message: { content: "兼容答复" }, finish_reason: "stop" }],
  },
};

test("模型管理宽窄窗保存本机参数，调试仅发送固定短句，重开继续用于正文生成", async () => {
  const manuscript = initial();
  manuscript.books[0].chapters[0].body = "正文里的小船";
  const raw = JSON.stringify(manuscript);
  const app = await open("../../App.tsx", {
    ...prefs,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: { [native]: response },
  });
  await app.waitFor("已保存");
  await app.press("模型管理");
  await app.press("id:models-more");
  await app.waitFor("默认模型");
  await app.press("添加模型");
  await app.type("id:profileName", "写作样例");
  await app.type("id:profileCode", "local");
  await app.type("id:profileContext", "4096");
  await app.type("id:profileOutput", "512");
  await app.type("id:profileTemperature", "0");
  await app.type("id:profileTopP", "0.6");
  await app.press("开启");
  await app.press("高级设置");
  await app.press("2 分钟");
  await app.setViewport(500, 475);
  expect(app.value("id:profileCode")).toBe("local");
  expect(app.requests().length).toBe(0);
  await app.press("测试连接");
  await app.wait(150);
  expect(
    app
      .texts()
      .some((t) => t.includes("测试成功 · 写作样例") && t.includes("本地答复")),
  ).toBe(true);
  expect(app.layout("id:modelNotice")!.y).toBe(16);
  const body = JSON.parse(app.requests()[0].body!);
  expect(body.prompt.includes("正文里的小船")).toBe(false);
  expect(body.prompt.includes(modelProbe)).toBe(true);
  expect(body.model).toBe("local");
  expect(body.think).toBe(true);
  expect(body.options.num_ctx).toBe(4096);
  expect(body.options.num_predict).toBe(512);
  expect(body.options.temperature).toBe(0);
  expect(body.options.top_p).toBe(0.6);
  await app.press("保存模型");
  await app.waitFor("模型已保存");
  expect(app.layout("id:modelNotice")!.y).toBe(16);
  expect(JSON.parse(app.storage()[profiles])[0].wait).toBe(120);
  await app.press("记住此模型");
  await app.waitFor("已在此设备记住模型名");
  expect(
    JSON.parse(app.storage()["library.v1"]).books[0].runs?.length || 0,
  ).toBe(0);
  const next = await open("../../App.tsx", {
    ...prefs,
    storage: app.storage(),
    network: { [native]: response },
  });
  await next.waitFor("已保存");
  await next.press("继续写作");
  await next.press("工具");
  await next.type("id:modelDraft", "测试草稿");
  expect(next.requests().length).toBe(0);
  await next.press("自定义");
  await next.waitFor("本地答复");
  const generated = JSON.parse(next.requests()[0].body!);
  expect(generated.options.num_predict).toBe(512);
  expect(generated.options.temperature).toBe(0);
  expect(generated.think).toBe(true);
});

test("OpenAI 兼容列表、场景、搜索和删除，不重复列出其他接口模型", async () => {
  const app = await open("../../App.tsx", {
    ...prefs,
    width: 570,
    height: 560,
    network: {
      "GET http://127.0.0.1:11434/v1/models": {
        body: { data: [{ id: "fixture" }, { id: "cloud-deny" }] },
      },
      [compatible]: compatibleResponse,
    },
  });
  await app.waitFor("尚未写入");
  await app.press("模型管理");
  await app.press("id:models-more");
  await app.press("添加模型");
  await app.press("OpenAI 兼容");
  await app.type("id:profileName", "兼容样例");
  await app.press("拉取");
  await app.waitFor("fixture");
  expect(app.shows("cloud-deny")).toBe(false);
  await app.press("fixture");
  await app.type("id:profileOutput", "256");
  await app.press("保存模型");
  await app.waitFor("模型已保存");
  expect(JSON.parse(app.storage()[profiles])[0].code).toBe("[v1] fixture");
  expect(app.requests().length).toBe(1);
  await app.press("作品简介");
  await app.press("id:scene-option-[v1] fixture");
  await app.waitFor("作品简介 · [v1] fixture 已记住");
  await app.press("测试");
  await app.wait(150);
  const body = JSON.parse(app.requests()[1].body!);
  expect(body.model).toBe("fixture");
  expect(body.max_tokens).toBe(256);
  expect(body.messages[0].content.includes(modelProbe)).toBe(true);
  await app.press("删除");
  await app.waitFor("请先解除默认或场景绑定，再删除模型。");
  await app.press("取消删除");
  await app.press("作品简介");
  await app.press("恢复跟随当前模型");
  await app.waitFor("作品简介 · 跟随当前模型 已清除");
  await app.press("编辑");
  await app.type("id:profileTemperature", "3");
  await app.press("保存修改");
  await app.waitFor("采样温度须在 0 到 2 之间");
  await app.clear("id:profileTemperature");
  await app.type("id:profileTemperature", "0.8");
  await app.press("保存修改");
  await app.waitFor("模型已保存");
  expect(JSON.parse(app.storage()[profiles])[0].parameters.temperature).toBe(
    0.8,
  );
  await app.type("id:modelSearch", "不存在");
  await app.waitFor("没有符合筛选条件的模型");
  await app.press("清空搜索");
  await app.press("禁用模型");
  await app.waitFor("OpenAI 兼容 · fixture · 已禁用");
  await app.press("启用");
  await app.waitFor("没有符合筛选条件的模型");
  await app.press("禁用");
  await app.press("删除");
  await app.press("确认删除模型");
  await app.waitFor("模型已删除");
  expect(app.storage()[profiles]).toBe("[]");
  expect(app.requests().length).toBe(2);
});

test("禁用配置对重开手输兼容前缀和空格变体均生效，异常数据只读且不发请求", async () => {
  const disabled = JSON.stringify([
    {
      code: "[v1] fixture",
      name: "兼容",
      wait: 300,
      enabled: false,
      parameters: {},
    },
  ]);
  for (const data of [disabled, "{"]) {
    const app = await open("../../App.tsx", {
      ...prefs,
      storage: { [profiles]: data },
      network: { [compatible]: compatibleResponse, [native]: response },
    });
    await app.waitFor("尚未写入");
    await app.press("模型管理");
    await app.press("id:models-more");
    await app.type("id:localModel", "[v1]   fixture");
    if (data === "{")
      await app.waitFor("模型列表读取失败，已保留原记录，请重新打开");
    else await app.waitFor("当前模型已禁用，请启用或切换模型。");
    await app.press("书架");
    await app.press("继续写作");
    await app.press("工具");
    await app.type("id:modelDraft", "禁止发送");
    await app.press("生成书名和章纲");
    await app.waitFor(
      "未能生成，请检查本机 Ollama、已下载的本地模型、输入及返回格式",
    );
    expect(app.requests().length).toBe(0);
    expect(app.storage()[profiles]).toBe(data);
  }
});

test("切换兼容接口与场景绑定后，作品简介优先使用场景温度并沿用模型输出上限", async () => {
  const a = await open("../../App.tsx", prefs);
  await a.waitFor("尚未写入");
  await a.press("模型管理");
  await a.press("id:models-more");
  await a.press("OpenAI 兼容");
  await a.type("id:localModel", "scene");
  expect(a.value("id:localModel")).toBe("[v1] scene");
  await a.press("添加模型");
  await a.type("id:profileOutput", "333");
  await a.type("id:profileTemperature", "0.2");
  await a.press("保存模型");
  await a.waitFor("模型已保存");
  await a.press("作品简介");
  await a.press("id:scene-option-[v1] scene");
  await a.waitFor("作品简介 · [v1] scene 已记住");
  await a.press("Ollama");
  expect(a.value("id:localModel")).toBe("scene");
  await a.press("记住此模型");
  await a.waitFor("已在此设备记住模型名");
  expect(a.storage()["model.local.remembered"]).toBe("scene");
  expect(a.requests().length).toBe(0);
  const b = await open("../../App.tsx", {
    ...prefs,
    storage: a.storage(),
    network: { [compatible]: compatibleResponse, [native]: response },
  });
  await b.waitFor("尚未写入");
  await b.press("创建新作品");
  await b.type("id:bookName", "山与海");
  await b.press("请选择作品分类");
  await b.press("都市高武");
  await b.press("生成");
  await b.waitFor("本机模型 · [v1] scene · 温度 0.95");
  expect(b.requests().length).toBe(0);
  await b.press("确认发送到本机模型");
  await b.waitFor("AI 已生成作品简介");
  expect(b.texts().includes("撤销")).toBe(false);
  expect(b.value("id:bookIntro")).toBe("兼容答复");
  const body = JSON.parse(b.requests()[0].body!);
  expect(body.temperature).toBe(0.95);
  expect(body.max_tokens).toBe(333);
});

test("测试取消或离开模型管理后，延迟返回不更新调试结果、不写入书稿", async () => {
  const app = await open("../../App.tsx", {
    ...prefs,
    network: {
      [native]: {
        body: '{"done":true,"response":',
        parts: [{ body: '"延迟回复"}', delay: 560 }],
      },
    },
  });
  await app.waitFor("尚未写入");
  await app.press("模型管理");
  await app.press("id:models-more");
  await app.type("id:localModel", "draft");
  await app.press("添加模型");
  await app.press("测试连接");
  await app.press("取消测试");
  await app.waitFor("测试已取消");
  await app.press("测试连接");
  await app.waitFor("取消测试");
  await app.press("书架");
  await app.wait(700);
  await app.press("模型管理");
  await app.press("id:models-more");
  await app.press("添加模型");
  expect(app.texts().some((t) => t.includes("延迟回复"))).toBe(false);
  expect(!!app.storage()[profiles]).toBe(false);
  expect(!!app.storage()["library.v1"]).toBe(false);
  expect(app.requests().length).toBe(2);
});

test("模型管理五种窗口及两种配色下功能栏、模型卡片和表格列不横向越界", async () => {
  const profile = {
    code: "fixture",
    name: "大纲样例",
    wait: 300,
    enabled: true,
    parameters: {},
  };
  const a = await open("../../App.tsx", {
    ...prefs,
    storage: { [profiles]: JSON.stringify([profile]) },
  });
  await a.waitFor("尚未写入");
  await a.press("模型管理");
  await a.press("id:models-more");
  await a.waitFor("大纲样例");
  for (const scheme of ["light", "dark"] as const) {
    await a.setColorScheme(scheme);
    for (const width of [500, 756, 850, 1100, 1216]) {
      await a.setViewport(width, width >= 1100 ? 780 : 475);
      const first = a.layout("id:slot-写作助手")!,
        second = a.layout("id:slot-工作流建书")!,
        third = a.layout("id:slot-写作对话")!;
      expect(first.x + first.width < second.x).toBe(true);
      if (width === 1216) expect(first.y).toBe(third.y);
      if (width === 500) expect(first.y < third.y).toBe(true);
      for (const target of [
        "id:slot-作品简介",
        "id:localModel",
        "清除默认模型",
        "id:modelSearch",
        "role:button[删除]",
        "role:button[编辑]",
        "禁用模型",
      ]) {
        const box = a.layout(target)!;
        expect(box.x >= 0 && box.x + box.width <= width && box.width > 28).toBe(
          true,
        );
      }
    }
  }
  expect(a.requests().length).toBe(0);
});
