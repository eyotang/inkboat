import { open, test, expect } from "nsh/test";
import { initial, chapter, book } from "../../src/core/library";

const route = "POST http://127.0.0.1:11434/api/generate";
async function launch(delays: number[]) {
  const data = initial();
  delete data.starterId;
  data.books = ["潮声", "星火"].map((name, i) => ({
    ...book(i + 1),
    name,
    studySource: true,
    localBookId: i + 1,
    chapters: ["初见", "归来"].map((title, j) => ({
      ...chapter(j + 1),
      title,
      body: name + title,
    })),
  }));
  let calls = 0;
  const a = await open("../../App.tsx", {
    width: 1320,
    height: 875,
    platform: "macos",
    storage: { "library.v1": JSON.stringify(data) },
    network: {
      [route]: () => {
        const n = calls++;
        return {
          body: '{"done":true,"response":',
          parts: [
            {
              body:
                JSON.stringify(JSON.stringify({ summary: "生成结果" + n })) +
                "}",
              delay: delays[n] ?? 20,
            },
          ],
        };
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("id:rail-竞品拆书");
  await a.press("进入拆解工作台");
  await a.type("id:studyModel", "fixture");
  await a.press("id:studyBatch");
  await a.press("确认拆解");
  await a.waitFor("正在生成 1 / 2");
  await a.press("新建拆书");
  return a;
}
test("两本书交错生成，下一章和调用账本仍归原书，后台结束不覆盖当前进度", async () => {
  const a = await launch([1350, 2400, 50]);
  await a.press("拆书历史");
  await a.press("继续拆书 · 星火");
  await a.waitFor("星火初见");
  expect(a.value("id:studyModel")).toBe("");
  await a.type("id:studyModel", "fixture-other");
  await a.press("继续拆解");
  await a.press("确认拆解");
  await a.waitFor("正在生成 1 / 1");
  await a.press("新建拆书");
  await a.waitFor("《潮声》正在后台拆解");
  await a.waitFor("《星火》正在后台拆解");
  await a.press("拆书历史");
  await a.waitFor("已拆解 2 / 2 章 · 100%");
  await a.waitFor("拆解中");
  await a.press("继续拆书 · 星火");
  await a.waitFor("正在生成 1 / 1");
  await a.waitFor("生成结果1");
  await a.waitFor("已保存 1 份拆解结果");
  const lib = JSON.parse(a.storage()["library.v1"]!);
  expect(lib.index).toBe(1);
  expect(lib.books[0].runs.length).toBe(2);
  expect(lib.books[1].runs.length).toBe(1);
  expect(lib.books[0].runs[0].output.includes("生成结果2")).toBe(true);
  expect(lib.books[1].runs[0].output.includes("生成结果1")).toBe(true);
  expect(a.requests().length).toBe(3);
  for (const [i, body] of ["潮声初见", "星火初见", "潮声归来"].entries())
    expect(a.requests()[i].body!.includes(body)).toBe(true);
  expect(a.requests().map(r => JSON.parse(r.body!).model).join(",")).toBe("fixture,fixture-other,fixture");
  const records = JSON.parse(a.storage()["ai.invocations.v1"]!);
  expect(
    records.filter((r: any) => r.bookId === 1 && r.book === "潮声").length,
  ).toBe(2);
  expect(
    records.filter((r: any) => r.bookId === 2 && r.book === "星火").length,
  ).toBe(1);
});
test("返回另一个正在处理的项目只取消该书，其他项目继续", async () => {
  const a = await launch([2500, 1350]);
  await a.press("拆书历史");
  await a.press("继续拆书 · 星火");
  await a.type("id:studyModel", "fixture-other");
  await a.press("继续拆解");
  await a.press("确认拆解");
  await a.waitFor("正在生成 1 / 1");
  await a.press("新建拆书");
  await a.press("id:studyTask-1");
  await a.waitFor("正在生成 1 / 2");
  await a.press("停止拆解");
  await a.waitFor("已取消，保留已完成的章节卡");
  await a.press("新建拆书");
  await a.press("id:studyTask-2");
  await a.waitFor("生成结果1");
  await a.wait(1400);
  const lib = JSON.parse(a.storage()["library.v1"]!);
  expect(lib.books[0].runs.length).toBe(0);
  expect(lib.books[0].chapters.some((c: any) => c.studyWork)).toBe(false);
  expect(lib.books[1].runs.length).toBe(1);
  expect(a.requests().length).toBe(2);
});

test("同时生成时退出，两本保留断点，重开时均不自动请求", async () => {
  const a = await launch([3000, 3000]);
  await a.press("拆书历史");
  await a.press("继续拆书 · 星火");
  await a.type("id:studyModel", "fixture-other");
  await a.press("继续拆解");
  await a.press("确认拆解");
  await a.waitFor("正在生成 1 / 1");
  await a.wait(100);
  expect(a.requests().length).toBe(2);
  await a.quitRequest();
  expect(a.quit()).toBe(true);
  const saved = a.storage();
  expect(saved["library.v1"]).toBe(saved["library.v1.backup"]);
  const lib = JSON.parse(saved["library.v1"]!);
  expect(
    lib.books[0].chapters.filter((c: any) => c.studyWork?.state === "pending")
      .length,
  ).toBe(2);
  expect(
    lib.books[1].chapters.filter((c: any) => c.studyWork?.state === "pending")
      .length,
  ).toBe(1);
  const b = await open("../../App.tsx", {
    width: 1320,
    height: 875,
    platform: "macos",
    network: {},
    storage: saved,
  });
  await b.waitFor("已保存");
  await b.press("id:rail-竞品拆书");
  await b.press("拆书历史");
  await b.waitFor("共 2 条记录");
  expect(b.texts().filter((t) => t === "失败").length).toBe(2);
  await b.press("继续拆书 · 潮声");
  await b.press("id:studyMore");
  await b.waitFor("预览续拆 2 章");
  await b.press("id:studySwitch");
  await b.waitFor("id:studySearch");
  await b.press("继续拆书 · 星火");
  await b.press("id:studyMore");
  await b.waitFor("预览续拆 1 章");
  expect(b.requests().length).toBe(0);
});
