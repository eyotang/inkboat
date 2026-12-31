import { open, test, expect } from "nsh/test";
import { parseMedia } from "../../src/core/sparkMedia";
import { digest } from "../../src/exchange/archive";
import { initial, book } from "../../src/core/library";
import { outputLocked } from "../../src/core/sparkAudio";
const main = "qa/inkboat-library.json", backup = "qa/inkboat-recovery.json";
async function page(width: number, height: number, mode: string, refuse = "", name = "Twin") {
  const lib = initial();
  lib.books[0].name = name;
  lib.books[0].localBookId = 1;
  lib.books.push({ ...book(2), name, localBookId: 2 });
  lib.index = 1;
  lib.lastBookId = 2;
  const raw = JSON.stringify(lib);
  const a = await open("./ExitProbe.tsx", {
    platform: "linux", width, height, clock: {}, network: {},
    storage: {
      mode, refuse, "library.v1": "@file", "library.v1.backup": "@file",
      [main]: raw, [backup]: raw,
    },
  });
  await a.waitFor("已保存");
  await a.press("id:quick-灵感速记");
  await a.waitFor("id:sparkMic");
  await a.type("id:spark", "稿");
  await a.press("麦克风录音");
  await a.wait(330);
  await a.press("停止录音");
  await a.waitFor("试听");
  await a.press("试听");
  await a.wait(85);
  await a.press("停止");
  await a.wait(2850);
  return a;
}
for (const [width, height, mode] of [[430, 860, "park"], [540, 880, "late"]] as const) {
  test("未释放时首个退出布局可读，继续编辑和保存后只归原书 " + mode, async () => {
    const a = await page(width, height, mode);
    const hash = a.storage().played;
    expect(a.shows("id:voiceRelease")).toBe(true);
    await a.quitRequest();
    const check = () => {
      expect(a.shows("id:voiceRelease")).toBe(false);
      expect(a.shows(outputLocked)).toBe(true);
      expect(a.accessibility("id:exitReview")?.role).toBe("alertdialog");
      expect(a.texts().some(t => t.includes("Twin #2") && t.includes("正文、录音"))).toBe(true);
      let bottom = 0;
      for (const id of [
        "id:exitRisk", "id:exitDraft", "role:button[继续编辑]",
        "role:button[另存应急备份]", "role:button[展开当前全库 JSON]", "role:button[确认仍要关闭]",
      ]) {
        const box = a.layout(id)!;
        expect(!box.hidden && !box.clipped && box.width > 0 && box.height > 0).toBe(true);
        expect(box.x >= 0 && box.x + box.width <= width && box.y >= bottom).toBe(true);
        bottom = box.y + box.height;
        expect(bottom <= height).toBe(true);
      }
    };
    check();
    await a.wait(1200);
    check();
    expect(a.storage().late === "1").toBe(mode === "late");
    await a.keyboard.press("enter");
    expect(a.shows("id:exitReview")).toBe(false);
    expect(a.value("id:spark")).toBe("稿");
    await a.press("重录");
    await a.press("试听");
    expect(a.storage().playCount).toBe("1");
    expect(a.storage().micCount).toBe("1");
    await a.window("main").pressClose();
    check();
    await a.press("继续编辑");
    await a.type("id:spark", "续");
    expect(JSON.parse(a.storage()[main]).books[1].cards.length).toBe(0);
    await a.press("保存灵感");
    await a.waitFor("播放语音");
    await a.wait(650);
    await a.quitRequest();
    expect(a.shows(outputLocked)).toBe(true);
    expect(a.shows("id:exitDraft")).toBe(false);
    await a.press("确认仍要关闭");
    await a.wait(120);
    expect(a.windowIds().length).toBe(0);
    const cold = await open("./ExitProbe.tsx", {
      platform: "linux", width, height, clock: {}, network: {}, storage: a.storage(),
    });
    await cold.waitFor("已保存");
    const saved = cold.storage();
    expect(saved[main]).toBe(saved[backup]);
    const lib = JSON.parse(saved[main]);
    expect(lib.index).toBe(1);
    expect(lib.books[0].cards.length).toBe(0);
    expect(lib.books[1].localBookId).toBe(2);
    expect(lib.books[1].cards.length).toBe(1);
    expect(lib.books[1].cards[0].content).toBe("稿续");
    expect(lib.books[1].cards[0].sparkMedia.id).toBe(hash);
    const attachment = "qa/spark-" + hash + ".bin";
    expect(Object.keys(saved).filter(k => k.startsWith("qa/spark-"))).toEqual([attachment]);
    expect(digest(parseMedia(saved[attachment]).bytes)).toBe(hash);
  });
}
test("退出确认内的键盘只操作当前对话框，应急备份和复制均不代替保存", async () => {
  const a = await page(430, 860, "park");
  await a.quitRequest();
  await a.keyboard.press("tab");
  await a.keyboard.press("enter");
  await a.wait(50);
  expect(a.texts().some(s => s.includes("已校验应急备份"))).toBe(true);
  await a.keyboard.press("tab");
  await a.keyboard.press("space");
  expect(a.shows("id:rescue")).toBe(true);
  expect(JSON.parse(a.value("id:rescue")!).books[1].cards.length).toBe(0);
  await a.press("继续编辑");
  await a.quitRequest();
  for (let i = 0; i < 4; i++) await a.keyboard.press("tab");
  await a.keyboard.press("enter");
  expect(a.shows("id:exitReview")).toBe(false);
  await a.quitRequest();
  await a.keyboard.press("shift+tab");
  await a.window("main").pressClose();
  await a.keyboard.press("enter");
  expect(a.windowIds().length).toBe(1);
  expect(a.shows("id:exitReview")).toBe(false);
  await a.quitRequest();
  await a.keyboard.press("mod+k");
  expect(a.shows("id:exitReview")).toBe(true);
  await a.keyboard.press("escape");
  expect(a.shows("id:exitReview")).toBe(false);
  expect(a.value("id:spark")).toBe("稿");
  await a.quitRequest();
  await a.keyboard.press("shift+tab");
  await a.keyboard.press("enter");
  await a.wait(100);
  expect(a.windowIds().length).toBe(0);
  expect(JSON.parse(a.storage()[main]).books[1].cards.length).toBe(0);
});

for (const refuse of [main, backup]) {
  test("报写入问题时仍能核对释放风险和草稿 " + refuse, async () => {
    const a = await page(430, 860, "park", refuse);
    await a.press("保存灵感");
    await a.wait(1000);
    await a.quitRequest();
    const issue = refuse === main ? "本次修改未保存" : "副本写入失败";
    expect(a.texts().some(t => t.includes(outputLocked) && t.includes(issue))).toBe(true);
    expect(a.shows("id:voiceRelease")).toBe(false);
    expect(a.texts().some(t => t.includes("Twin #2") && t.includes("正文、录音"))).toBe(true);
    await a.press("继续编辑");
    expect(a.value("id:spark")).toBe("稿");
    expect(a.shows("试听")).toBe(true);
  });
}

test("退出确认在已有设置对话框之上，取消不关闭底层窗口", async () => {
  const a = await page(540, 880, "park");
  await a.press("返回首页");
  await a.press("设置");
  await a.waitFor("id:settings-cancel");
  await a.quitRequest();
  expect(a.shows("id:voiceRelease")).toBe(false);
  expect(a.shows(outputLocked)).toBe(true);
  expect(a.shows("id:exitDraft")).toBe(true);
  await a.keyboard.press("enter");
  expect(a.shows("id:exitReview")).toBe(false);
  expect(a.shows("id:settings-cancel")).toBe(true);
  await a.press("id:settings-cancel");
  await a.press("id:quick-灵感速记");
  expect(a.value("id:spark")).toBe("稿");
});

test("正常释放只提示草稿，明确放弃才关闭", async () => {
  const a = await page(430, 860, "normal");
  await a.window("main").pressClose();
  expect(a.shows(outputLocked)).toBe(false);
  expect(a.texts().some(t => t.includes("Twin #2") && t.includes("正文、录音"))).toBe(true);
  await a.press("放弃草稿并关闭");
  await a.wait(100);
  expect(a.windowIds().length).toBe(0);
  expect(JSON.parse(a.storage()[main]).books[1].cards.length).toBe(0);
});

for (const mode of ["park", "late"]) {
  test("最小窗口退出操作固定，往返缩放后仍默认继续编辑 " + mode, async () => {
    const a = await page(430, 360, mode);
    const labels = ["继续编辑", "另存应急备份", "展开当前全库 JSON", "确认仍要关闭"];
    const check = (height: number) => {
      const details = a.layout("id:exitDetails")!;
      const buttons = labels.map(label => a.layout("role:button[" + label + "]")!);
      const draft = a.layout("id:exitDraft")!;
      expect(a.shows("id:voiceRelease")).toBe(false);
      expect(a.shows(outputLocked)).toBe(true);
      expect(a.texts().some(t => t.includes("Twin #2") && t.includes("正文、录音"))).toBe(true);
      expect(draft.y + draft.height <= details.y + details.height).toBe(true);
      for (const [i, box] of buttons.entries()) {
        const text = a.layout(labels[i])!;
        expect(!box.clipped && !box.hidden && box.height >= 36).toBe(true);
        expect(box.y >= details.y + details.height && box.y + box.height <= height - 16).toBe(true);
        expect(text.y >= box.y && text.y + text.height <= box.y + box.height).toBe(true);
        expect(text.x >= box.x && text.x + text.width <= box.x + box.width).toBe(true);
      }
    };
    if (mode === "park") await a.window("main").pressClose();
    else await a.quitRequest();
    check(360);
    for (const [w, h] of [[430, 860], [540, 880], [430, 360]]) {
      await a.setViewport(w, h);
      check(h);
    }
    await a.keyboard.press("shift+tab");
    await a.quitRequest();
    await a.keyboard.press("enter");
    expect(a.shows("id:exitReview")).toBe(false);
    expect(a.value("id:spark")).toBe("稿");
    expect(a.shows("试听")).toBe(true);
    await a.quitRequest();
    check(360);
    await a.press("确认仍要关闭");
    await a.wait(100);
    expect(a.windowIds().length).toBe(0);
    expect(JSON.parse(a.storage()[main]).books[1].cards.length).toBe(0);
  });
}

test("长说明与应急快照独立滚动，不挤走退出操作", async () => {
  const a = await page(430, 360, "park", "", "Twin ".repeat(120));
  await a.quitRequest();
  const positions = () => ["继续编辑", "另存应急备份", "展开当前全库 JSON", "确认仍要关闭"]
    .map(label => a.layout("role:button[" + label + "]")!);
  const initial = positions();
  expect(initial.every(b => !b.clipped && b.y + b.height <= 344)).toBe(true);
  const y = a.layout("id:exitDraft")!.y;
  await a.scroll("id:exitDetails", 2000);
  expect(a.layout("id:exitDraft")!.y < y).toBe(true);
  expect(positions()).toEqual(initial);
  await a.press("展开当前全库 JSON");
  await a.wait(80);
  expect(a.layout("id:rescue")!.clipped).toBe(false);
  expect(positions()).toEqual(initial);
  await a.press("继续编辑");
  expect(a.value("id:spark")).toBe("稿");
  expect(a.shows("试听")).toBe(true);
});
