import { test, open, expect } from "nsh/test";
import { initial, chapter, book } from "../../src/core/library";
import { queueIndex, queueKey } from "../../src/core/indexQueue";
import { studyHash } from "../../src/exchange/breakdown";

const model = "mixed-local",
  api = "POST http://127.0.0.1:11434/api/generate";
const options = { width: 1410, height: 930, platform: "macos" as const };
const keyA = queueKey(1),
  keyB = queueKey(2);
function seed(sizes = [1, 5]) {
  const d = initial();
  delete d.starterId;
  d.books = sizes.map((size, i) => ({
    ...book(i + 1),
    localBookId: i + 1,
    name: ["柳岸", "石桥", "扁舟"][i],
    studySource: true,
    chapters: Array.from({ length: size }, (_, j) => ({
      ...chapter(j + 1),
      title: "渡口" + (j + 1),
      body: "原稿" + (i + 1) + "第" + (j + 1) + "章",
    })),
  }));
  d.lastBookId = d.books.length;
  const raw = JSON.stringify(d);
  const storage: Record<string, string> = {
    "library.v1": raw,
    "library.v1.backup": raw,
    "model.local.scene.agent_indexer": model,
  };
  for (const b of d.books)
    storage[queueKey(b.localBookId)] = JSON.stringify(
      queueIndex(
        b,
        model,
        b.chapters.map((_, i) => i + 1),
        studyHash,
        2,
        b.localBookId,
      ),
    );
  return storage;
}
function answer(id: number, n: number, delay = 10) {
  const card = {
    narrativeOrder: n,
    oneLine: "已读" + id + "第" + n + "章",
    events: [],
    facts: [],
    hooks: [],
    knowledge: [],
    payoffs: [],
    threads: [],
    stateChanges: [],
    emotion: { open: "静", peak: "喜", close: "念" },
  };
  return {
    body: '{"done":true,"response":',
    parts: [{ body: JSON.stringify(JSON.stringify(card)) + "}", delay }],
  };
}
const unavailable = { status: 503, body: "unavailable" };
function order(a: Awaited<ReturnType<typeof open>>) {
  return a
    .requests()
    .map((r) =>
      r.body
        ?.match(/原稿(\d)第(\d)章/)
        ?.slice(1)
        .join(""),
    )
    .join(",");
}
test("拆书跨书混合批次同时重试两本书，第四个名额后先重试失败章，前文互不串用", async () => {
  let calls = 0;
  const a = await open("../../App.tsx", {
    ...options,
    storage: seed(),
    network: {
      [api]: () => {
        const code = [0, 21, 0, 23, 11, 22, 24, 25][calls++];
        return code ? answer(Math.floor(code / 10), code % 10) : unavailable;
      },
    },
  });
  await a.waitUntil(() => !a.storage()[keyA] && !a.storage()[keyB]);
  expect(order(a)).toBe("11,21,22,23,11,22,24,25");
  const req = a.requests();
  expect(req[4].body!.includes("已读2")).toBe(false);
  expect(req[5].body!.includes("已读2第1章")).toBe(true);
  expect(req[5].body!.includes("已读2第3章")).toBe(false);
  expect(req[6].body!.includes("已读2第3章")).toBe(true);
  const saved = JSON.parse(a.storage()["library.v1"]!).books;
  expect(saved[0].chapters[0].agentPace.oneLine).toBe("已读1第1章");
  expect(
    saved[1].chapters.every(
      (c: any, i: number) => c.agentPace.oneLine === "已读2第" + (i + 1) + "章",
    ),
  ).toBe(true);
});
test("拆书跨书批次在下一轮中断后重开，不重发另一部作品已成功的后章", async () => {
  let calls = 0;
  const a = await open("../../App.tsx", {
    ...options,
    storage: seed(),
    network: {
      [api]: () => {
        const code = [0, 21, 0, 23, 11][calls++];
        return code
          ? answer(Math.floor(code / 10), code % 10, calls === 5 ? 5000 : 10)
          : unavailable;
      },
    },
  });
  await a.waitUntil(() => a.requests().length === 5);
  await a.quitRequest();
  expect(a.quit()).toBe(true);
  const saved = a.storage();
  expect(JSON.parse(saved[keyB]!).history).toBe("seS");
  let i = 0;
  const b = await open("../../App.tsx", {
    ...options,
    storage: saved,
    network: {
      [api]: () => {
        const code = [11, 22, 24, 25][i++];
        return answer(Math.floor(code / 10), code % 10);
      },
    },
  });
  await b.waitUntil(() => !b.storage()[keyA] && !b.storage()[keyB]);
  expect(order(b)).toBe("11,22,24,25");
});
test("拆书服务故障按混合四章整体暂停，不再请求第五章", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    storage: seed([1, 2, 3]),
    network: { [api]: () => unavailable },
  });
  await a.waitUntil(() => a.requests().length === 4);
  await a.wait(950);
  expect(order(a)).toBe("11,21,22,31");
  expect(JSON.parse(a.storage()[keyA]!).history).toBe("e");
  expect(JSON.parse(a.storage()[keyB]!).history).toBe("ee");
  expect(JSON.parse(a.storage()[queueKey(3)]!).history).toBe("E");
});
test("混合批次取消前一本正在请求的书，后一本继续，停止不计重试", async () => {
  let n = 0;
  const a = await open("../../App.tsx", {
    ...options,
    storage: seed([1, 2]),
    network: {
      [api]: () => (++n === 1 ? answer(1, 1, 12000) : answer(2, n - 1)),
    },
  });
  await a.waitUntil(() => a.requests().length === 1);
  await a.press("id:rail-竞品拆书");
  if (!a.shows("停止后续生成并丢弃本次返回")) await a.press("id:studyTask-1");
  await a.press("停止后续生成并丢弃本次返回");
  await a.waitUntil(() => !a.storage()[keyB]);
  expect(order(a)).toBe("11,21,22");
  expect(!!a.storage()[keyA]).toBe(false);
  const saved = JSON.parse(a.storage()["library.v1"]!).books;
  expect(!!saved[0].chapters[0].agentPace).toBe(false);
  expect(saved[1].chapters.every((c: any) => c.agentPace)).toBe(true);
});
test("混合批次用量包含成功章节的纠错请求，不把未报告的用量当成估计值", async () => {
  let n = 0;
  const a = await open("../../App.tsx", {
    ...options,
    storage: seed([1, 1]),
    network: {
      [api]: () => {
        n++;
        if (n === 3) return answer(2, 1);
        return {
          body: {
            done: true,
            prompt_eval_count: 100,
            eval_count: 20,
            response:
              n === 1
                ? "{}"
                : JSON.stringify({
                    narrativeOrder: 1,
                    oneLine: "第一章",
                    events: [],
                    facts: [],
                    hooks: [],
                    knowledge: [],
                    payoffs: [],
                    threads: [],
                    stateChanges: [],
                    emotion: { open: "静", peak: "喜", close: "念" },
                  }),
          },
        };
      },
    },
  });
  await a.waitUntil(() => !a.storage()[keyA] && !a.storage()[keyB]);
  await a.press("id:rail-竞品拆书");
  if (a.shows("id:studyMore")) await a.press("新建拆书");
  await a.waitFor("本机索引 · 2 本书 · 1 批");
  await a.waitFor(
    "已保存章节用量 · 输入 200 · 输出 40 tokens（部分请求未报告用量）",
  );
  expect(order(a)).toBe("11,11,21");
});
