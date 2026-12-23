import { open, test, expect } from "nsh/test";
import { book, chapter, initial } from "../../src/core/library";
import { blankLedger } from "../../src/core/storyLedger";

const opts = {
  platform: "macos" as const,
  width: 1216,
  height: 780,
  clock: {},
};
const route = "POST http://127.0.0.1:11434/api/generate";
const original = "夜航船开走了。";
function sample(model = "fixture", two = false) {
  const data = initial(),
    owner = data.books[0];
  owner.chapters[0].body = original;
  owner.notes = "本次不带设定。";
  if (two) owner.chapters.push({ ...chapter(2), body: "雨停了。" });
  const other = book(2);
  other.localBookId = 2;
  other.chapters[0].body = "不带另一部书。";
  data.books.push(other);
  const raw = JSON.stringify(data);
  return {
    "library.v1": raw,
    "library.v1.backup": raw,
    "model.local.remembered": model,
  };
}
const answer = (quote = original) =>
  JSON.stringify({
    ...blankLedger(),
    summary: "出海",
    quote,
    people: "小鱼｜甲板",
    unaware: "小鱼｜潮水异动",
    opens: "潮水",
  });
type App = Awaited<ReturnType<typeof open>>;
const first = (a: App) =>
  JSON.parse(a.storage()["library.v1"]!).books[0].chapters[0];
async function show(a: App) {
  await a.waitFor("已保存");
  await a.press("Agent 写作");
  await a.press("故事状态");
  await a.waitFor("全书补记");
}
test("手记原文、人物、作者更正和开篇边界，带入对话不自动发送", async () => {
  const a = await open("../../App.tsx", { ...opts, width: 765, storage: sample() });
  await show(a);
  await a.type("id:storyCorrection", "小鱼其实不会游泳。");
  await a.press("保存更正");
  await a.waitFor("更正已保存");
  await a.press("手动补记本章");
  await a.type("id:story-summary", "夜航");
  await a.type("id:story-people", "小鱼｜桥头");
  await a.type("id:story-knows", "小鱼｜夜航船离岸");
  await a.type("id:story-opens", "孤灯");
  expect(a.value("id:story-people")).toBe("小鱼｜桥头");
  expect(a.value("id:story-knows")).toBe("小鱼｜夜航船离岸");
  await a.press("对照本章正文");
  expect(a.shows(original)).toBe(true);
  await a.press("确认本章记录");
  await a.waitFor("本章故事状态已核对");
  expect(a.shows("未收伏笔")).toBe(true);
  await a.wait(450);
  expect(first(a).body).toBe(original);
  expect(first(a).storyPage.text.summary).toBe("夜航");
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await show(b);
  expect(b.shows("现有正文均已整理")).toBe(true);
  expect(b.value("id:storyCorrection")).toBe("小鱼其实不会游泳。");
  await b.press("选择生效章节");
  await b.press("开篇");
  expect(b.value("id:storyCorrection")).toBe("");
  expect(b.shows("未收伏笔")).toBe(false);
  await b.type("id:storyCorrection", "开篇设定");
  await b.press("保存更正");
  await b.press("带入对话");
  const sent = b.value("id:studioQuestion")!;
  expect(sent.includes("开篇设定")).toBe(true);
  expect(sent.includes("夜航")).toBe(false);
  expect(sent.includes("游泳")).toBe(false);
  expect(b.requests().length).toBe(0);
});
test("全书补记预览可取消，单章请求仅发送核准正文，候选重开核对后生效", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    storage: sample(),
    network: { [route]: { body: { done: true, response: answer() } } },
  });
  await show(a);
  await a.press("全书补记");
  await a.press("核对本章请求");
  expect(a.texts().some((s) => s.includes(original))).toBe(true);
  await a.press("取消整理");
  expect(a.requests().length).toBe(0);
  await a.press("全书补记");
  await a.press("开始整理");
  await a.waitFor("补记已完成，请逐章核对后使用。");
  expect(a.requests().length).toBe(1);
  expect(a.requests()[0].body!.includes(original)).toBe(true);
  expect(a.requests()[0].body!.includes("不带")).toBe(false);
  await a.wait(490);
  expect(first(a).storyPage === undefined).toBe(true);
  expect(first(a).proposedPage.text.summary).toBe("出海");
  expect(a.shows("未收伏笔")).toBe(false);
  const b = await open("../../App.tsx", { ...opts, storage: a.storage() });
  await show(b);
  await b.press("核对本章补记");
  expect(b.value("id:story-summary")).toBe("出海");
  await b.press("确认本章记录");
  await b.waitFor("未收伏笔");
  await b.wait(450);
  expect(first(b).body).toBe(original);
  expect(first(b).storyPage.text.summary).toBe("出海");
  expect(first(b).proposedPage === undefined).toBe(true);
  await b.press("带入对话");
  expect(b.value("id:studioQuestion")!.includes("潮水异动")).toBe(true);
  expect(b.requests().length).toBe(0);
});
test("云端补记逐次核准，拒绝时不外发、不落候选", async () => {
  const a = await open("../../App.tsx", {
    ...opts,
    storage: sample("[远程:claude] fixture"),
  });
  await show(a);
  await a.press("全书补记");
  await a.press("开始整理");
  await a.waitFor("核对云端请求 · Claude");
  await a.press("取消请求");
  await a.waitFor("继续整理");
  expect(a.requests().length).toBe(0);
  expect(first(a).body).toBe(original);
  expect(first(a).proposedPage === undefined).toBe(true);
});
test("切换作品时取消原书预览，作者更正只留在原书", async () => {
  const a = await open("../../App.tsx", { ...opts, storage: sample() });
  await show(a);
  await a.type("id:storyCorrection", "本书专用更正。");
  await a.press("保存更正");
  await a.press("全书补记");
  await a.waitFor("开始整理");
  await a.press("选择作品");
  await a.press("作品 2");
  await a.waitFor("故事状态 · 作品 2");
  expect(a.shows("开始整理")).toBe(false);
  expect(a.value("id:storyCorrection")).toBe("");
  expect(a.shows("本书专用更正。")).toBe(false);
  await a.press("带入对话");
  expect(a.value("id:studioQuestion")!.includes("本书专用更正")).toBe(false);
  expect(a.requests().length).toBe(0);
});
test("暂停补记忽略迟到回包，继续时只传剩余章节，拒绝伪造引文", async () => {
  let n = 0;
  const a = await open("../../App.tsx", {
    ...opts,
    storage: sample("fixture", true),
    network: {
      [route]: () => {
        n++;
        if (n === 2)
          return {
            body: '{"done":true,"response":',
            parts: [
              { body: JSON.stringify(answer("雨停了。")) + "}", delay: 1200 },
            ],
          };
        return { body: { done: true, response: answer() } };
      },
    },
  });
  await show(a);
  await a.press("全书补记");
  await a.press("开始整理");
  await a.waitFor("正在整理 2 / 2 · 第2章");
  await a.press("暂停整理");
  await a.wait(1400);
  expect(first(a).proposedPage.text.summary).toBe("出海");
  expect(a.shows("待整理章节 2")).toBe(true);
  await a.press("继续整理");
  await a.press("开始整理");
  await a.waitFor("继续整理");
  expect(a.requests().length).toBe(3);
  expect(a.requests()[2].body!.includes("雨停了。")).toBe(true);
  expect(a.requests()[2].body!.includes(original)).toBe(false);
  expect(a.shows("待整理章节 2")).toBe(true);
});
