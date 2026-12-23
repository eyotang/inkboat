import { expect, test } from "nsh/test";
import { piJobs } from "../../src/state/piJobs";
import { book, decode, initial } from "../../src/core/library";
import { linkTurn } from "../../src/core/piHistory";
import { createStudio } from "../../src/state/studio";
import { createSession } from "../../src/state/session";
import type { Desktop } from "../../src/persistence/ports";
import type { ToolReply } from "../../src/core/bookTools";

test("取消后台对话只中断原请求，迟到的返回不影响重用编号的新一轮", async () => {
  const owner = initial().books[0];
  const jobs = piJobs();
  let closed = "";
  function add(id: string, label: string) {
    const controller = new AbortController();
    jobs.hold({
      pending: { owner, id, revision: 0, question: label },
      controller,
      stream: "",
      message: "",
      group: "",
      restore: () => {},
      turn: {
        close() {
          closed += label;
        },
        async advance() {
          throw Error();
        },
      },
    });
    return controller;
  }
  const a = add("1", "甲"),
    b = add("2", "乙");
  jobs.release("1");
  expect(a.signal.aborted).toBe(true);
  expect(b.signal.aborted).toBe(false);
  expect(closed).toBe("甲");
  const c = add("1", "丙");
  jobs.update(a, "迟到的内容");
  jobs.settle(a, { answer: "旧答", inputTokens: 1, outputTokens: 1 });
  expect(
    jobs
      .items()
      .map((x) => x.status)
      .join(","),
  ).toBe("正在回复,正在回复");
  jobs.release();
  expect(closed).toBe("甲乙丙");
  expect(c.signal.aborted).toBe(true);
  expect(jobs.items().length).toBe(0);
});

async function desk() {
  const db = new Map<string, string>();
  const fixture: Pick<Desktop, "dataDir" | "storage" | "pi" | "fingerprint"> = {
    dataDir: null,
    fingerprint: (s: string) => String(s.length),
    storage: {
      async getItem(key: string) {
        return db.get(key) ?? null;
      },
      async setItem(key: string, value: string) {
        db.set(key, value);
      },
      async removeItem(key: string) {
        db.delete(key);
      },
    },
    pi: {
      async open() {
        throw Error("不启动 SDK");
      },
      async send() {
        throw Error();
      },
      async receive() {
        throw Error();
      },
      stop() {},
    },
  };
  const disk = fixture as Desktop;
  const session = createSession(disk);
  await session.load();
  const calls: {
    text: string;
    signal: AbortSignal;
    send: (reply: ToolReply) => void;
    progress: (text: string) => void;
  }[] = [];
  const m = createStudio(
    session,
    disk,
    async () => {
      throw Error();
    },
    () => "模拟模型",
    (_model, text, _steps, signal, _opts, pi) =>
      new Promise<ToolReply>((send) => {
        if (!pi) throw Error();
        calls.push({ text, signal, send, progress: pi.progress });
      }),
  );
  function post(question: string) {
    m.question.set(question);
    m.previewTools(true);
    return m.agent.confirm();
  }
  return { m, session, calls, post, db };
}

test("后台完成的结果只在切回原对话后写入，附件与流式文本不混用", async () => {
  const { m, session, calls, post } = await desk();
  m.context.file.set({ name: "甲.txt", content: "甲的文件" });
  const first = post("甲的问题");
  const id = m.threadId();
  calls[0].progress("甲的进度");
  m.newThread();
  expect(m.threadId() !== id).toBe(true);
  expect(m.busy()).toBe(false);
  expect(m.context.file()).toBe(null);
  const second = post("乙的问题");
  expect(calls[1].text.includes("甲")).toBe(false);
  calls[1].progress("乙的进度");
  calls[0].progress("甲的新进度");
  expect(m.agent.streaming()).toBe("乙的进度");
  calls[0].send({ answer: "甲的回答", inputTokens: 1, outputTokens: 2 });
  await first;
  expect(session.b().runs.length).toBe(0);
  expect(m.busy()).toBe(true);
  calls[1].send({ answer: "乙的回答", inputTokens: 3, outputTokens: 4 });
  await second;
  expect(m.history()[0].output).toBe("乙的回答");
  m.select(id);
  expect(m.history()[0].output).toBe("甲的回答");
  expect(session.b().runs.length).toBe(2);
  expect(m.agent.jobs.items().length).toBe(0);
  m.agent.release();
});

test("回收等待中对话后不能向原已删除的线程编号写入新记录", async () => {
  const { m, session, calls, post } = await desk();
  const first = post("已保存的提问");
  const id = m.threadId();
  calls[0].send({ answer: "已保存的回答", inputTokens: 1, outputTokens: 2 });
  await first;
  m.question.set("待确认的提问");
  m.previewTools(true);
  m.newThread();
  expect(m.threadId() !== id).toBe(true);
  expect(m.agent.jobs.items().length).toBe(1);
  m.directory.change(id, false);
  expect(session.b().runs[0].turn!.removed).toBe(true);
  expect(m.agent.jobs.items().length).toBe(0);
  m.select(id); // A stale sidebar event must not reopen the removed thread.
  const second = post("继续写作");
  calls[1].send({ answer: "新故事", inputTokens: 1, outputTokens: 2 });
  await second;
  expect(decode(JSON.stringify(session.data())).books[0].runs.length).toBe(2);
  expect(m.threadId() !== id).toBe(true);
  m.agent.release();
});

test("切回未完成请求后取消，旧流和旧答不会结束另一对话", async () => {
  const { m, session, calls, post } = await desk();
  m.context.file.set({ name: "港口.txt", content: "停靠在三号码头" });
  const a = post("港口"),
    first = m.threadId();
  m.newThread();
  const b = post("灯塔"),
    second = m.threadId();
  calls[0].progress("港口未完成");
  m.select(first);
  expect(m.question()).toBe("港口");
  expect(m.context.file()?.content).toBe("停靠在三号码头");
  expect(m.agent.streaming()).toBe("港口未完成");
  expect(m.busy()).toBe(true);
  m.cancel();
  expect(calls[0].signal.aborted).toBe(true);
  expect(calls[1].signal.aborted).toBe(false);
  expect(m.busy()).toBe(false);
  m.select(second);
  expect(m.context.file()).toBe(null);
  calls[1].progress("灯塔未完成");
  calls[0].progress("港口的迟到分片");
  calls[0].send({ answer: "港口的迟到结果", inputTokens: 1, outputTokens: 2 });
  await a;
  expect(m.agent.streaming()).toBe("灯塔未完成");
  expect(m.busy()).toBe(true);
  calls[1].send({ answer: "灯塔亮起", inputTokens: 2, outputTokens: 2 });
  await b;
  expect(session.b().runs.length).toBe(1);
  expect(m.history()[0].output).toBe("灯塔亮起");
  m.agent.release();
});

test("原稿变更后，另一对话的普通回复不会使失效的后台答复重新有效", async () => {
  const { m, session, calls, post } = await desk();
  const pending = post("请看上一版"),
    id = m.threadId();
  m.newThread();
  session.edit(() => {
    session.c().body = "手工修改后的正文";
  });
  calls[0].send({ answer: "已过期的建议", inputTokens: 1, outputTokens: 1 });
  await pending;
  const fresh = post("下一章呢");
  calls[1].send({ answer: "先等日出", inputTokens: 2, outputTokens: 3 });
  await fresh;
  m.select(id);
  expect(m.agent.preview()).toBe(null);
  expect(m.question()).toBe("请看上一版");
  expect(m.message().includes("重新预览")).toBe(true);
  expect(session.b().runs.length).toBe(1);
  expect(session.c().body).toBe("手工修改后的正文");
  m.agent.release();
});

test("后台工具返回只恢复为待确认，切书终止仍在等待的请求", async () => {
  const { m, session, calls, post } = await desk();
  const other = book(2);
  session.edit(() => {
    session.data().books.push(other);
  });
  const first = post("先读目录"),
    id = m.threadId();
  m.newThread();
  const next = post("另一对话");
  calls[0].send({
    call: { name: "list_chapters", id: "step_1", args: {} },
    inputTokens: 3,
    outputTokens: 1,
  });
  await first;
  expect(m.agent.preview()!.steps.length).toBe(0);
  m.select(id);
  expect(m.agent.preview()!.steps[0].call.name).toBe("list_chapters");
  expect(m.busy()).toBe(false);
  expect(calls.length).toBe(2);
  m.chooseOwner(other);
  expect(calls[1].signal.aborted).toBe(true);
  expect(m.agent.jobs.items().length).toBe(0);
  expect(m.agent.preview()).toBe(null);
  calls[1].send({ answer: "迟到的回复", inputTokens: 1, outputTokens: 1 });
  await next;
  expect(
    session
      .data()
      .books.map((b) => b.runs.length)
      .join(","),
  ).toBe("0,0");
  expect(session.b()).toBe(other);
  m.agent.release();
});

test("恢复等待落盘时切书，旧会话不能用新作品编号重建文件", async () => {
  const { m, session, db } = await desk();
  const owner = session.b(),
    other = book(2);
  session.edit(() => {
    session.data().books.push(other);
    owner.runs.push({
      time: 1700000000000,
      turn: { thread: "1", question: "旧作品问题" },
      model: "模拟模型",
      task: "写作对话",
      output: "旧作品回答",
      applied: false,
      inputTokens: 1,
      outputTokens: 2,
    });
    linkTurn(owner.runs, undefined, [], () => crypto.randomUUID());
  });
  const key = "pi.session." + owner.runs[0].pi!.session;
  const loading = m.timeline.load(() => true);
  m.chooseOwner(other);
  const rejected = await loading.then(
    () => false,
    () => true,
  );
  expect(rejected).toBe(true);
  expect(db.has(key)).toBe(false);
  m.chooseOwner(owner);
  const resume = await m.timeline.load(() => true);
  expect(resume?.history.at(-1)?.content).toBe("旧作品回答");
  expect(JSON.parse(db.get(key)!.split("\n")[1]).data.id).toBe(
    String(owner.localBookId),
  );
  m.agent.release();
});

test("收起工作台同时取消前台和挂起请求，迟到结果不会入库", async () => {
  const { m, session, post, calls } = await desk();
  m.toggle();
  const a = post("第一轮");
  m.newThread();
  const b = post("第二轮");
  m.toggle();
  expect(calls.every((row) => row.signal.aborted)).toBe(true);
  expect(m.agent.jobs.items().length).toBe(0);
  for (const row of calls)
    row.send({ answer: "不保存", inputTokens: 1, outputTokens: 1 });
  await Promise.all([a, b]);
  expect(session.b().runs.length).toBe(0);
  expect(m.busy()).toBe(false);
  m.agent.release();
});
