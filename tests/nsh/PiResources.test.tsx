import { test, open, expect } from "nsh/test";
import { initial, book } from "../../src/core/library";
import { emptyResource, resourceFormat } from "../../src/core/piResources";
const opts = {
  platform: "macos" as const,
  width: 1216,
  height: 780,
  clock: {},
};
const key = "pi.resources.v1";
function sample() {
  const r = emptyResource();
  return {
    ...r,
    id: "demo-id",
    title: "风暴开场",
    problem: "如何开篇",
    aliases: ["序幕"],
    tags: ["张力"],
    content: "演示片段",
    source: { ...r.source, title: "作者自写", rightsNote: "用于练习" },
  };
}
function storage() {
  const lib = initial();
  lib.books[0].cards.push(
    { kind: "角色", title: "掌柜", content: "门厅", removed: false },
    {
      kind: "设定",
      title: "已隔离卡",
      content: "未核对旧资料",
      removed: false,
      referenceId: 3,
    },
    { kind: "参考", title: "移除卡", content: "移除的说明", removed: true },
  );
  lib.books.push({ ...book(2), localBookId: 2 });
  const raw = JSON.stringify(lib);
  return { "library.v1": raw, "library.v1.backup": raw };
}
async function page(saved: Record<string, string> = storage()) {
  const a = await open("../../App.tsx", { ...opts, storage: saved });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.press("写作资源");
  await a.waitFor("新增资源");
  return a;
}
function packet(a: Awaited<ReturnType<typeof page>>, resources: unknown[]) {
  a.onPick(() => [
    {
      name: "写作资源.json",
      data: new TextEncoder().encode(
        JSON.stringify({ format: resourceFormat, resources }),
      ),
    },
  ]);
}
test("新增作者私有资源、按标签检索、引用并在停用时撤销对话预览", async () => {
  const a = await page();
  expect(a.shows("已隔离卡")).toBe(false);
  expect(a.shows("移除卡")).toBe(false);
  await a.press("掌柜");
  await a.press("新增资源");
  for (const [k, v] of [
    ["title", "海边案例"],
    ["problem", "如何开篇"],
    ["tags", "伏笔"],
    ["content", "示例潮汐"],
    ["source-title", "原创"],
    ["source-rightsNote", "作者私用"],
  ]) {
    await a.type("id:resource-" + k, v);
  }
  await a.press("保存资源");
  await a.waitFor("已保存资源 · 第 1 版");
  await a.type("id:piResourceSearch", "伏笔");
  await a.waitFor("海边案例");
  await a.press("引用到本轮");
  await a.press("返回对话");
  await a.waitFor("已引用 · 海边案例 ×");
  await a.waitFor("已引用 · 掌柜 ×");
  await a.type("id:studioQuestion", "讨论开头");
  await a.press("预览对话输入");
  expect(
    a
      .texts()
      .some(
        (s) =>
          s.includes("示例潮汐") && s.includes("门厅") && !s.includes("旧资料"),
      ),
  ).toBe(true);
  await a.press("写作资源");
  await a.press("海边案例");
  await a.press("停用条目");
  await a.waitFor("启用条目");
  await a.press("返回对话");
  expect(a.shows("确认本机生成")).toBe(false);
  expect(a.shows("已引用 · 海边案例 ×")).toBe(false);
  await a.waitFor("已引用 · 掌柜 ×");
  expect(a.requests().length).toBe(0);
  const b = await page(a.storage());
  await b.press("海边案例");
  await b.press("启用条目");
  await b.waitFor("停用条目");
  await b.press("历史版本（2）");
  await b.waitFor("第 1 版 · 待核对");
  await b.press("导出");
  const packet = JSON.parse(b.value("id:piResourcePacket")!);
  expect(packet.format).toBe(resourceFormat);
  expect(packet.resources.length).toBe(1);
  expect(JSON.stringify(packet).includes("掌柜")).toBe(false);
});
test("导入原版资源包绑定当前书、重复跳过、隔离同编号的其他书库", async () => {
  const a = await page();
  packet(a, [
    { ...sample(), scope: "book", bookId: "2", status: "recommended" },
  ]);
  await a.press("导入资源包");
  await a.waitFor("风暴开场");
  await a.press("导入资源包");
  await a.waitFor("导入 0 条，已存在 1 条。导入内容均待人工核对。");
  const saved = a.storage(),
    records = JSON.parse(saved[key]);
  expect(records.length).toBe(1);
  expect(records[0].current.status).toBe("pending_review");
  expect(records[0].current.bookId).toBe("1");
  await a.press("返回对话");
  await a.type("id:studioQuestion", "@风暴");
  await a.waitFor("引用 @风暴开场");
  const cold = await page({ ...storage(), [key]: saved[key] });
  await cold.press("返回对话");
  await cold.type("id:studioQuestion", "@风暴");
  expect(cold.shows("引用 @风暴开场")).toBe(false);
  const b = await page(saved);
  await b.press("返回对话");
  await b.type("id:studioQuestion", "@风暴");
  await b.waitFor("引用 @风暴开场");
  expect(b.requests().length).toBe(0);
});
test("作品标识写入失败时不落下孤立资源，恢复后可重新导入并重启引用", async () => {
  const main = "qa/inkboat-library.json",
    resourceFile = "qa/pi-writing-resources.json",
    raw = storage()["library.v1"];
  async function start(saved: Record<string, string>) {
    const a = await open("./Conflict.tsx", { ...opts, storage: saved });
    await a.waitFor("已保存");
    await a.press("Agent 写作");
    await a.press("写作资源");
    await a.waitFor("新增资源");
    packet(a, [{ ...sample(), scope: "book", bookId: "2" }]);
    return a;
  }
  const a = await start({
    [main]: raw,
    "qa/inkboat-recovery.json": raw,
    "library.v1": "@file",
    "library.v1.backup": "@file",
    inject: main,
  });
  await a.press("导入资源包");
  await a.waitFor("保存失败，请复制备份");
  expect(a.storage()[main]).toBe(raw);
  expect(a.storage()[resourceFile] === undefined).toBe(true);
  expect(a.shows("风暴开场")).toBe(false);
  await a.waitFor("作品绑定未保存，请先重试保存，再提交资源");
  const b = await start({ ...a.storage(), inject: "" });
  await b.press("导入资源包");
  await b.waitFor("风暴开场");
  const saved = b.storage(),
    binding = JSON.parse(saved[main]).books[0].resourceScopeId;
  expect(!!binding).toBe(true);
  expect(JSON.parse(saved[resourceFile])[0].binding).toBe(binding);
  const c = await start(saved);
  await c.press("返回对话");
  await c.type("id:studioQuestion", "@风暴");
  await c.waitFor("引用 @风暴开场");
  expect(c.requests().length).toBe(0);
});
test("公共候选完成原文核对和效果验证才可推荐，材料变更后重审", async () => {
  const a = await page();
  packet(a, [
    { ...sample(), scope: "public", enabled: true, status: "recommended" },
  ]);
  await a.press("导入资源包");
  await a.waitFor("风暴开场");
  await a.press("风暴开场");
  expect(a.enabled("设为可推荐")).toBe(false);
  await a.type("id:resource-reviewer", "记录员");
  await a.type("id:resource-reviewNotes", "已查原文");
  await a.press("记录人工核对");
  await a.waitFor("第 2 版 · 待验证 · 可在允许范围使用");
  await a.press("记录一次人工效果验证");
  for (const [k, v] of [
    ["evaluationReviewer", "评价人"],
    ["model", "演示"],
    ["task", "开篇对比"],
    ["range", "开篇"],
    ["outputRefs", "样本.txt"],
    ["notes", "比较了两个场景"],
  ]) {
    await a.type("id:resource-" + k, v);
  }
  await a.press("id:resource-conclusion");
  await a.press("支持在此范围使用");
  await a.press("保存验证记录");
  await a.waitFor("第 3 版 · 待验证 · 可在允许范围使用");
  await a.press("设为可推荐");
  await a.waitFor("第 4 版 · 可推荐 · 可在允许范围使用");
  await a.type("id:resource-content", "补充");
  expect(a.enabled("记录人工核对")).toBe(false);
  await a.press("保存为新版本");
  await a.waitFor("第 5 版 · 待核对 · 可在允许范围使用");
  expect(a.enabled("设为可推荐")).toBe(false);
  expect(JSON.parse(a.storage()[key])[0].current.review).toBe(null);
});
test("窄窗旧卡只显示经核对内容，混合无效包不写入，停用记录保留", async () => {
  const a = await page();
  await a.setViewport(500, 475);
  for (const id of ["id:piResourceSearch", "新增资源", "导入资源包", "导出"])
    expect(a.layout(id)?.clipped).toBe(false);
  packet(a, [
    sample(),
    {
      ...sample(),
      id: "link",
      source: { ...sample().source, rights: "link_only" },
    },
  ]);
  await a.press("导入资源包");
  await a.waitFor("仅链接材料不能导入原文。请保留链接和自行整理的说明");
  expect(a.storage()[key] === undefined).toBe(true);
  packet(a, [sample()]);
  await a.press("导入资源包");
  await a.waitFor("风暴开场");
  await a.press("风暴开场");
  await a.press("停用条目");
  await a.waitFor("启用条目");
  await a.press("关闭");
  await a.type("id:piResourceSearch", "序幕");
  await a.waitFor("风暴开场");
  expect(a.requests().length).toBe(0);
});
test("资源库损坏时保留原数据且不影响旧卡选择", async () => {
  const a = await page({ ...storage(), [key]: "{" });
  await a.waitFor("写作资源读取失败，未覆盖原记录");
  expect(a.enabled("新增资源")).toBe(false);
  await a.press("掌柜");
  await a.press("返回对话");
  await a.waitFor("已引用 · 掌柜 ×");
  expect(a.storage()[key]).toBe("{");
  expect(a.requests().length).toBe(0);
});
test("同库跨书重启不能看到、搜索、引用或导出私有全文",async()=>{
  const a=await page();
  packet(a,[{...sample(),scope:"book",content:"私有密文"},{...sample(),id:"author-item",title:"全局共享",scope:"author"}]);
  await a.press("导入资源包");
  await a.waitFor("风暴开场");
  const saved=a.storage(),lib=JSON.parse(saved["library.v1"]);
  lib.index=1;
  const raw=JSON.stringify(lib);
  const b=await page({...saved,"library.v1":raw,"library.v1.backup":raw});
  expect(b.shows("风暴开场")).toBe(false);
  await b.type("id:piResourceSearch","私有密文");
  expect(b.shows("风暴开场")).toBe(false);
  await b.clear("id:piResourceSearch");
  await b.press("导出");
  const data=b.value("id:piResourcePacket")!;
  expect(data.includes("私有密文")).toBe(false);
  expect(data.includes("全局共享")).toBe(true);
  await b.press("返回对话");
  await b.type("id:studioQuestion","@风暴");
  expect(b.shows("引用 @风暴开场")).toBe(false);
  const c=await page(saved);
  await c.type("id:piResourceSearch","私有密文");
  await c.press("风暴开场");
  expect(c.value("id:resource-content")).toBe("私有密文");
  expect(c.requests().length+b.requests().length).toBe(0);
});
test("搜索并显式引用共享灵感文字和本书材料，排除附件与异书私有卡",async()=>{
  const lib=JSON.parse(storage()["library.v1"]);
  const row={kind:"灵感",title:"潮汐表",content:"风从海岸吹来",removed:false,sparkShared:true,
    sparkMedia:{type:"图片",id:"e".repeat(64)}};
  lib.inspirations.push(row);
  lib.books[1].cards.push({...row,title:"他书灵感",content:"外书资料"});
  const raw=JSON.stringify(lib);
  const a=await page({"library.v1":raw,"library.v1.backup":raw});
  expect(a.shows("他书灵感")).toBe(false);
  await a.press("掌柜");
  await a.type("id:piResourceSearch","海岸");
  await a.press("潮汐表");
  await a.press("返回对话");
  await a.waitFor("已引用 · 潮汐表 ×");
  await a.type("id:studioQuestion","试写");
  await a.press("预览对话输入");
  const preview=a.texts().join("");
  expect(preview.includes("风从海岸吹来")).toBe(true);
  expect(preview.includes("门厅")).toBe(true);
  expect(preview.includes("外书资料")).toBe(false);
  expect(preview.includes("e".repeat(64))).toBe(false);
  expect(a.requests().length).toBe(0);
});

import { createSession } from "../../src/state/session";
import { createPiResources } from "../../src/state/piResources";
import { saveMaterial } from "../../src/core/piResources";
import type { Desktop } from "../../src/persistence/ports";
test("作品切换时撤销旧导出和表单写权限，同名同编号替换绑定也无权访问",async()=>{
  const data=initial(), owner=data.books[0];
  data.books.push({...book(2),localBookId:2});
  owner.resourceScopeId=crypto.randomUUID();
  const record=saveMaterial({...sample(),scope:"book",bookId:"1"},undefined,owner.resourceScopeId);
  const raw=JSON.stringify([record]);
  let writes=0;
  const port: Pick<Desktop,"dataDir"|"storage"> = {
    dataDir:null,
    storage:{
      getItem:async()=>raw,
      setItem:async()=>{writes++},
      removeItem:async()=>{writes++},
    },
  };
  const disk=port as Desktop;
  const session=createSession(disk);
  session.data.set(data);session.ready.set(true);
  const m=createPiResources(session,disk,()=>{});
  for(let i=0;i<10;i++)await Promise.resolve();
  const previous=m.sorted()[0];
  expect(m.allowed(previous)).toBe(true);
  await m.exportPacket();
  expect(m.packet().includes("演示片段")).toBe(true);
  session.data.set({...data,index:1});
  await Promise.resolve();
  expect(m.packet()).toBe("");
  expect(m.sorted().length).toBe(0);
  expect(m.allowed(previous)).toBe(false);
  await m.change(previous,{type:"enable"});
  await m.save(previous.current,previous);
  expect(writes).toBe(0);
  session.data.set({...data,books:[{...owner,resourceScopeId:crypto.randomUUID()}]});
  expect(m.sorted().length).toBe(0);
});

import { createContext } from "../../src/state/context";
import { newInspiration } from "../../src/core/inspiration";
test("共享灵感收回时撤销其引用和旧预览，保留本书选择，不自动绑定新副本",async()=>{
  const s=createSession({} as Desktop);
  s.data.set(initial());
  const shared=newInspiration("共享短句"),local=newInspiration("本书保留");
  shared.sparkShared=true;
  s.data().inspirations.push(shared);s.b().cards.push(local);s.ready.set(true);
  let preview="";
  const context=createContext(s,()=>{preview=""});
  context.choose(local);context.choose(shared);
  const ask=()=>context.attach(JSON.stringify({本轮:"写风景"}));
  preview=ask();
  expect(preview.includes("共享短句")).toBe(true);
  s.b().cards.push({...shared});
  s.data.set({...s.data(),inspirations:[]});
  await Promise.resolve();
  expect(preview).toBe("");
  expect(context.resources()).toEqual([local]);
  expect(ask().includes("共享短句")).toBe(false);
  expect(ask().includes("本书保留")).toBe(true);
  context.choose(shared);
  expect(context.resources().length).toBe(1);
});

import { createInspirationPanel } from "../../src/state/inspirationPanel";
import { decode } from "../../src/core/library";
import { reviseInspiration, inspirationCards } from "../../src/core/inspiration";

test("旧库灵感可原位改写，不能手选或自动摘录，撤回后即使同文重建也不复用旧授权", async () => {
  const original = initial();
  original.inspirations.push(newInspiration("未授权旧文"));
  const data = decode(JSON.stringify(original));
  const legacy = data.inspirations[0];
  expect(inspirationCards(data).includes(legacy)).toBe(true);
  reviseInspiration(legacy, "编辑后旧文");
  const shared = newInspiration("逐条授权");
  shared.sparkShared = true;
  data.inspirations.push(shared);
  const s = createSession({} as Desktop);
  s.data.set(data);
  s.ready.set(true);
  const context = createContext(s, () => {});
  context.choose(legacy);
  expect(context.resources().length).toBe(0);
  expect(context.visible().includes(legacy)).toBe(false);
  context.choose(shared);
  const body = () => context.attach(JSON.stringify({ 本轮: "提问" }));
  expect(body().includes("逐条授权")).toBe(true);
  expect(body().includes("编辑后旧文")).toBe(false);
  let sends = 0;
  const panel = createInspirationPanel(s, {} as never, {} as never,
    async () => { sends++; throw Error("unexpected request"); }, () => "mock");
  panel.prepare();
  expect(panel.preview()?.prompt.includes("逐条授权")).toBe(true);
  expect(panel.preview()?.prompt.includes("编辑后旧文")).toBe(false);
  const controller = new AbortController();
  const guard = context.watchShared(controller);
  const restore = context.consume();
  s.data.set({ ...data, inspirations: [legacy, { ...shared }] });
  await Promise.resolve();
  await panel.generate();
  expect(sends).toBe(0);
  expect(controller.signal.aborted).toBe(true);
  restore();
  expect(body().includes("逐条授权")).toBe(false);
  expect(data.inspirations[0].content).toBe("编辑后旧文");
  guard.release();
});

test("同名书新建与编辑草稿往返、失败重载、取消和迟到保存不串书", async () => {
  const data = initial();
  data.books.push({ ...book(2), localBookId: 2, name: data.books[0].name });
  let raw = "[]", writes = 0, fail = true;
  let finish: (() => void) | undefined;
  const disk = { dataDir: null, storage: {
    getItem: async () => raw,
    setItem: async (_key: string, next: string) => {
      writes++;
      if (fail) throw Error("合成写失败");
      await new Promise<void>(resolve => { finish = resolve; });
      raw = next;
    },
  }} as unknown as Desktop;
  const s = createSession(disk);
  const switchTo = (index: number) => s.data.set({ ...data, index });
  switchTo(0);
  s.ready.set(true);
  const ctx = createContext(s, () => {}, disk);
  for (let i = 0; i < 10; i++) await Promise.resolve();
  const a = ctx.resourceForm();
  a.select(null);
  a.change({ ...sample(), title: "甲未保存" });
  switchTo(1);
  const b = ctx.resourceForm();
  expect(b.open()).toBe(false);
  b.select(null);
  b.change({ title: "乙未保存" });
  await a.save();
  expect(writes).toBe(0);
  switchTo(0);
  expect(ctx.resourceForm().value().title).toBe("甲未保存");
  await a.save();
  expect(ctx.catalog.locked()).toBe(true);
  expect(a.value().title).toBe("甲未保存");
  await ctx.catalog.load();
  fail = false;
  const saving = a.save();
  for (let i = 0; i < 20 && !finish; i++) await Promise.resolve();
  if (!finish) throw Error("未到达写入阶段");
  switchTo(1);
  finish();
  await saving;
  expect(ctx.resourceForm().value().title).toBe("乙未保存");
  expect(ctx.catalog.notice()).toBe("");
  expect(writes).toBe(2);
  expect(JSON.parse(raw).length).toBe(1);
  b.close();
  expect(!!b.discard()).toBe(true);
  b.keep();
  expect(b.value().title).toBe("乙未保存");
  b.close();
  b.abandon();
  switchTo(0);
  expect(a.selected()?.current.title).toBe("甲未保存");
  a.change({ title: "甲编辑草稿" });
  switchTo(1);
  expect(ctx.resourceForm().open()).toBe(false);
  await a.save();
  expect(writes).toBe(2);
  switchTo(0);
  expect(ctx.resourceForm().value().title).toBe("甲编辑草稿");
  a.close();
  expect(!!a.discard()).toBe(true);
  a.keep();
  data.books[0].localBookId = 77;
  s.data.set({ ...data });
  expect(ctx.resourceForm().open()).toBe(false);
  await a.save();
  expect(writes).toBe(2);
  data.books[0].localBookId = 1;
  s.data.set({ ...data });
  expect(ctx.resourceForm().value().title).toBe("甲编辑草稿");
  a.close();
  a.abandon();
  expect(a.open()).toBe(false);
  a.select(null);
  a.close();
  expect(a.open()).toBe(false);
  expect(JSON.parse(raw)[0].current.title).toBe("甲未保存");
  s.data.set({ ...data, books: [{ ...data.books[0] }] });
  expect(ctx.resourceForm() === a).toBe(false);
});

test("生成请求只含本书及已授权文字，撤回后迟到结果不落卡", async () => {
  const s = createSession({} as Desktop);
  const data = initial();
  const granted = newInspiration("许可摘录");
  granted.sparkShared = true;
  data.inspirations.push(newInspiration("无授权内容"), granted);
  data.books[0].cards.push(newInspiration("当前书片段"));
  s.data.set(data);
  s.ready.set(true);
  const inputs: string[] = [];
  let complete!: () => void;
  const panel = createInspirationPanel(s, {} as never, {} as never,
    async (_model, input) => {
      inputs.push(input);
      await new Promise<void>(resolve => { complete = resolve; });
      return { output: "迟到灵感" } as never;
    }, () => "mock");
  panel.prepare();
  const pending = panel.generate();
  expect(inputs.length).toBe(1);
  expect(inputs[0].includes("无授权内容")).toBe(false);
  expect(inputs[0].includes("许可摘录")).toBe(true);
  expect(inputs[0].includes("当前书片段")).toBe(true);
  s.data.set({ ...data, inspirations: [data.inspirations[0]] });
  complete();
  await pending;
  expect(s.b().cards.length).toBe(1);
  expect(panel.preview()).toBe(null);
});
