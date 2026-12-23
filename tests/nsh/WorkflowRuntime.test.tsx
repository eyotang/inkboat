import { open, expect, test } from "nsh/test";
import {
  initial,
  book,
  chapter,
  decode,
  type Library,
} from "../../src/core/library";
const options = { platform: "macos" as const, width: 820, height: 650 };
function storage(n = 1, dynamic = false) {
  const lib = initial(),
    owner = lib.books[0];
  lib.books.push({ ...book(2), name: "旁观作品", localBookId: 2 });
  lib.lastBookId = 2;
  owner.workflowModel = "first";
  owner.name = "发起作品";
  owner.prosePlan = {
    perspective: "第三人称",
    settings: "旧港",
    volumes: [
      { title: "第一卷", summary: "封港", chapterCount: n },
      ...(dynamic
        ? [{ title: "第二卷", summary: "开港", chapterCount: 1 }]
        : []),
    ],
    targetWords: "20000",
    chapterTargetWords: "60",
    writingRules: "主角为掌灯人",
  };
  owner.volumeNames = owner.prosePlan.volumes.map((v) => v.title);
  owner.chapters = Array.from({ length: n }, (_, i) => ({
    ...chapter(i + 1),
    prosePlan: { summary: "抵港", detail: "灯灭", expanded: true },
  }));
  return { "library.v1": JSON.stringify(lib) };
}
async function launch(saved: Record<string, string>) {
  const a = await open("./WorkflowProbe.tsx", { ...options, storage: saved });
  await a.waitFor("已保存");
  return a;
}
type App = Awaited<ReturnType<typeof launch>>;
function read(a: App): Library {
  return decode(a.storage()["library.v1"]);
}
async function wait(a: App, label: string) {
  await a.waitFor(label);
  await a.wait(260);
}
test("动态空卷按卷补章纲、细纲、修订和故事状态候选，正文不会二次计数", async () => {
  const a = await launch(storage(1, true));
  await a.press("启动");
  await wait(a, "succeeded");
  const b = read(a).books[0];
  expect(b.chapters.length).toBe(2);
  expect(b.chapters[1].volume).toBe("第二卷");
  expect(b.chapters[1].prosePlan?.detail.includes("远处")).toBe(true);
  expect(
    b.chapters.every(
      (c) => c.body.includes("掌灯人") && !!c.proposedPage && !c.step,
    ),
  ).toBe(true);
  expect(b.workflow?.finishedChapters).toBe(2);
  expect(b.workflow?.progress).toBe(100);
  expect(b.workflow?.remainingChapters).toBe(0);
  expect(b.workflow?.storyLinks?.length).toBe(2);
  await a.waitFor("读取前章故事状态");
  expect(b.workflow?.totalGeneratedWords).toBe(
    b.chapters.reduce((s, c) => s + c.body.length, 0),
  );
  expect(a.requests().length).toBe(0);
});
test("同书互斥、切书后台运行、迟到请求和调用记录归属", async () => {
  const a = await launch(storage(2));
  await a.press("停流");
  await a.press("启动");
  await a.waitFor("挂起1");
  await a.press("启动");
  await a.press("手动");
  await a.press("改模型");
  await a.press("切书");
  await a.press("正常");
  await a.press("放行");
  await wait(a, "调用2");
  const [source, other] = read(a).books;
  expect(source.workflow?.status).toBe("succeeded");
  expect(source.chapters.every((c) => !!c.body && !c.step)).toBe(true);
  expect(other.chapters[0].body).toBe("");
  const records = JSON.parse(a.storage()["ai.invocations.v1"]);
  expect(records.every((r: { bookId: number }) => r.bookId === 1)).toBe(true);
  expect(
    records
      .filter((r: { task: string }) => r.task === "建书·正文")
      .map((r: { model: string }) => r.model)
      .join("-"),
  ).toBe("second-first");
});
test("暂停即存稿，恢复读取修改稿，迟到分片不能替换已生成章节", async () => {
  const a = await launch(storage());
  await a.press("停流");
  await a.press("启动");
  await a.waitFor("挂起1");
  await a.press("暂停");
  await wait(a, "paused");
  expect(read(a).books[0].chapters[0].body).toBe("半章在此。");
  await a.press("编辑");
  await a.press("短文");
  await a.press("恢复");
  await wait(a, "review_required");
  await a.press("放行");
  await a.wait(300);
  const b = read(a).books[0];
  expect(b.chapters[0].body).toBe("作者新稿。\n旧港。");
  expect(b.workflow?.totalGeneratedWords).toBe(8);
  expect(b.workflow?.review?.issues.length! > 0).toBe(true);
});
test("断网落盘，清空正文后重开不自动请求，恢复时从空稿开始", async () => {
  const a = await launch(storage());
  await a.press("断网");
  await a.press("启动");
  await wait(a, "failed");
  expect(read(a).books[0].chapters[0].body).toBe("半章在此。");
  await a.press("清空");
  await a.wait(300);
  const cold = await launch(a.storage());
  await cold.waitFor("调用0");
  await cold.press("短文");
  await cold.press("恢复");
  await wait(cold, "review_required");
  expect(read(cold).books[0].chapters[0].body).toBe("旧港。");
});
test("生成中手改保护当前稿，关窗中断落盘并可重启续写", async () => {
  const a = await launch(storage());
  await a.press("停流");
  await a.press("启动");
  await a.waitFor("挂起1");
  await a.press("编辑");
  await a.press("放行");
  await wait(a, "failed");
  expect(read(a).books[0].chapters[0].body).toBe("作者新稿。");
  await a.press("恢复");
  await a.waitFor("挂起1");
  await a.press("关窗");
  await wait(a, "interrupted");
  const cold = await launch(a.storage());
  expect(read(cold).books[0].chapters[0].body).toBe("作者新稿。\n半章在此。");
  await cold.press("恢复");
  await wait(cold, "succeeded");
});
test("质检堵住下一章，可拒绝或采纳新剧情，保留旧稿快照并续写其余章", async () => {
  const a = await launch(storage(2));
  await a.press("短文");
  await a.press("启动");
  await wait(a, "review_required");
  expect(read(a).books[0].chapters[1].body).toBe("");
  await a.press("换剧情");
  await wait(a, "请确认新章纲");
  expect(read(a).books[0].chapters[0].title).toBe("第1章");
  await a.press("丢弃");
  await a.press("换剧情");
  await wait(a, "请确认新章纲");
  await a.press("正常");
  await a.press("确认");
  await wait(a, "succeeded");
  const b = read(a).books[0];
  expect(b.chapters[0].title).toBe("潮来");
  expect(b.chapters[0].history.includes("旧港。")).toBe(true);
  expect(b.workflow?.finishedChapters).toBe(2);
  expect(b.chapters[1].body.includes("旧港")).toBe(true);
});
test("单章重写单独确认，接受后补充规则，不写空白邻章", async () => {
  const input = storage(2);
  const lib = decode(input["library.v1"]);
  lib.books[0].chapters[0].body = "原文";
  const a = await launch({ "library.v1": JSON.stringify(lib) });
  await a.press("单章");
  await wait(a, "review_required");
  await a.press("接受");
  await wait(a, "succeeded");
  const b = read(a).books[0];
  expect(b.chapters[1].body).toBe("");
  expect(b.chapters[0].history.includes("原文")).toBe(true);
  expect(b.prosePlan?.writingRules?.includes("\n主角为掌灯人")).toBe(true);
});
test("换剧情途中暂停只回到待确认，迟到章纲不能改动当前稿", async () => {
  const a = await launch(storage());
  await a.press("短文");
  await a.press("启动");
  await a.waitFor("review_required");
  await a.press("停流");
  await a.press("换剧情");
  await a.waitFor("挂起1");
  await a.press("暂停");
  await a.press("恢复");
  await a.press("放行");
  await wait(a, "review_required");
  const b = read(a).books[0];
  expect(b.workflow?.plot).toBe(undefined);
  expect(b.chapters[0].body).toBe("旧港。");
  await a.waitFor("调用1");
});
test("章纲待确认期间有手改则拒绝写入，丢弃单章重写恢复原章题和细纲", async () => {
  const input = storage();
  const lib = decode(input["library.v1"]);
  lib.books[0].chapters[0].body = "原文";
  const a = await launch({ "library.v1": JSON.stringify(lib) });
  await a.press("单换");
  await a.waitFor("请确认新章纲");
  await a.press("编辑");
  await a.press("确认");
  await wait(a, "原稿或章纲已修改，已保留当前版本。请丢弃候选后重新调整。");
  expect(read(a).books[0].chapters[0].body).toBe("作者新稿。");
  await a.press("丢弃");
  await a.press("单换");
  await a.waitFor("请确认新章纲");
  await a.press("确认");
  await wait(a, "请确认第1章");
  expect(read(a).books[0].chapters[0].title).toBe("潮来");
  const cold = await launch(a.storage());
  await cold.press("还原");
  await wait(cold, "canceled");
  const c = read(cold).books[0].chapters[0];
  expect(c.body).toBe("作者新稿。");
  expect(c.title).toBe("第1章");
  expect(c.prosePlan?.detail).toBe("灯灭");
});
test("润色先预览再更新段落，原稿改变后不能采纳过期候选", async () => {
  const a = await launch(storage());
  await a.press("短文");
  await a.press("启动");
  await a.waitFor("review_required");
  await a.press("润色");
  await wait(a, "暮色已深。");
  expect(read(a).books[0].chapters[0].body).toBe("旧港。");
  const cold = await launch(a.storage());
  await a.press("编辑");
  await a.press("采用");
  await wait(a, "采用失败");
  expect(read(a).books[0].chapters[0].body).toBe("作者新稿。");
  await cold.press("润色");
  await cold.waitFor("暮色已深。");
  await cold.press("采用");
  await wait(cold, "采用成功");
  expect(read(cold).books[0].chapters[0].body).toBe("暮色已深。");
  expect(read(cold).books[0].workflow?.status).toBe("review_required");
});
test("强退前仅有流式断点时，重开静止，用户继续后保留未提交的前缀", async () => {
  const a = await launch(storage());
  await a.press("停流");
  await a.press("启动");
  await wait(a, "挂起1");
  expect(read(a).books[0].chapters[0].body).toBe("");
  const b = await launch(a.storage());
  await b.waitFor("interrupted");
  await b.waitFor("调用0");
  await b.press("短文");
  await b.press("恢复");
  await wait(b, "review_required");
  expect(read(b).books[0].chapters[0].body).toBe("半章在此。\n旧港。");
});
