import { test, open, expect } from "nsh/test";
import { initial, book, chapter } from "../../src/core/library";
import { advanceIndex, queueKey, queueIndex } from "../../src/core/indexQueue";
import { studyHash } from "../../src/exchange/breakdown";
const api = "POST http://127.0.0.1:11434/api/generate",
  code = "fixture-local-index",
  slot = "model.local.scene.agent_indexer",
  key = queueKey(1);
const options = { width: 1440, height: 920, platform: "macos" as const };
function library() {
  const d = initial();
  delete d.starterId;
  d.books = ["秋帆", "春雨"].map((name, i) => ({
    ...book(i + 1),
    name,
    localBookId: i + 1,
    studySource: true,
    chapters: ["一", "二", "三"].map((n, j) => ({
      ...chapter(j + 1),
      title: "渡口" + n,
      body: name + "正文" + n,
    })),
  }));
  d.lastBookId = 2;
  return d;
}
const card = (n: number) =>
  JSON.stringify({
    narrativeOrder: n,
    oneLine: "前文摘要" + n,
    events: [],
    hooks: [],
    payoffs: [],
    facts: [],
    threads: [],
    knowledge: [],
    stateChanges: [],
    emotion: { open: "静", peak: "喜", close: "念" },
  });
function reply(n: number, delay: number) {
  return {
    body: '{"done":true,"response":',
    parts: [{ body: JSON.stringify(card(n)) + "}", delay }],
  };
}
async function interrupt(stop = false) {
  const raw = JSON.stringify(library());
  let calls = 0;
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": raw, "library.v1.backup": raw, [slot]: code },
    network: { [api]: () => reply(++calls, calls === 1 ? 20 : 4500) },
  });
  await a.waitFor("已保存");
  await a.press("id:rail-竞品拆书");
  await a.press("进入拆解工作台");
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.press("生成缺少的 3 章");
  await a.press("确认生成章节索引");
  await a.waitUntil(() => a.requests().length === 2);
  if (stop) await a.press("停止后续生成并丢弃本次返回");
  await a.quitRequest();
  expect(a.quit()).toBe(true);
  const saved = a.storage();
  expect(saved["library.v1"]).toBe(saved["library.v1.backup"]);
  expect(
    JSON.parse(saved["library.v1"]!).books[0].chapters[0].agentPace.oneLine,
  ).toBe("前文摘要1");
  return saved;
}
test("拆书索引退出后自动续建，只调用余下两章，保留前章索引和正在阅读的作品", async () => {
  const storage = await interrupt();
  const state = JSON.parse(storage[key]!);
  expect(state.cursor).toBe(1);
  expect(state.attempts).toBe(1);
  expect(/秋帆|正文|前文摘要|fixture-local-index/.test(storage[key]!)).toBe(
    false,
  );
  const d = JSON.parse(storage["library.v1"]!);
  d.index = 1;
  let n = 1;
  const b = await open("../../App.tsx", {
    ...options,
    storage: {
      ...storage,
      "library.v1": JSON.stringify(d),
      "library.v1.backup": JSON.stringify(d),
    },
    network: { [api]: () => reply(++n, 250) },
  });
  await b.waitUntil(() => b.requests().length === 2);
  await b.waitUntil(() => !b.storage()[key]);
  expect(b.requests()[0].body!.includes("秋帆正文二")).toBe(true);
  expect(b.requests()[0].body!.includes("前文摘要1")).toBe(true);
  expect(b.requests()[1].body!.includes("秋帆正文三")).toBe(true);
  expect(b.requests().some((r) => r.body?.includes("春雨正文"))).toBe(false);
  const end = JSON.parse(b.storage()["library.v1"]!);
  expect(end.index).toBe(1);
  expect(end.books[0].chapters.filter((c: any) => c.agentPace).length).toBe(3);
  expect(end.books[1].chapters.some((c: any) => c.agentPace)).toBe(false);
  await b.press("id:rail-竞品拆书");
  await b.waitFor("《秋帆》已生成 2 章的章节索引");
});
test("主动停止会撤销设备队列，退出与冷启动不会重复请求", async () => {
  const saved = await interrupt(true);
  expect(!!saved[key]).toBe(false);
  const b = await open("../../App.tsx", {
    ...options,
    storage: saved,
    network: {},
  });
  await b.waitFor("已保存");
  await b.wait(350);
  expect(b.requests().length).toBe(0);
});
test("改稿、模型替换或云端模型均不重放旧任务，也不读取书库内伪造的任务", async () => {
  const d = library();
  const raw = JSON.stringify(
    queueIndex(d.books[0], code, [1, 2, 3], studyHash),
  );
  for (const model of [code, "different", "[远程:deepseek] sample", ""]) {
    const changed = library();
    if (model === code) changed.books[0].chapters[1].body += "改稿";
    const content = JSON.stringify(changed);
    const a = await open("../../App.tsx", {
      ...options,
      storage: {
        "library.v1": content,
        "library.v1.backup": content,
        [key]: raw,
        [slot]: model,
      },
      network: {},
    });
    await a.waitFor("已保存");
    await a.press("id:rail-竞品拆书");
    await a.waitFor("《秋帆》索引未续建，原稿、索引或模型已变化，请重新预览");
    expect(a.requests().length).toBe(0);
  }
});
test("导入书库中的队列字段不触发本机调用", async () => {
  const d = library();
  Object.assign(d.books[0], {
    indexQueue: queueIndex(d.books[0], code, [1, 2, 3], studyHash),
  });
  const raw = JSON.stringify(d);
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": raw, "library.v1.backup": raw, [slot]: code },
    network: {},
  });
  await a.waitFor("已保存");
  await a.wait(450);
  expect(a.requests().length).toBe(0);
});
test("两本书依次续建，旧版队列仍跳过请求已用尽的章节", async () => {
  const d = library(),
    raw = JSON.stringify(d);
  const one = queueIndex(d.books[0], code, [1, 2], studyHash, 1);
  one.attempts = 2;
  const two = queueIndex(d.books[1], code, [3], studyHash);
  let n = 1;
  const a = await open("../../App.tsx", {
    ...options,
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      [slot]: code,
      [key]: JSON.stringify(one),
      [queueKey(2)]: JSON.stringify(two),
    },
    network: { [api]: () => reply(++n, 100) },
  });
  await a.waitUntil(() => !a.storage()[queueKey(2)]);
  expect(a.requests().length).toBe(2);
  expect(a.requests()[0].body!.includes("秋帆正文二")).toBe(true);
  expect(a.requests()[1].body!.includes("春雨正文三")).toBe(true);
  expect(!!a.storage()[key]).toBe(false);
});
function pending(failures = 0) {
  const d = library(),
    raw = JSON.stringify(d);
  const q = queueIndex(d.books[0], code, [1], studyHash);
  if (failures) advanceIndex(q, d.books[0], studyHash, "e");
  return {
    "library.v1": raw,
    "library.v1.backup": raw,
    [slot]: code,
    [key]: JSON.stringify(q),
  };
}
const bad = () => ({ body: { done: true, response: "{}" } });
test("索引第二轮纠错中断后重开，保留已失败轮数，继续当前章", async () => {
  let n = 0;
  const a = await open("../../App.tsx", {
    ...options,
    storage: pending(),
    network: { [api]: () => (++n === 4 ? reply(1, 4500) : bad()) },
  });
  await a.waitUntil(() => a.requests().length === 4);
  await a.quitRequest();
  expect(a.quit()).toBe(true);
  const saved = a.storage();
  const q = JSON.parse(saved[key]!);
  expect(q.history).toBe("f");
  expect(q.attempts).toBe(2);
  const b = await open("../../App.tsx", {
    ...options,
    storage: saved,
    network: { [api]: () => reply(1, 50) },
  });
  await b.waitUntil(() => !b.storage()[key]);
  expect(b.requests().length).toBe(1);
  expect(
    JSON.parse(b.storage()["library.v1"]!).books[0].chapters[0].agentPace
      .oneLine,
  ).toBe("前文摘要1");
});
test("等待第三轮时点击停止，定时器不能重新发起索引", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    storage: pending(1),
    network: { [api]: bad },
  });
  await a.waitFor("已保存");
  await a.press("id:rail-竞品拆书");
  await a.waitFor("第 1 章索引失败，等待第 3 / 3 轮");
  if (!a.shows("停止后续生成并丢弃本次返回")) await a.press("id:studyTask-1");
  await a.press("停止后续生成并丢弃本次返回");
  await a.wait(1200);
  expect(a.requests().length).toBe(2);
  expect(!!a.storage()[key]).toBe(false);
});
test("本机模型不可用时整批暂停，保留未完成队列，重新启动正常续建", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    storage: pending(),
    network: { [api]: () => ({ status: 503, body: "unavailable" }) },
  });
  await a.waitFor("已保存");
  await a.press("id:rail-竞品拆书");
  await a.waitUntil(() =>
    a.texts().some((t) => t.includes("本批索引均未成功")),
  );
  expect(a.requests().length).toBe(1);
  expect(JSON.parse(a.storage()[key]!).history).toBe("e");
  await a.quitRequest();
  const b = await open("../../App.tsx", {
    ...options,
    storage: a.storage(),
    network: { [api]: () => reply(1, 30) },
  });
  await b.waitUntil(() => !b.storage()[key]);
  expect(b.requests().length).toBe(1);
  expect(
    JSON.parse(b.storage()["library.v1"]!).books[0].chapters[0].agentPace
      .oneLine,
  ).toBe("前文摘要1");
});
test("拆书冷启动按设备确认时间排序，书库顺序和当前选书不影响请求顺序", async () => {
  const d = library(),
    raw = JSON.stringify(d);
  const a = await open("../../App.tsx", {
    ...options,
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      [slot]: code,
      [key]: JSON.stringify(
        queueIndex(d.books[0], code, [1], studyHash, 2, 200),
      ),
      [queueKey(2)]: JSON.stringify(
        queueIndex(d.books[1], code, [1], studyHash, 2, 100),
      ),
    },
    network: { [api]: () => reply(1, 80) },
  });
  await a.waitUntil(() => !a.storage()[key] && !a.storage()[queueKey(2)]);
  expect(a.requests().length).toBe(2);
  expect(a.requests()[0].body!.includes("春雨正文一")).toBe(true);
  expect(a.requests()[1].body!.includes("秋帆正文一")).toBe(true);
});
test("拆书索引常驻巡检满一分钟后恢复，正常保存后停止请求", async () => {
  let calls = 0;
  const a = await open("../../App.tsx", {
    ...options,
    clock: {},
    storage: pending(),
    network: {
      [api]: () =>
        ++calls === 1 ? { status: 503, body: "unavailable" } : reply(1, 30),
    },
  });
  await a.waitFor("已保存");
  await a.wait(600);
  expect(a.requests().length).toBe(1);
  expect(JSON.parse(a.storage()[key]!).history).toBe("e");
  await a.clock!.fastForward(30500);
  await a.wait(600);
  expect(a.requests().length).toBe(1);
  await a.clock!.fastForward(30500);
  await a.wait(1400);
  expect(a.requests().length).toBe(2);
  expect(!!a.storage()[key]).toBe(false);
  await a.clock!.fastForward(90000);
  await a.wait(700);
  expect(a.requests().length).toBe(2);
});
async function twoBooks() {
  const raw = JSON.stringify(library());
  let n = 0;
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": raw, "library.v1.backup": raw, [slot]: code },
    network: {
      [api]: () => {
        n++;
        return reply(n === 1 ? 1 : ((n - 2) % 3) + 1, n === 1 ? 12000 : 50);
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("id:rail-竞品拆书");
  await a.press("进入拆解工作台");
  async function index() {
    await a.press("id:studyMore");
    await a.press("节奏与对比");
    await a.press("生成缺少的 3 章");
    await a.press("确认生成章节索引");
  }
  await index();
  await a.waitUntil(() => a.requests().length === 1);
  await a.press("id:closeStudyPacing");
  await a.press("新建拆书");
  await a.press("拆书历史");
  await a.press("继续拆书 · 春雨");
  await index();
  await a.waitFor("已排队，等待前一本书完成索引");
  expect(a.requests().length).toBe(1);
  expect(!!a.storage()[queueKey(2)]).toBe(true);
  return a;
}
test("两本书手动提交的索引共享模型通道，取消排队只清除后一本", async () => {
  const a = await twoBooks();
  await a.press("停止后续生成并丢弃本次返回");
  await a.waitUntil(() => !a.storage()[queueKey(2)]);
  expect(!!a.storage()[key]).toBe(true);
  expect(a.requests().length).toBe(1);
  await a.quitRequest();
  expect(!!a.storage()[queueKey(2)]).toBe(false);
});
test("停止先提交的索引自动接续后一本，丢弃第一本未返回结果", async () => {
  const a = await twoBooks();
  await a.press("id:closeStudyPacing");
  await a.press("新建拆书");
  await a.press("id:studyTask-1");
  await a.press("停止后续生成并丢弃本次返回");
  await a.waitUntil(() => !a.storage()[queueKey(2)]);
  expect(a.requests().length).toBe(4);
  expect(
    a
      .requests()
      .slice(1)
      .every((r) => r.body!.includes("春雨正文")),
  ).toBe(true);
  const books = JSON.parse(a.storage()["library.v1"]!).books;
  expect(books[0].chapters.some((c: any) => c.agentPace)).toBe(false);
  expect(books[1].chapters.every((c: any) => c.agentPace)).toBe(true);
});
test("拆书材料预览期间巡检不重放，取消续建后跨过巡检周期仍不请求", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    clock: {},
    storage: pending(),
    network: { [api]: () => ({ status: 503, body: "unavailable" }) },
  });
  await a.waitFor("已保存");
  await a.wait(650);
  await a.press("id:rail-竞品拆书");
  if (!a.shows("id:studyMore")) await a.press("进入拆解工作台");
  await a.press("id:studyMore");
  await a.press("节奏与对比");
  await a.waitFor("继续索引");
  await a.press("生成缺少的 3 章");
  await a.waitFor("确认生成章节索引");
  await a.clock!.fastForward(91000);
  await a.wait(1500);
  expect(a.requests().length).toBe(1);
  await a.press("取消结构化生成");
  await a.press("取消续建");
  await a.waitFor("已取消续建，保留已生成的章节索引");
  await a.clock!.fastForward(91000);
  await a.wait(1500);
  expect(a.requests().length).toBe(1);
  expect(!!a.storage()[key]).toBe(false);
});
