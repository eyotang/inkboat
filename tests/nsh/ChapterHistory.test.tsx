import { expect, open, test } from "nsh/test";
import { initial } from "../../src/core/library";
import { versionTime } from "../../src/core/chapterVersions";
import { historyBook, versions } from "../historyBook";
import { editingBook } from "../editingBook";
const time = new Date(2026, 11, 21, 5, 40, 6).getTime();
const options = { width: 1512, height: 875, platform: "macos" as const };
const fixture = (data: ReturnType<typeof initial>) => {
  const raw = JSON.stringify(data);
  return { "library.v1": raw, "library.v1.backup": raw };
};
test("历史按正文版本及时间排序，逐行对比，缩放与取消后不改稿，确认回退可重开", async () => {
  const data = editingBook(),
    c = data.books[0].chapters[0],
    old = c.body;
  c.body = c.body.replaceAll("沈川", "沈青");
  c.history = ["较新的低版本", old, "老版", "更早稿"];
  c.versionBase = 3;
  c.versionMeta = [
    { remoteVersion: 1, createdAt: time + 7000 },
    {
      createdAt: time,
      remoteVersion: 3,
      source: "local",
      title: "第1章 旧港",
      remark: "全书替换前",
      modelCode: "fixture",
      reviewSnapshot: {
        requiresAction: true,
        issues: [{ message: "核对灯塔位置", blocking: true }],
      },
    },
    { remoteVersion: 3, createdAt: time - 2000 },
    null,
  ];
  const a = await open("../../App.tsx", { ...options, storage: fixture(data) });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("历史");
  await a.waitFor("id:historyModal");
  const rect = a.layout("id:historyModal")!;
  expect(rect.width).toBe(1360);
  expect(Math.abs(rect.height - 753) < 2).toBe(true);
  await a.waitFor("323 字");
  await a.waitFor("全书替换前");
  await a.waitFor(versionTime(time));
  await a.waitFor("当时审稿结果");
  await a.waitFor("需确认 · 核对灯塔位置");
  await a.press("id:historyDiff");
  await a.waitFor("与当前正文对比");
  await a.waitFor("id:historyLines");
  await a.press("id:historyItem-1");
  await a.press("id:historyPreview");
  await a.waitFor("老版");
  await a.press("id:historyItem-0");
  await a.drag("id:historyResize", { x: -100, y: -64 });
  expect(a.layout("id:historyModal")!.width < rect.width).toBe(true);
  await a.press("id:historyRestore");
  await a.waitFor("恢复历史版本");
  await a.keyboard.press("escape");
  expect(a.shows("id:historyConfirm")).toBe(false);
  expect(a.value("id:draft")).toBe(c.body);
  await a.press("id:historyRestore");
  expect(a.layout("id:historyPrompt")!.y).toBe(16);
  await a.press("id:historyConfirm");
  expect(a.shows("id:historyModal")).toBe(false);
  expect(a.value("id:draft")).toBe(old);
  await a.wait(470);
  const saved = JSON.parse(a.storage()["library.v1"]).books[0].chapters[0];
  expect(saved.title).toBe("第1章 旧港");
  expect(saved.history[0]).toBe(c.body);
  expect(saved.history[2]).toBe(old);
  expect(saved.versionMeta[0].remark).toBe("历史恢复前快照");
  const b = await open("../../App.tsx", { ...options, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  await b.press("历史");
  await b.waitFor("历史恢复前快照");
  await b.press("恢复上版");
  await b.press("确认恢复");
  expect(b.value("id:draft")).toBe(c.body);
  expect(a.requests().length + b.requests().length).toBe(0);
});
test("普通正文停笔自动留版，短稿和组词不留，重启后恢复基线并遵循份数", async () => {
  const lib = initial();
  lib.preferences.copies = 2;
  const a = await open("../../App.tsx", { ...options, storage: fixture(lib) });
  await a.waitFor("已保存");
  await a.press("继续写作");
  const short = "潮声".repeat(24);
  await a.paste("id:draft", { text: short });
  await a.wait(520);
  const read = () => JSON.parse(a.storage()["library.v1"]).books[0].chapters[0];
  expect(read().history.length).toBe(0);
  await a.compose("id:draft", "yegang");
  await a.wait(230);
  expect(read().history.length).toBe(0);
  await a.compose("id:draft", "");
  await a.type("id:draft", "夜港");
  await a.wait(540);
  expect(read().history).toEqual([short + "夜港"]);
  expect(read().versionMeta[0].remark).toBe("本地自动快照");
  expect(read().versionMeta[0].createdAt > 0).toBe(true);
  const b = await open("../../App.tsx", { ...options, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("继续写作");
  await b.type("id:draft", "舟");
  await b.wait(530);
  expect(
    JSON.parse(b.storage()["library.v1"]).books[0].chapters[0].history.length,
  ).toBe(1);
  await b.paste("id:draft", { text: "星".repeat(199) });
  await b.press("id:historyOpen");
  await b.waitFor("id:historyModal");
  await b.waitFor("250 字");
  await b.press("收起历史");
  await b.paste("id:draft", { text: "潮".repeat(200) });
  await b.wait(630);
  const saved = JSON.parse(b.storage()["library.v1"]).books[0].chapters[0];
  expect(saved.history.map((h: string) => h.length)).toEqual([450, 250]);
  expect(saved.versionMeta.length).toBe(2);
  expect(saved.formats.length).toBe(2);
  await b.press("id:historyOpen");
  await b.press("恢复上版");
  await b.press("确认恢复");
  expect(b.value("id:draft")).toBe(saved.history[1]);
  await b.press("id:historyOpen");
  await b.press("恢复上版");
  await b.press("确认恢复");
  expect(b.value("id:draft")).toBe(saved.history[0]);
});
test("生成中的章节可核对历史，不可覆盖正文", async () => {
  const data = initial(),
    c = data.books[0].chapters[0];
  c.body = "未完成正文";
  c.workflowIncomplete = true;
  c.history = ["草稿"];
  const app = await open("../../App.tsx", {
    ...options,
    storage: fixture(data),
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  await app.press("id:historyOpen");
  await app.press("与当前对比");
  await app.waitFor("id:historyLines");
  expect(app.enabled("id:historyRestore")).toBe(false);
  expect(app.enabled("role:button[恢复上版]")).toBe(false);
  expect(app.value("id:draft")).toBe(c.body);
  expect(app.requests().length).toBe(0);
});
test("停笔后立即右键另一章看历史，延时留版不使菜单失效且不会串章", async () => {
  const data = editingBook(),
    [a, b] = data.books[0].chapters;
  b.history = ["上一班灯塔值班记录"];
  const app = await open("../../App.tsx", {
    ...options,
    clock: {},
    storage: fixture(data),
  });
  await app.waitFor("已保存");
  await app.press("继续写作");
  await app.type("id:draft", "潮");
  await app.rightClick("id:chapter-1");
  await app.wait(480);
  expect(app.audio().filter((x) => x.command === "play").length).toBe(1);
  await app.press("历史版本");
  expect(app.shows("id:historyModal")).toBe(true);
  expect(app.value("id:draft")).toBe(a.body + "潮");
  await app.waitFor(b.history[0]);
  await app.press("恢复上版");
  await app.press("确认恢复");
  expect(app.value("id:draft")).toBe(b.history[0]);
  await app.wait(490);
  const chapters = JSON.parse(app.storage()["library.v1"]).books[0].chapters;
  expect(chapters[0].history).toEqual([a.body + "潮"]);
  expect(chapters[1].history).toEqual([b.body, b.history[0]]);
});
test("窄窗切换版本与无差异提示，关闭后仍能编辑，旧稿不捏造留版时间", async () => {
  const data = initial(),
    c = data.books[0].chapters[0];
  c.body = "今夜";
  c.history = ["今夜", "旧雨"];
  const a = await open("../../App.tsx", {
    ...options,
    width: 390,
    height: 610,
    storage: fixture(data),
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("历史");
  await a.waitFor("时间未知");
  await a.press("与当前对比");
  await a.waitFor("两版正文没有差异");
  await a.type("id:versionIndex", "2");
  await a.waitFor("id:historyLines");
  await a.press("id:historyRestore");
  expect(a.layout("id:historyConfirm")!.clipped).toBe(false);
  await a.press("取消恢复");
  await a.keyboard.press("escape");
  expect(a.shows("id:historyModal")).toBe(false);
  await a.type("id:draft", "港");
  expect(a.value("id:draft")).toBe("今夜港");
});
test("预览灯塔不离开回潮，取消后工具栏回看当前章，确认后双份重开和反向恢复", async () => {
  const data = historyBook(),
    [first, second] = data.books[0].chapters;
  first.history = ["回潮第一稿"];
  const a = await open("../../App.tsx", { ...options, storage: fixture(data) });
  await a.waitFor("已保存");
  await a.press("继续写作");
  const view = async () => {
    await a.rightClick("id:chapter-1");
    await a.press("历史版本");
    await a.press("id:historyItem-1");
    await a.waitFor("33 字");
    expect(a.value("id:draft")).toBe(first.body);
  };
  await view();
  const initial = a.layout("id:historyModal")!;
  await a.drag("id:historyResize", { x: -260, y: -150 });
  const rect = a.layout("id:historyModal")!;
  expect(rect.x).toBe(initial.x);
  expect(rect.y).toBe(initial.y);
  expect(Math.abs(rect.width - 1100) < 1).toBe(true);
  expect(Math.abs(rect.height - 602.5) < 1).toBe(true);
  await a.press("id:historyDiff");
  await a.waitFor("id:historyLines");
  await a.press("id:historyRestore");
  await a.press("取消恢复");
  await a.press("收起历史");
  expect(a.value("id:draft")).toBe(first.body);
  await a.press("id:historyOpen");
  await a.waitFor("回潮第一稿");
  expect(a.layout("id:historyModal")!.width).toBe(initial.width);
  await a.press("收起历史");
  await view();
  await a.press("id:historyRestore");
  await a.press("确认恢复");
  expect(a.value("id:draft")).toBe(versions[1].body);
  await a.wait(520);
  const storage = a.storage();
  expect(storage["library.v1"]).toBe(storage["library.v1.backup"]);
  const saved = JSON.parse(storage["library.v1"]).books[0];
  expect(saved.index).toBe(1);
  expect(saved.chapters[0].history).toEqual(first.history);
  expect(saved.chapters[1].history).toEqual([second.body, ...second.history]);
  const b = await open("../../App.tsx", { ...options, storage });
  await b.waitFor("已保存");
  await b.press("继续写作");
  expect(b.value("id:draft")).toBe(versions[1].body);
  await b.press("id:historyOpen");
  await b.press("恢复上版");
  await b.press("确认恢复");
  expect(b.value("id:draft")).toBe(second.body);
  await b.wait(520);
  expect(
    JSON.parse(b.storage()["library.v1"]).books[0].chapters[1].history[0],
  ).toBe(versions[1].body);
});
test("非当前的未完成稿可对比，不能恢复或留版，关闭后仍可编辑原章", async () => {
  const data = historyBook(),
    [first, second] = data.books[0].chapters;
  second.workflowIncomplete = true;
  const a = await open("../../App.tsx", { ...options, storage: fixture(data) });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.rightClick("id:chapter-1");
  await a.press("历史版本");
  await a.press("id:historyDiff");
  await a.waitFor("id:historyLines");
  expect(a.enabled("id:historyRestore")).toBe(false);
  expect(a.enabled("role:button[留存版本]")).toBe(false);
  await a.keyboard.press("escape");
  await a.type("id:draft", "月");
  await a.keyboard.press("mod+s");
  await a.wait(500);
  const saved = JSON.parse(a.storage()["library.v1"]).books[0];
  expect(saved.index).toBe(0);
  expect(saved.chapters[0].body).toBe(first.body + "月");
  expect(saved.chapters[1].history).toEqual(second.history);
});
