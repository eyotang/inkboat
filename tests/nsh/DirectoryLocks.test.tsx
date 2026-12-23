import { expect, open, test } from "nsh/test";
import { chapter, decode, initial } from "../../src/core/library";
import { recycleSection, sectionAt } from "../../src/core/sections";
import { createTask } from "../../src/core/workflowTask";

function fixture() {
  const data = initial(),
    b = data.books[0];
  b.workflowModel = "local";
  b.prosePlan = {
    perspective: "第三人称",
    settings: "海岛",
    targetWords: "3000",
    chapterTargetWords: "60",
    volumes: [{ title: "第一卷", summary: "潮来", chapterCount: 2 }],
  };
  b.volumeNames = ["第一卷", "前传"];
  b.chapters = [1, 2, 3].map((n) => ({
    ...chapter(n),
    workflowId: "chapter-" + n,
    prosePlan: { summary: "换班", detail: "接灯", expanded: true },
  }));
  b.chapters[0].body = "灯塔。";
  b.chapters[0].history = ["旧灯塔。"];
  b.chapters[0].workflowIncomplete = false;
  b.chapters[2].body = "另一稿。";
  recycleSection(b, sectionAt(b, "chapter", 2)!);
  return data;
}
function reviewing() {
  const data = fixture(),
    b = data.books[0];
  b.chapters[1].body = "夜航。";
  b.chapters[1].workflowIncomplete = true;
  b.workflow = {
    ...createTask("local", 1),
    status: "review_required",
    chapterNo: 2,
    totalChapters: 2,
    finishedChapters: 1,
    currentChapterTitle: b.chapters[1].title,
    currentChapterId: "chapter-2",
    review: { summary: "请作者确认", issues: [] },
  };
  return data;
}
function options(data = reviewing()) {
  const raw = JSON.stringify(data);
  return {
    platform: "macos" as const,
    width: 1400,
    height: 850,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: {},
  };
}
async function desk(data = reviewing(), delay = 0) {
  const a = await open("../../App.tsx", {
    ...options(data),
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done: true, response: "渡船到港。" },
        delay,
      },
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  return a;
}
type Desk = Awaited<ReturnType<typeof desk>>;
function locked(a: Desk) {
  for (const s of [
    "新建章节",
    "新建卷",
    "删除选中章节/分卷",
    "排序",
    "导入 / 导出",
    "id:section-volume-0",
    "id:section-chapter-1",
    "在卷中新建章节 · 第一卷",
  ])
    expect([s, a.shows(s)]).toEqual([s, false]);
  expect(a.shows("导出章节")).toBe(true);
}
async function read(a: Desk) {
  await a.wait(350);
  return decode(a.storage()["library.v1"]).books[0];
}

test("待确认禁目录写入，保留搜索切章、历史、全书和选章导出及回收稿查阅", async () => {
  const a = await desk();
  locked(a);
  await a.press("第一卷");
  await a.type("id:bookSearch", "第2章");
  await a.press("id:chapter-1");
  await a.press("id:chapter-1");
  expect(a.value("id:draft")).toBe("夜航。");
  expect(a.shows("id:directory-name")).toBe(false);
  await a.press("清除搜索");
  await a.rightClick("id:chapter-0");
  await a.waitFor("合并导出章节");
  expect(a.shows("历史版本")).toBe(true);
  expect(a.shows("侧边栏打开")).toBe(true);
  for (const label of ["编辑章节", "重命名", "提取章纲", "删除本章"])
    expect(a.shows(label)).toBe(false);
  await a.press("合并导出章节");
  expect(a.accessibility("id:transferChapter-0")?.selected).toBe(true);
  expect(a.accessibility("id:transferChapter-1")?.selected).toBe(false);
  await a.press("取消");
  await a.rightClick("id:volume-0");
  await a.waitFor("合并导出章节");
  for (const label of ["重命名", "分卷简介", "新建章节", "删除本卷"])
    expect(a.shows(label)).toBe(false);
  await a.keyboard.press("escape");
  await a.press("导出章节");
  await a.waitFor("导出");
  expect(a.shows("导入")).toBe(false);
  await a.press("导出");
  await a.waitFor("导出作品");
  await a.press("取消");
  await a.press("回收站");
  await a.waitFor("另一稿。");
  expect(a.shows("id:restore-section-0")).toBe(false);
  await a.press("关闭");
  const b = await read(a);
  expect(b.index).toBe(1);
  expect(b.chapters.map((c) => c.body)).toEqual(["灯塔。", "夜航。"]);
  expect(b.sectionTrash?.length).toBe(1);
  expect(a.requests().length).toBe(0);
});

test("工作流大纲中的章卷名保持只读，未写入的章纲仍能保存", async () => {
  const a = await desk();
  await a.press("自动生文");
  await a.waitFor("id:directory-progress-1");
  await a.press("id:workflow-大纲");
  for (const name of ["卷纲", "章纲"]) {
    await a.press("编辑" + name + " >> nth=0");
    const err = await a.type("id:workflowOutlineName", "错名").then(
      () => "",
      (e) => String(e),
    );
    expect(err.includes("not editable")).toBe(true);
    await a.type("id:workflowSynopsis", "补充");
    await a.press("保存" + name);
  }
  const b = await read(a);
  expect(b.volumeNames).toEqual(["第一卷", "前传"]);
  expect(b.chapters[0].title).toBe("第1章");
  expect(b.chapters[0].prosePlan?.summary).toBe("换班补充");
  expect(b.prosePlan?.volumes[0].summary).toBe("潮来补充");
  expect(b.workflow?.status).toBe("review_required");
  expect(a.requests().length).toBe(0);
});

test("生成时锁定普通目录，暂停后重新允许新卷、改名和选择导入", async () => {
  const a = await desk(fixture(), 12000);
  await a.press("自动生文");
  await a.press("开始生成");
  await a.waitFor("id:directory-progress-1");
  await a.waitFor("生成中");
  locked(a);
  await a.press("普通编辑");
  await a.waitFor("id:rail-妙笔");
  locked(a);
  await a.press("id:chapter-0");
  await a.press("自动生文");
  await a.press("暂停生成");
  await a.waitFor("继续生成");
  await a.waitFor("新建卷");
  await a.press("普通编辑");
  await a.press("导入 / 导出");
  await a.waitFor("导入");
  await a.keyboard.press("escape");
  await a.rightClick("id:chapter-0");
  await a.press("重命名");
  await a.type("id:directory-name", "日出");
  await a.keyboard.press("enter");
  const b = await read(a);
  expect(b.chapters[0].title).toBe("日出");
  expect(b.workflow?.status).toBe("paused");
});

test("目录命令在上锁后复核，旧版拖动、导入、移除、恢复和章卷名回调均无写入", async () => {
  const opts = options(fixture());
  const a = await open("../DirectoryLocksHarness.tsx", opts);
  await a.waitFor("已保存");
  await a.press("迟到提交");
  await a.waitFor("写入0次 · 请先暂停生成，再导入章节 · 没有新导入");
  await a.waitFor("请先暂停生成，再调整目录");
  await a.waitFor("请先暂停生成，再修改章名或卷名");
  await a.wait(300);
  expect(a.storage()["library.v1"]).toBe(opts.storage["library.v1"]);
  expect(a.requests().length).toBe(0);
});

test("恢复生成时自动撤下旧窗口，自动保存正文不阻碍同章导出", async () => {
  const a = await open("../DirectoryLocksHarness.tsx", options(fixture()));
  await a.waitFor("已保存");
  await a.press("预备");
  await a.waitFor("操作已准备");
  await a.press("恢复生成");
  await a.waitFor("操作已撤下");
  await a.press("后台保存后导出");
  await a.waitFor("导出第1章");
  const b = await read(a);
  expect(b.chapters[0].title).toBe("第1章");
  expect(b.chapters[1].body).toBe("潮声");
  expect(a.requests().length).toBe(0);
});
