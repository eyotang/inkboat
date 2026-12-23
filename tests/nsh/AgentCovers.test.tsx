import { open, test, expect } from "nsh/test";
import { initial, decode } from "../../src/core/library";
import { coverBrief } from "../../src/core/coverBrief";
import { newAgentCoverTask, coverInterrupted } from "../../src/core/agentCoverTask";

const options = { width: 1216, height: 846, platform: "macos" as const };
const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
function fixture(status: "completed" | "running", applied = false) {
  const data = initial(),
    b = data.books[0];
  b.name = "浮灯";
  const row = newAgentCoverTask(
    b.name,
    "1",
    coverBrief({ prompt: "海上有灯", summary: "海上月色" }),
  );
  row.status = status;
  if (status === "completed") row.imageUrl = png;
  if (applied) {
    row.appliedAt = Date.now();
    b.coverOverride = png;
  }
  b.agentCovers = [row];
  b.runs = [
    {
      task: "写作对话",
      model: "fixture",
      time: Date.now(),
      inputTokens: 0,
      outputTokens: 0,
      applied: false,
      agentTaskId: row.id,
      agentMode: "tools",
      turn: { thread: "1", question: "做一张封面" },
      output: "已开始生成《浮灯》的封面。",
    },
  ];
  const raw = JSON.stringify(data);
  return { "library.v1": raw, "library.v1.backup": raw };
}
for (const applied of [false, true]) {
  test(
    applied
      ? "已采用的封面重新查看不再提示覆盖"
      : "重启后未采用封面可再次预览，不请求模型也不自动改封面",
    async () => {
      const a = await open("../../App.tsx", {
        ...options,
        storage: fixture("completed", applied),
        width: applied ? 650 : 1216,
      });
      await a.waitFor("已保存");
      await a.press("Agent 写作");
      const button = applied ? "查看封面" : "预览并采用";
      await a.waitFor(button);
      await a.press(button);
      await a.waitFor("想换一张，在对话里说你想怎么改。");
      expect(a.shows("采用为封面")).toBe(!applied);
      expect(a.requests().length).toBe(0);
      const book = decode(a.storage()["library.v1"]!).books[0];
      expect(book.coverOverride).toBe(applied ? png : null);
      expect(book.agentCovers![0].imageUrl).toBe(png);
    },
  );
}
test("重启不重放在途生图任务，保留失败状态", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    storage: fixture("running"),
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.waitFor(coverInterrupted);
  await a.waitFor("已保存");
  const task = decode(a.storage()["library.v1"]!).books[0].agentCovers![0];
  expect(task.status).toBe("failed");
  expect(task.imageUrl).toBe(undefined);
  expect(a.requests().length).toBe(0);
});
test("当前已有作品封面，采用前还可放弃替换并保留两张图", async () => {
  const previous = decode(fixture("completed")["library.v1"]);
  previous.books[0].coverOverride = png;
  const raw = JSON.stringify(previous);
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.waitFor("预览并采用");
  await a.press("预览并采用");
  await a.waitFor("采用为封面");
  await a.press("采用为封面");
  await a.waitFor("确认替换封面");
  await a.press("保留原封面");
  await a.waitFor("采用为封面");
  const saved = decode(a.storage()["library.v1"]!).books[0];
  expect(saved.coverOverride).toBe(png);
  expect(saved.agentCovers![0].imageUrl).toBe(png);
  expect(saved.agentCovers![0].appliedAt).toBe(undefined);
  expect(a.requests().length).toBe(0);
});
