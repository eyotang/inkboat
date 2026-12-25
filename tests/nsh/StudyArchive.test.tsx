import { open, test, expect } from "nsh/test";
import { initial, book } from "../../src/core/library";
import { exportArchive, pack, unpack } from "../../src/exchange/archive";
import { studyFile, encodeStudies } from "../../src/exchange/studyArchive";
import { projectZip } from "../../src/exchange/breakdown";
const main = "/合成测试/inkboat-library.json";
const opts = { width: 1512, height: 1000, platform: "macos" as const };
const project = {
  id: -19,
  author: "霜桥",
  tags: ["烟雨"],
  mood: "清冷",
  names: [],
  created: "2025-02-04T00:00:00Z",
  updated: "2025-02-05T06:12:00Z",
};
function fixture() {
  const p = unpack(exportArchive(initial()));
  const chapters = [
    { id: -10, title: "风灯", sortNo: 1, status: "done" },
    { id: -11, title: "河岸", sortNo: 2, status: "processing" },
  ];
  p.files[studyFile] = encodeStudies([
    {
      key: "project:-19",
      value: {
        ...project,
        title: "古渡",
        chapters,
        createTime: project.created,
        updateTime: project.updated,
      },
    },
    {
      key: "content:-10",
      value: {
        chapterId: -10,
        projectId: -19,
        paragraphs: ["旧灯"],
        analysis: {
          summary: "雾起",
          outline: [{ id: 1, title: "灯笼", range: "1-1段", text: "开场" }],
        },
        paragraphInsightIds: [1],
      },
    },
    {
      key: "content:-11",
      value: {
        chapterId: -11,
        projectId: -19,
        paragraphs: ["水面倒影"],
        analysis: null,
        paragraphInsightIds: [null],
      },
    },
  ]);
  return pack(p);
}
async function stage(merge = false, fail = false) {
  const d = initial();
  d.books[0].name = "原创";
  if (merge) {
    const b = book(2);
    b.studySource = true;
    b.studyProject = project;
    b.name = "本机拆书";
    b.localBookId = 2;
    b.chapters[0].body = "旧稿";
    d.books.push(b);
  }
  const raw = JSON.stringify(d);
  const a = await open("../CenterSyncHarness.tsx", {
    ...opts,
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      "fixture-safety": JSON.stringify([...fixture()]),
      "font.commitFail": fail ? "1" : "",
    },
  });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("id:settings-sync");
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() =>
    a.texts().some((t) => t.includes("合并保留本机同编号项目")),
  );
  expect(
    (a.storage()[main] ?? a.storage()["library.v1"]).includes("水面倒影"),
  ).toBe(false);
  if (merge) await a.press("合并到现有数据");
  await a.press("开始恢复");
  if (!merge) await a.press("确认完整覆盖");
  return a;
}
test("恢复后重开工作台按作者、标签查找，重试只提交中断章节", async () => {
  const a = await stage();
  await a.waitFor("恢复拆书项目 1 个。");
  await a.waitFor("1 章拆解失败或中断，可在工作台重试。");
  await a.press("id:sync-finish");
  await a.waitUntil(() => !a.shows("id:settings-sync"));
  const raw = a.storage()[main];
  expect(JSON.parse(raw).books.length).toBe(2);
  const app = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": raw, "library.v1.backup": raw },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: {
          response: JSON.stringify({ summary: "舟至", score: 4 }),
          done: true,
        },
      },
    },
  });
  await app.waitFor("已保存");
  await app.press("id:quick-竞品拆书");
  await app.press("拆书历史");
  for (const term of ["烟雨", "霜桥", "-19"]) {
    await app.type("id:studySearch", term);
    await app.waitFor("继续拆书 · 古渡");
    await app.clear("id:studySearch");
  }
  await app.press("继续拆书 · 古渡");
  await app.waitFor("雾起");
  await app.press("id:studyNode-1");
  expect(app.accessibility("id:studyPassage-1-0")?.selected).toBe(true);
  await app.type("id:studyModel", "fixture");
  await app.press("id:studyMore");
  await app.press("预览续拆 1 章");
  expect(app.requests().length).toBe(0);
  await app.press("确认拆解");
  await app.waitFor("已保存 1 份拆解结果");
  expect(app.requests().length).toBe(1);
  expect(app.requests()[0].body!.includes("水面倒影")).toBe(true);
  expect(app.requests()[0].body!.includes("旧灯")).toBe(false);
  await app.waitFor("生成全书报告");
  await app.waitFor("已保存");
  await app.waitUntil(() => app.storage()["library.v1"].includes("舟至"));
  const copy = JSON.parse(app.storage()["library.v1"]).books[1];
  expect(copy.chapters[1].studyWork).toBe(undefined);
  expect(copy.chapters[1].studyChapterId).toBe(-11);
  await a.press("设置");
  await a.press("id:settings-sync");
  await a.press("恢复覆盖前快照");
  await a.press("完整覆盖");
  await a.press("确认完整覆盖");
  await a.waitFor("作品总数 1");
  expect(JSON.parse(a.storage()[main]).books[0].name).toBe("原创");
});
test("整库合并同项目只保留本机，同时追加普通作品", async () => {
  const a = await stage(true);
  await a.waitFor("保留本机同编号拆书项目 1 个。");
  const d = JSON.parse(a.storage()[main]);
  expect(d.books.length).toBe(3);
  expect(d.books[1].chapters[0].body).toBe("旧稿");
  expect(a.storage()[main].includes("水面倒影")).toBe(false);
});
test("写入失败不引入项目", async () => {
  const a = await stage(false, true);
  await a.waitUntil(() => a.texts().some((t) => t.includes("恢复未提交")));
  expect(
    JSON.parse(a.storage()[main] ?? a.storage()["library.v1"]).books.length,
  ).toBe(1);
});
test("手动另建相同项目两次获得不同项目和章节编号", async () => {
  const d = initial();
  d.books[0].name = "原稿";
  const b = book(2);
  b.name = "船";
  b.studyProject = project;
  b.chapters[0].body = "港口";
  b.chapters[0].studyChapterId = -10;
  const bytes = projectZip(b);
  const a = await open("../../App.tsx", {
    ...opts,
    storage: { "library.v1": JSON.stringify(d) },
  });
  a.onPick(() => [{ name: "拆书.zip", data: bytes }]);
  await a.waitFor("已保存");
  await a.press("id:quick-竞品拆书");
  await a.press("进入拆解工作台");
  for (let n = 2; n <= 3; n++) {
    await a.press("id:studyMore");
    await a.press("项目交换");
    await a.press("选择砚舟拆书 ZIP");
    await a.press("另建项目 1 · 船 · 1 章");
    await a.waitUntil(
      () => JSON.parse(a.storage()["library.v1"]).books.length === n,
    );
  }
  const saved = JSON.parse(a.storage()["library.v1"]).books;
  expect(saved[1].studyProject.id === saved[2].studyProject.id).toBe(false);
  expect(
    saved[1].chapters[0].studyChapterId === saved[2].chapters[0].studyChapterId,
  ).toBe(false);
});
