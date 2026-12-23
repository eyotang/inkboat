import { test, expect, open } from "nsh/test";
import { initial } from "../../src/core/library";
import { createChallengeSound } from "../../src/platform/sound";

async function desk(
  duration = 10,
  rich = false,
  motion = true,
  workflow = false,
) {
  const data = initial(),
    b = data.books[0];
  data.preferences.challenge = duration;
  data.preferences.tone = 0;
  data.preferences.typingEffect = "none";
  if (rich) b.chapters[0].body = "夜已深。\n远处有光。";
  if (workflow) {
    b.workflowModel = "local";
    b.prosePlan = {
      perspective: "第三人称",
      settings: "旧港",
      targetWords: "1800",
      chapterTargetWords: "80",
      volumes: [{ title: "第一卷", summary: "出发", chapterCount: 1 }],
    };
    b.chapters[0].workflowId = "ch1";
    b.chapters[0].prosePlan = {
      summary: "渡船",
      detail: "风雨",
      expanded: true,
    };
  }
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 1512,
    height: 875,
    clock: {},
    network: {},
    reducedMotion: !motion,
    storage: { "library.v1": JSON.stringify(data) },
  });
  await a.waitFor("已保存");
  expect(a.audio().length).toBe(0);
  await a.press("继续写作");
  await a.waitFor("id:draft");
  await a.wait(50);
  return a;
}
type Desk = Awaited<ReturnType<typeof desk>>;
const warning = "id:challengeWarning",
  layer = "id:challengeLayer",
  reminder = "id:challengeReminder",
  draft = "id:draft";
const plays = (a: Desk) =>
  a
    .audio()
    .filter((e) => e.command === "play")
    .map((e) => e.src);
test("进入作品即计时，三声提示、震动、逐字警示到恢复，未写入任何正文或历史", async () => {
  const a = await desk();
  expect(a.audio().filter((e) => e.command === "load").length).toBe(3);
  await a.wait(9650);
  expect(a.shows(layer)).toBe(false);
  await a.wait(500);
  for (const n of [3, 2, 1]) {
    expect(a.shows(warning)).toBe(true);
    expect(a.texts().includes(String(n))).toBe(true);
    expect(plays(a).length).toBe(4 - n);
    expect(a.layout("id:challengeTip")!.clipped).toBe(false);
    await a.wait(1000);
  }
  expect(a.shows(warning)).toBe(false);
  expect(a.shows(reminder)).toBe(false);
  expect(plays(a).length).toBe(4);
  expect(new Set(plays(a)).size).toBe(2);
  await a.wait(700);
  expect(a.shows(reminder)).toBe(true);
  await a.wait(300);
  const partial = a.texts().at(-1)!;
  expect(partial.length > 0 && partial.length <= 4).toBe(true);
  await a.wait(2000);
  const full = a.texts().at(-1)!;
  expect(full.startsWith(partial) && full.length > partial.length).toBe(true);
  await a.keyboard.press("right");
  expect(a.shows(layer)).toBe(false);
  expect(plays(a).length).toBe(5);
  expect(new Set(plays(a)).size).toBe(3);
  expect(a.value(draft)).toBe("");
  const chapter = JSON.parse(a.storage()["library.v1"]).books[0].chapters[0];
  expect(chapter.body).toBe("");
  expect(chapter.history.length).toBe(0);
  expect(a.requests().length).toBe(0);
});
test("偏好页直接启动，点击工具栏重置计时，浮窗上方可取消，关闭后回收音效", async () => {
  const a = await desk(0);
  await a.press("偏好");
  const fill = (seconds: number) =>
    a.viewStyle("id:challengeChoice-" + seconds)?.backgroundColor;
  const active = fill(0),
    idle = fill(300);
  const positions = () =>
    [0, 10, 20, 60, 300].map((n) => {
      const { x, width } = a.layout("id:challengeChoice-" + n)!;
      return [x, width];
    });
  const cells = positions();
  for (const [, width] of cells) expect(Math.abs(width - 49.2) < 1).toBe(true);
  expect(active !== idle).toBe(true);
  await a.hover("id:challengeChoice-300");
  expect(fill(300) !== idle).toBe(true);
  for (const n of [300, 60, 20, 10]) {
    const id = "id:challengeChoice-" + n;
    await a.press(id);
    expect(a.accessibility(id)?.selected).toBe(true);
    expect(fill(n)).toBe(active);
    expect(positions()).toEqual(cells);
    await a.clock!.fastForward(n * 1000 - 500);
    expect(a.shows(layer)).toBe(false);
    await a.wait(900);
    expect(a.shows(warning)).toBe(true);
    expect(a.shows("id:writingPopover")).toBe(true);
    await a.press(layer);
    expect(a.shows(layer)).toBe(false);
  }
  await a.wait(8200);
  await a.press("完成");
  await a.wait(2500);
  expect(a.shows(warning)).toBe(false);
  await a.wait(6300);
  await a.press("偏好");
  await a.wait(2500);
  expect(a.shows(warning)).toBe(false);
  await a.press("id:challengeChoice-0");
  await a.wait(600);
  expect(a.audio().filter((e) => e.command === "unload").length).toBe(3);
  expect(JSON.parse(a.storage()["library.v1"]).preferences.challenge).toBe(0);
  await a.clock!.fastForward(305000);
  expect(a.shows(layer)).toBe(false);
});
test("普通正文输入重置，归零动画未完成时继续写作，不产生迟到的警示", async () => {
  const a = await desk();
  await a.type(draft, "海风");
  await a.wait(8100);
  await a.keyboard.press("left");
  await a.wait(2600);
  expect(a.shows(warning)).toBe(false);
  await a.wait(7790);
  expect(a.shows(warning)).toBe(true);
  await a.wait(3050);
  await a.type(draft, "雨");
  expect(a.shows(layer)).toBe(false);
  await a.wait(2300);
  expect(a.shows(layer)).toBe(false);
  expect(plays(a).length).toBe(5);
  const body = a.value(draft);
  expect(body?.length).toBe(3);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].chapters[0].body).toBe(
    body,
  );
});
test("多段正文与输入法组词不会丢失输入，按键解除警告后可撤销", async () => {
  const a = await desk(10, true);
  expect(a.shows("id:formattedDraft")).toBe(true);
  await a.type(draft, "");
  await a.keyboard.press("mod+down");
  await a.wait(10300);
  expect(a.shows(warning)).toBe(true);
  await a.compose(draft, "chuan");
  expect(a.shows(layer)).toBe(false);
  await a.compose(draft, "");
  await a.type(draft, "船");
  expect(a.value(draft)).toBe("夜已深。\n远处有光。船");
  await a.wait(10500);
  await a.type(draft, "来");
  expect(a.shows(layer)).toBe(false);
  expect(a.value(draft)).toBe("夜已深。\n远处有光。船来");
  await a.press("id:draft-undo");
  expect(a.value(draft)).toBe("夜已深。\n远处有光。船");
});
test("自动生文展开或收起时均暂停挑战，返回普通编辑后按原设置重计", async () => {
  const a = await desk(10, false, true, true);
  await a.wait(8100);
  await a.press("自动生文");
  await a.waitFor("开始生成");
  await a.wait(14000);
  expect(a.shows(layer)).toBe(false);
  await a.press("收起面板");
  await a.wait(14000);
  expect(a.shows(layer)).toBe(false);
  expect(plays(a).length).toBe(0);
  await a.press("普通编辑");
  await a.wait(9600);
  expect(a.shows(layer)).toBe(false);
  await a.wait(700);
  expect(a.shows(warning)).toBe(true);
  expect(JSON.parse(a.storage()["library.v1"]).preferences.challenge).toBe(10);
});
test("减少动态效果时取消震动和闪光，保留缩小窗口的完整提示与恢复", async () => {
  const a = await desk(10, false, false);
  await a.setViewport(390, 360);
  await a.wait(10300);
  for (const id of [
    "challengeTitle",
    "challengeDigit",
    "challengeIcon",
    "challengeTip",
  ]) {
    expect(a.layout("id:" + id)?.clipped).toBe(false);
  }
  await a.wait(3000);
  expect(a.shows("id:challengeFlash")).toBe(false);
  expect(a.shows("id:challengeSparks")).toBe(false);
  await a.wait(3000);
  expect(a.shows(reminder)).toBe(true);
  await a.press(layer);
  expect(a.shows(layer)).toBe(false);
});
test("延迟完成的音频只释放，重新启用后不复用上一轮资源", async () => {
  const events: string[] = [];
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  const sound = createChallengeSound(async (source) => {
    await wait;
    return {
      play() {
        events.push("play");
      },
      stop() {
        events.push("stop");
      },
      dispose() {
        events.push("dispose");
      },
    };
  });
  sound.prepare();
  sound.release();
  release();
  await wait;
  await Promise.resolve();
  sound.play("beep");
  expect(events).toEqual(["dispose", "dispose", "dispose"]);
  sound.prepare();
  await wait;
  await Promise.resolve();
  sound.play("beep");
  expect(events.at(-1)).toBe("play");
  sound.release();
  expect(events.filter((k) => k === "dispose").length).toBe(6);
});
test("保存与查找快捷键保留原动作，并从收到按键时重新计时", async () => {
  const a = await desk();
  await a.type(draft, "稿");
  await a.wait(7800);
  await a.keyboard.press("mod+s");
  await a.wait(3200);
  expect(a.shows(layer)).toBe(false);
  await a.wait(7200);
  expect(a.shows(warning)).toBe(true);
  await a.keyboard.press("mod+f");
  expect(a.shows(layer)).toBe(false);
  expect(a.shows("id:findField")).toBe(true);
  expect(a.value(draft)).toBe("稿");
});
test("键盘从未输入状态解除警报，返回书架后不再触发", async () => {
  const a = await desk();
  await a.wait(10300);
  expect(a.shows(warning)).toBe(true);
  await a.keyboard.press("a");
  expect(a.shows(layer)).toBe(false);
  await a.press("退出");
  await a.press("退出书籍");
  await a.wait(15000);
  expect(a.shows(layer)).toBe(false);
  expect(plays(a).length).toBe(1);
});
