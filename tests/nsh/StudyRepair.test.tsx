import { initial, chapter } from "../../src/core/library";
import { newStudyProject } from "../../src/core/studyCheckpoint";
import { open, test, expect } from "nsh/test";
import { studyHash } from "../../src/exchange/breakdown";
import { queueKey, queueIndex } from "../../src/core/indexQueue";

async function start(pending = false) {
  const d = initial();
  delete d.starterId;
  const b = d.books[0];
  b.name = "白露渡";
  b.studySource = true;
  b.studyProject = { ...newStudyProject(), legacyParser: true };
  b.chapters = ["第一章 雾起", "第二章 离岸", "第四章 归来"].map((title, i) => {
    const c = chapter(i + 1);
    c.title = title;
    c.studyChapterId = -21 - i;
    c.body = [
      "晨雾遮住了渡口。",
      "渡船已经离岸。\n第三章 谁在等船？\n岸上只剩下一个人。",
      "归客把旧船票放在窗台。",
    ][i];
    c.agentPace = {
      key: studyHash(JSON.stringify({ 章题: title, 正文: c.body })),
      oneLine: [
        "雾中的钟声引出渡船。",
        "乘客发现岸边的陌生人。",
        "旧船票上的字迹揭开谜底。",
      ][i],
      payoffPeak: 0,
      payoffCount: 0,
      payoffTypes: [],
      info: 0,
      details: {
        events: [c.body.split("\n")[0]],
        hooks: [],
        planted: [],
        paid: [],
        payoffs: [],
      },
    };
    return c;
  });
  if (pending) delete b.chapters[1].agentPace;
  const raw = JSON.stringify(d);
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1360,
    height: 880,
    network: {
      "POST http://127.0.0.1:11434/api/generate": () => ({
        status: 503,
        body: "unavailable",
      }),
    },
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      ...(pending
        ? {
            "model.local.scene.agent_indexer": "local-test",
            [queueKey(b.localBookId)]: JSON.stringify(
              queueIndex(b, "local-test", [2], studyHash),
            ),
          }
        : {}),
    },
  });
  await a.waitFor("已保存");
  await a.wait(320);
  await a.press("id:rail-竞品拆书");
  await a.waitFor("进入拆解工作台");
  await a.wait(320);
  await a.press("进入拆解工作台");
  await a.waitFor("查看拆书结果");
  await a.wait(320);
  await a.press("查看拆书结果");
  await a.waitFor("检查并修复分章");
  await a.wait(320);
  return a;
}
test("修复分章会保留两张卡、旧目录和原文，工作台和存档同步切换", async () => {
  const a = await start();
  await a.press("检查并修复分章");
  await a.waitFor("《白露渡》已生成 2/4 章的章节卡。");
  await a.wait(550);
  expect(a.shows("检查并修复分章")).toBe(false);
  expect(a.shows("乘客发现岸边的陌生人。")).toBe(false);
  for (const key of ["library.v1", "library.v1.backup"]) {
    const b = JSON.parse(a.storage()[key]).books[0];
    expect(b.chapters[2].title).toBe("第三章 谁在等船？");
    expect(b.chapters[3].studyChapterId).toBe(-23);
    expect(
      JSON.parse(b.studyProject.repairHistory).removed[0].studyChapterId,
    ).toBe(-22);
  }
  await a.press("id:closeStudyResults");
  await a.waitFor("第三章 谁在等船？");
  await a.wait(350);
  expect(a.requests().length).toBe(0);
});
test("有待处理索引队列时拒绝修复", async () => {
  const a = await start(true);
  await a.press("检查并修复分章");
  await a.waitFor("请先取消此书的索引队列，再修复分章。已拆结果会保留。");
  expect(JSON.parse(a.storage()["library.v1"]).books[0].chapters.length).toBe(
    3,
  );
});

test("修复中取消不发布临时目录", async () => {
  const a = await start();
  await a.press("检查并修复分章");
  await a.waitFor("id:cancelStudyRepair");
  await a.press("id:cancelStudyRepair");
  await a.waitFor("已取消，原目录未修改");
  expect(JSON.parse(a.storage()["library.v1"]).books[0].chapters.length).toBe(
    3,
  );
});
