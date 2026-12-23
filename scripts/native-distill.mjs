// From the project root: node scripts/native-distill.mjs
// Reuse the integration fixture with an in-memory transport in a disposable
// native project. Neither the application nor the test has network access.
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = mkdtempSync(resolve(root, ".tools/distill-native-"));
const guest = mkdtempSync(resolve(out, "isolated-"));
const home = resolve(guest, "home");
const entry = "Preview.test.tsx";
const screens = ["confirmation", "completed", "sample"];

function patch(original, match, replacement) {
  if (original.split(match).length !== 2)
    throw Error("Fixture marker missing: " + match);
  return original.replace(match, replacement);
}

try {
  for (const name of ["src", "assets", "vendor", "App.tsx"])
    cpSync(resolve(root, name), resolve(guest, name), { recursive: true });
  mkdirSync(home);
  const config = JSON.parse(readFileSync(resolve(root, "nsh.json"), "utf8"));
  config.id = "local.inkboat.distill.preview" + Date.now();
  config.capabilities = {
    application: true,
    windows: true,
    network: { hosts: [] },
    fs: config.capabilities.fs,
  };
  writeFileSync(resolve(guest, "nsh.json"), JSON.stringify(config));
  let src = readFileSync(
    resolve(root, "tests/nsh/DistillAgent.test.tsx"),
    "utf8",
  )
    .split("async function start(")[0]
    .replaceAll("../../src/", "./src/");
  src = patch(src, "width: 962, height: 700", "width: 1216, height: 920");
  src = patch(
    src,
    "ref.name =",
    'l.preferences.theme = "light"; l.books[0].name = "漫长的潮汐"; ref.name =',
  );
  const data = src.slice(src.indexOf("const chat ="));
  const start = readFileSync(
    resolve(root, "src/entry/start.tsx"),
    "utf8",
  ).replaceAll('"../', '"./src/');
  const transport = `
    import {toolChat} from "./src/services/toolChat";
    import {runLocal} from "./src/services/workflow";
    import {book,chapter,initial} from "./src/core/library";
    ${data}
    const steps = [catalog, request, {done:true,message:{role:"assistant",content:epilogue}}];
    async function simulated(url:string, options:{body:string}) {
      const route = "POST " + url;
      if (/作者私人草稿|未选章节禁止发送|附言禁止发送|未授权设定/.test(options.body))
        throw Error("Unexpected chapter");
      if (route === chat && steps.length && !options.body.includes("一阵急雨"))
        return {ok:true,json:async()=>steps.shift()};
      if (route === generate && steps.length === 1 && answers.length)
        return {ok:true,json:async()=>({done:true,response:answers.shift()})};
      throw Error("Unexpected request");
    }
  `;
  writeFileSync(
    resolve(guest, "App.tsx"),
    transport +
      patch(
        start,
        "...networkServices()",
        `...networkServices(),
      toolChat:(model,text,steps,signal)=>toolChat(model,text,steps,signal,simulated),
      runLocal:(model,idea,task)=>runLocal(model,idea,task,simulated),`,
      ) +
      "\nstart();\n",
  );
  writeFileSync(
    resolve(guest, entry),
    src +
      `
    test("蒸馏 · 合成书库与本机模拟响应",async()=>{
      const a=await open("./App.tsx",{...opts,storage:fixture(),network:{}});
      await a.waitFor("已保存");
      await a.press("模型管理");
      await a.press("id:models-more");
      await a.type("id:localModel","fixture");
      await a.press("书架");
      await a.press("Agent 写作");
      await a.type("id:studioQuestion","只用《山雨》第二章蒸馏雨夜远景技能。");
      await a.press("预览本书工具对话");
      await a.press("确认请求工具对话");
      await a.waitFor("本书工具 · 读取拆书资料");
      await a.press("确认回传本次结果");
      await a.waitFor("确认文风蒸馏范围");
      await a.wait(500);
      await a.screenshot("./confirmation.png");
      await a.press("开始蒸馏");
      await a.waitFor("查看任务");
      await a.press("查看任务");
      await a.waitFor("已添加至本书技能库");
      await a.wait(500);
      await a.screenshot("./completed.png");
      await a.press("收起任务");
      await a.press("技能");
      await a.press("查看文风样本 · " + skill);
      await a.waitFor("第2章《渡船》第 1–2 段 · s1");
      await a.wait(480);
      await a.screenshot("./sample.png");
      expect(a.requests().length).toBe(0);
      expect(a.texts().join("").includes("一阵急雨落在旧船窗上。")).toBe(true);
      expect(a.texts().join("").includes("模型伪造的样本")).toBe(false);
    });
  `,
  );
  const result = spawnSync(
    resolve(root, ".tools/nsh/bin/nsh"),
    ["test", "--target", "macos", entry],
    {
      cwd: guest,
      stdio: "inherit",
      env: { ...process.env, HOME: home, CFFIXED_USER_HOME: home },
    },
  );
  if (result.status !== 0) throw result.error ?? Error("Preview failed");
  for (const name of screens) {
    const image = name + ".png";
    renameSync(resolve(guest, image), resolve(out, image));
    console.log("Saved", resolve(out, image));
  }
} finally {
  rmSync(guest, { recursive: true, force: true });
}
