import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import { modelProbe, readProfiles } from "../../src/core/modelProfiles";
import { readImageSettings } from "../../src/core/imageModels";

const local = "http://127.0.0.1:11434",
  openai = "https://api.openai.com/v1";
const synthetic = "fake-temporary-dialog-key",
  privateText = "模型测试时不要传送这段稿件";
const textKey = "model.local.profiles.v1",
  imageKey = "model.image.profiles.v1";
const options = {
  width: 1512,
  height: 875,
  platform: "macos" as const,
  network: {
    "GET https://api.moonshot.cn/v1/models": {
      body: { data: [{ id: "kimi-k2.5" }, { id: "kimi-k2" }] },
    },
    "GET https://open.bigmodel.cn/api/paas/v4/models": {
      body: { data: [{ id: "glm-5" }, { id: "glm-4.7" }] },
    },
    ["GET " + local + "/api/tags"]: {
      body: {
        models: [
          { name: "local-fixture" },
          { name: "foreign", remote_host: "external" },
        ],
      },
    },
    ["GET " + local + "/v1/models"]: { body: { data: [{ id: "local-v1" }] } },
    ["POST " + local + "/api/generate"]: {
      body: {
        done: true,
        response: "本机已收到",
        prompt_eval_count: 4,
        eval_count: 3,
      },
    },
    ["POST " + local + "/v1/chat/completions"]: {
      body: '{"choices":[{"message":{"content":',
      parts: [{ body: '"旧配置晚到"},"finish_reason":"stop"}]}', delay: 600 }],
    },
    ["GET " + openai + "/models"]: {
      body: {
        data: [
          { id: "fixture-alt" },
          { id: "fixture-text" },
          { id: "fixture-text" },
          { id: synthetic },
          { id: "https://example.invalid" },
        ],
      },
    },
    ["POST " + openai + "/chat/completions"]: {
      body: {
        choices: [
          {
            message: { content: "仅限传输层 " + synthetic },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 12, completion_tokens: 3 },
      },
    },
  },
};
function seed(): Record<string, string> {
  const data = initial();
  data.books[0].chapters[0].body = privateText;
  const raw = JSON.stringify(data);
  return { "library.v1": raw, "library.v1.backup": raw };
}
async function start(storage = seed()) {
  const a = await open("../../App.tsx", { ...options, storage });
  await a.waitFor("已保存");
  await a.press("模型管理");
  await a.waitFor("id:models-add");
  return a;
}
type App = Awaited<ReturnType<typeof start>>;
const profiles = (a: App) => readProfiles(a.storage()[textKey] ?? null);
const images = (a: App) => readImageSettings(a.storage()[imageKey]);
function assertToast(a: App) {
  expect(a.count("id:modelNotice")).toBe(1);
  expect(a.shows("id:model-status")).toBe(false);
  expect(a.shows("请核对连接信息")).toBe(false);
  const box = a.layout("id:modelNotice")!;
  expect(box.y).toBe(16);
  expect(Math.abs(box.x + box.width / 2 - options.width / 2) < 1).toBe(true);
  expect(box.clipped).toBe(false);
}
async function add(a: App, button = "models-add") {
  await a.press("id:" + button);
  await a.waitFor("id:model-editor");
}
async function save(a: App, expected = "模型已保存。这是第一个可用的该用途模型，相关 AI 功能会自动使用它") {
  await a.press("id:model-save");
  await a.waitUntil(() => !a.shows("id:model-editor"));
  await a.waitFor(expected);
  assertToast(a);
}
async function fill(a: App, id: string, value: string) {
  const input = "id:model-" + id;
  if (a.value(input)) await a.clear(input);
  await a.type(input, value);
  expect(a.value(input)).toBe(value);
}
function privateProbe(a: App) {
  expect(a.shows("核对云端请求 · OpenAI")).toBe(false);
  expect(a.texts().join("").includes(synthetic)).toBe(false);
  expect(a.texts().join("").includes(privateText)).toBe(false);
  expect(JSON.stringify(a.storage()).includes(synthetic)).toBe(false);
}

test("模型页内配置六列供应商、选择预设、未授权地址和窄屏切换，取消不写配置", async () => {
  const a = await start();
  await add(a);
  const grid = a.layout("id:model-providers")!;
  expect(grid.x).toBe(a.layout("id:model-editor")!.x + 15);
  expect(a.shows("id:models-page")).toBe(true);
  expect(grid.width).toBe(1010);
  expect(grid.height).toBe(263);
  expect(a.layout("id:model-provider-local")!.x).toBe(grid.x);
  expect(a.shows("id:model-provider-kimi")).toBe(true);
  expect(a.layout("id:model-provider-openai")!.y).toBe(
    a.layout("id:model-provider-bigmodel")!.y,
  );
  expect(a.layout("id:model-name")!.y).toBe(a.layout("id:model-code")!.y);
  expect(a.value("id:model-url")).toBe(openai);
  await a.press("id:model-save");
  await a.waitFor("请填写模型代码");
  assertToast(a);
  await fill(a, "name", "合成文字");
  await fill(a, "key", synthetic);
  await a.press("id:model-provider-deepseek");
  expect(a.value("id:model-key")).toBe("");
  expect(a.value("id:model-url")).toBe("https://api.deepseek.com");
  expect(a.value("id:model-output")).toBe("32768");
  expect(a.value("id:model-context")).toBe("1000000");
  await a.press("id:model-provider-custom");
  expect(a.value("id:model-url")).toBe("https://api.deepseek.com");
  await fill(a, "url", "https://example.invalid/v1");
  await fill(a, "code", "no-contact");
  await a.press("id:model-retrieve");
  await a.waitFor("该地址不在已授权范围内，请选用供应商预设地址或本机接口");
  await a.press("id:model-test");
  await a.press("id:model-save");
  await a.setViewport(460, 510);
  expect(a.value("id:model-name")).toBe("合成文字");
  expect(a.layout("id:model-name")!.y < a.layout("id:model-code")!.y).toBe(
    true,
  );
  expect(a.layout("id:model-save")!.clipped).toBe(false);
  await a.press("id:model-close");
  expect(a.requests().length).toBe(0);
  expect(a.storage()[textKey]).toBe(undefined);
});
test("原生 Ollama 拉取、选择、附加参数与用量，保存和编辑保留配置，禁用后重启", async () => {
  const a = await start();
  await add(a);
  await a.press("id:model-provider-local");
  expect(a.value("id:model-url")).toBe(local + "/v1");
  await a.press("id:model-protocol");
  await a.press("Ollama 原生");
  await fill(a, "name", "本机模拟");
  await a.press("id:model-retrieve");
  await a.waitFor("local-fixture");
  expect(a.shows("foreign")).toBe(false);
  await a.press("local-fixture");
  expect(a.value("id:model-code")).toBe("local-fixture");
  await fill(a, "context", "4096");
  await fill(a, "output", "512");
  await fill(a, "extra", '{"top_k":40}');
  await a.press("id:model-advanced");
  await fill(a, "temperature", "0.6");
  await fill(a, "topP", "0.8");
  await a.press("id:model-wait");
  await a.press("10 分钟");
  await a.press("id:model-test");
  await a.waitFor("模型已返回有效回复，测试成功");
  assertToast(a);
  await a.waitFor("模型回复：本机已收到");
  expect(a.requests().length).toBe(2);
  const payload = JSON.parse(a.requests()[1].body!);
  expect(payload.prompt.includes(modelProbe)).toBe(true);
  expect(payload.prompt.includes(privateText)).toBe(false);
  expect(payload.options.num_ctx).toBe(4096);
  expect(payload.options.num_predict).toBe(512);
  expect(payload.options.temperature).toBe(0.6);
  expect(payload.options.top_p).toBe(0.8);
  expect(payload.options.top_k).toBe(40);
  expect(payload.think).toBe(false);
  await save(a);
  expect(profiles(a)[0].wait).toBe(600);
  await a.waitFor("已通过");
  await add(a, "models-edit-text-0");
  expect(a.value("id:model-extra")).toBe('{"top_k":40}');
  await a.press("id:model-enabled");
  await fill(a, "name", "保存过的本机");
  await save(a, "模型已更新");
  await a.waitFor("未测试");
  const b = await start(a.storage());
  await add(b, "models-edit-text-0");
  expect(b.value("id:model-name")).toBe("保存过的本机");
  expect(b.accessibility("id:model-enabled")?.selected).toBe(false);
  expect(b.value("id:model-url")).toBe(local);
  expect(profiles(b)[0].parameters.temperature).toBe(0.6);
  expect(b.requests().length).toBe(0);
});
test("云端拉取和测试留在页内，密钥、模型回显和正文不进入数据交换", async () => {
  const a = await start();
  await add(a);
  await fill(a, "name", "云端模拟");
  await fill(a, "key", synthetic);
  await a.press("id:model-retrieve");
  privateProbe(a);
  await a.waitFor("fixture-text");
  assertToast(a);
  await a.press("fixture-text");
  expect(a.value("id:model-code")).toBe("fixture-text");
  expect(a.requests()[0].method).toBe("GET");
  expect(a.requests()[0].headers.authorization).toBe("Bearer " + synthetic);
  await a.press("id:model-test");
  privateProbe(a);
  await a.waitFor("模型已返回有效回复，测试成功");
  assertToast(a);
  expect(a.requests()[1].headers.authorization).toBe("Bearer " + synthetic);
  expect(a.requests()[1].body!.includes(privateText)).toBe(false);
  expect(a.requests()[1].body!.includes(synthetic)).toBe(false);
  expect(a.texts().join("").includes("仅限传输层")).toBe(false);
  await save(a);
  expect(JSON.stringify(a.storage()).includes(synthetic)).toBe(false);
  expect(profiles(a)[0].code).toBe("[远程:openai] fixture-text");
  await a.press("id:models-test-text-0");
  await a.waitFor("已通过");
  privateProbe(a);
  await add(a, "models-edit-text-0");
  await a.waitFor("忘记密钥");
  await a.press("忘记密钥");
  await a.press("id:model-test");
  await a.waitFor("请填写 API Key 后重试");
  assertToast(a);
  expect(a.count("text:请填写 API Key 后重试")).toBe(1);
  expect(a.shows("id:model-test-details")).toBe(false);
  privateProbe(a);
  expect(a.requests().length).toBe(3);
  const b = await start(a.storage());
  await b.press("id:models-test-text-0");
  await b.waitFor("缺少密钥");
  assertToast(b);
  privateProbe(b);
  await b.press("id:models-refresh");
  await b.waitFor("模型列表已刷新");
  expect(b.shows("缺少密钥")).toBe(false);
  privateProbe(b);
  await add(b, "models-edit-text-0");
  expect(b.shows("忘记密钥")).toBe(false);
  expect(b.value("id:model-key")).toBe("");
  await b.press("id:model-test");
  await b.waitFor("请填写 API Key 后重试");
  privateProbe(b);
  expect(b.requests().length).toBe(0);
});
test("图像模型拉取与测试仅查列表，保存后编辑可禁用", async () => {
  const a = await start();
  await add(a, "models-add-image_generation");
  expect(a.shows("id:model-extra")).toBe(false);
  await fill(a, "name", "合成图像");
  await fill(a, "key", synthetic);
  await a.press("id:model-retrieve");
  privateProbe(a);
  await a.waitFor("fixture-alt");
  await a.press("fixture-alt");
  await a.press("id:model-test");
  privateProbe(a);
  await a.waitFor("模型列表可访问，已找到此模型。尚未验证生图，本次未生成图片");
  assertToast(a);
  expect(a.requests().length).toBe(2);
  for (const req of a.requests()) {
    expect(req.method).toBe("GET");
    expect(req.url).toBe(openai + "/models");
    expect(req.headers.authorization).toBe("Bearer " + synthetic);
  }
  await save(a);
  expect(
    images(a).profiles.some((p) => p.code === "[远程:openai] fixture-alt"),
  ).toBe(true);
  await a.waitFor("已通过");
  expect(JSON.stringify(a.storage()).includes(synthetic)).toBe(false);
  await add(a, "models-edit-image-0");
  await a.press("id:model-enabled");
  await save(a, "模型已更新");
  expect(
    images(a).profiles.find((p) => p.code === "[远程:openai] fixture-alt")
      ?.enabled,
  ).toBe(false);
});
test("兼容接口编辑时中止上次测试，迟到答复不更新状态，非法额外参数不提交", async () => {
  const a = await start();
  await add(a);
  await a.press("id:model-provider-local");
  await fill(a, "name", "兼容测试");
  await a.press("id:model-retrieve");
  await a.waitFor("local-v1");
  await a.press("local-v1");
  await a.press("id:model-test");
  await a.waitFor("等待模型回复");
  await a.press("id:model-cancel");
  await a.waitFor("已取消测试");
  assertToast(a);
  await a.press("id:model-test");
  await a.waitFor("等待模型回复");
  await a.press("id:model-provider-claude");
  await a.wait(760);
  expect(a.shows("模型已返回有效回复，测试成功")).toBe(false);
  expect(a.shows("id:model-test-details")).toBe(false);
  await a.waitFor("配置已修改，旧测试已取消");
  assertToast(a);
  await fill(a, "extra", '{"headers":{"Authorization":"blocked"}}');
  await a.press("id:model-save");
  await a.waitFor("额外请求参数含禁用字段、超限值或当前接口不支持的选项");
  assertToast(a);
  expect(a.storage()[textKey]).toBe(undefined);
  expect(a.requests().every((r) => r.url.startsWith(local + "/"))).toBe(true);
});
test("选用图像场景后可添加并改名 SD WebUI，无须密钥和图片请求", async () => {
  const a = await start();
  await add(a);
  await a.press("id:model-scene");
  await a.press("图像生成（封面）");
  await a.press("id:model-provider-local");
  await a.press("id:model-protocol");
  await a.press("SD WebUI");
  expect(a.value("id:model-code")).toBe("sd-webui");
  expect(a.enabled("id:model-test")).toBe(false);
  await fill(a, "name", "合成 SD");
  await save(a);
  await add(a, "models-edit-image-0");
  expect(a.value("id:model-name")).toBe("合成 SD");
  await fill(a, "name", "合成 SD 更新");
  await save(a, "模型已更新");
  expect(images(a).profiles.find((p) => p.code === "sd-webui")?.name).toBe(
    "合成 SD 更新",
  );
  expect(a.requests().length).toBe(0);
});

test("模型名和额外参数可连续键入，编辑文字不能跨用途覆盖，重复保存有提示", async () => {
  const a = await start();
  await add(a);
  await a.press("id:model-provider-custom");
  await fill(a, "url", local + "/v1");
  await fill(a, "name", "名称输入完整");
  await fill(a, "code", "compatible-123");
  await fill(a, "extra", '{"chat_template_kwargs":{"enable_thinking":false}}');
  await save(a);
  expect(profiles(a)[0].code).toBe("[v1] compatible-123");
  await add(a, "models-edit-text-0");
  expect(a.enabled("id:model-scene")).toBe(false);
  expect(a.value("id:model-extra")).toBe(
    '{"chat_template_kwargs":{"enable_thinking":false}}',
  );
  await a.press("id:model-x");
  await add(a);
  await a.press("id:model-provider-local");
  await fill(a, "name", "不覆盖已有名称");
  await fill(a, "code", "compatible-123");
  await a.press("id:model-save");
  await a.waitFor("该接口已有同名模型代码，请编辑已有记录");
  expect(profiles(a).length).toBe(1);
  expect(profiles(a)[0].name).toBe("名称输入完整");
  await fill(a, "code", "compatible-456");
  await save(a, "模型已保存，已加入列表。要让某个功能用它，在上方「默认模型」里选");
  expect(profiles(a).length).toBe(2);
  expect(a.requests().length).toBe(0);
});

test("Escape 先收起选项，再返回模型列表", async () => {
  const a = await start();
  await add(a);
  await fill(a, "name", "测试关闭");
  await fill(a, "key", synthetic);
  await a.press("id:model-scene");
  await a.waitFor("图像生成（封面）");
  await a.keyboard.press("escape");
  expect(a.shows("id:model-editor")).toBe(true);
  await fill(a, "name", "模型名");
  await a.keyboard.press("escape");
  await a.waitUntil(() => !a.shows("id:model-editor"));
  await add(a);
  expect(a.value("id:model-name")).toBe("");
  expect(a.value("id:model-key")).toBe("");
  expect(a.requests().length).toBe(0);
  expect(JSON.stringify(a.storage()).includes(synthetic)).toBe(false);
});

test("只填 API Key 保存整个供应商，所有用途和 Agent 都能选择非默认模型 ID", async () => {
  const a = await start();
  await add(a);
  await fill(a, "name", "我的连接");
  await fill(a, "key", synthetic);
  await save(a);
  expect(profiles(a).length).toBe(1);
  expect(profiles(a)[0].code).toBe("[远程:openai] fixture-alt");
  expect(a.requests().length).toBe(1);
  privateProbe(a);
  for (const slot of [
    "text_assist", "workflow_book", "agent_writer", "agent_critic",
    "agent_indexer", "background", "weixin", "image_generation", "agent_planner",
  ]) {
    await a.press("id:models-default-" + slot);
    await a.waitFor("fixture-text");
    expect(a.shows("我的连接 · 自定义")).toBe(false);
    await a.press("id:models-option-" + slot + "-[远程:openai] fixture-text");
    await a.waitFor("默认模型已更新");
  }
  expect(a.storage()["model.local.scene.agent_planner"]).toBe("[远程:openai] fixture-text");
  expect(JSON.parse(a.storage()[imageKey]).selected).toBe("[远程:openai] fixture-text");
  await a.press("id:rail-Agent 写作");
  await a.waitFor("fixture-text");
  await a.press("切换对话模型");
  await a.waitFor("id:agent-option-[远程:openai] fixture-alt");
  await a.press("id:agent-option-[远程:openai] fixture-alt");
  await a.waitFor("fixture-alt");
  expect(a.requests().length).toBe(1);
  privateProbe(a);
});

test("手填默认 ID 仍拉取列表，Agent 选用其他 ID 经确认发送到同一供应商", async () => {
  const a = await start();
  await add(a);
  await fill(a, "name", "工作账号");
  await fill(a, "code", "fixture-alt");
  await fill(a, "key", synthetic);
  await save(a);
  await a.press("id:rail-Agent 写作");
  await a.press("切换对话模型");
  await a.press("id:agent-option-[远程:openai] fixture-text");
  await a.type("id:studioQuestion", "写一句合成示例");
  await a.press("预览本书工具对话");
  await a.press("确认请求工具对话");
  await a.waitFor("核对云端请求 · OpenAI");
  expect(a.requests().length).toBe(1);
  await a.press("确认发送这一次");
  await a.waitUntil(() => a.requests().length === 2);
  const sent = a.requests()[1];
  expect(sent.url).toBe(openai + "/chat/completions");
  expect(sent.headers.authorization).toBe("Bearer " + synthetic);
  expect(JSON.parse(sent.body!).model).toBe("fixture-text");
});

test("刷新时更新供应商模型目录，接口异常保留上次结果", async () => {
  let ids = ["first", "second"];
  const a = await open("../../App.tsx", {
    ...options,
    storage: seed(),
    network: {
      ["GET " + openai + "/models"]: () => ({
        body: ids.length ? { data: ids.map((id) => ({ id })) } : { error: "offline" },
      }),
    },
  });
  await a.waitFor("已保存");
  await a.press("模型管理");
  await add(a);
  await fill(a, "key", synthetic);
  await save(a);
  ids = ["first", "third"];
  await a.press("id:models-refresh");
  await a.waitFor("模型列表已刷新");
  await a.press("id:models-default-workflow_book");
  await a.waitFor("third");
  expect(a.shows("second")).toBe(false);
  await a.keyboard.press("escape");
  ids = [];
  await a.press("id:models-refresh");
  await a.waitFor("部分供应商拉取失败，已保留上次的模型列表");
  await a.press("id:models-default-workflow_book");
  await a.waitFor("third");
  expect(a.requests().length).toBe(3);
  privateProbe(a);
});

test("拆书复用供应商目录密钥，确认一批只发送所选章节，逐章更新进度", async () => {
  const data = initial();
  const book = data.books[0];
  delete data.starterId;
  book.chapters = ["灯塔", "夜航"].map((title,i) => ({
    ...book.chapters[0], title, body: "合成的第" + (i + 1) + "章正文",
  }));
  const code = "[远程:openai] fixture-text";
  const a = await open("../../App.tsx", {
    ...options, storage: { "library.v1": JSON.stringify(data) },
    network: {
      ...options.network,
      ["POST " + openai + "/chat/completions"]: () => {
        const body = JSON.stringify({ choices: [{ message: { content: JSON.stringify({summary:"章节概览"}) }, finish_reason:"stop" }] });
        return { body: body.slice(0,2), parts: [{body:body.slice(2), delay:750}] };
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("模型管理");
  await a.waitFor("id:models-add");
  await add(a);
  await fill(a, "name", "我的连接");
  await fill(a, "key", synthetic);
  await save(a);
  await a.press("id:rail-竞品拆书");
  await a.press("进入拆解工作台");
  await a.press("切换拆书模型");
  await a.press("id:study-option-" + code);
  await a.press("id:studyBatch");
  await a.waitFor("确认拆解");
  expect(a.shows("查看完整指令")).toBe(false);
  await a.press("取消");
  expect(a.requests().length).toBe(1);
  await a.press("id:studyBatch");
  await a.press("确认拆解");
  await a.waitFor("正在生成 1 / 2");
  expect(a.shows("id:remoteKey")).toBe(false);
  await a.waitFor("1 / 2 章 · 50%");
  await a.waitFor("2 / 2 章 · 100%");
  expect(a.requests().length).toBe(3);
  for (const request of a.requests().slice(1)) {
    expect(JSON.parse(request.body!).model).toBe("fixture-text");
    expect(request.body!.includes(synthetic)).toBe(false);
    expect(request.body!.includes("approval")).toBe(false);
  }
});

test("智谱 GLM 与 Kimi 读取各自的模型，切换时清除旧密钥", async () => {
  const a = await start();
  await add(a);
  for (const [provider, base, model] of [
    ["bigmodel", "https://open.bigmodel.cn/api/paas/v4", "glm-5"],
    ["kimi", "https://api.moonshot.cn/v1", "kimi-k2.5"],
  ]) {
    await a.press("id:model-provider-" + provider);
    expect(a.value("id:model-url")).toBe(base);
    expect(a.value("id:model-key")).toBe("");
    await fill(a, "key", synthetic + provider);
    await a.press("id:model-retrieve");
    await a.waitFor(model);
    await a.press(model);
    expect(a.value("id:model-code")).toBe(model);
    expect(a.requests().at(-1)!.headers.authorization).toBe("Bearer " + synthetic + provider);
  }
  expect(a.requests().length).toBe(2);
});
