import { test, expect, open } from "nsh/test";
import { initial, book, type Library } from "../../src/core/library";
import { plan } from "../../src/core/plans";
import { parseCreationDraft } from "../../src/core/creationDraft";
import { profileDefaults } from "../../src/core/bookProfile";

const options = { platform: "macos" as const, width: 1216, height: 780 };

function storage(data: Library) {
  return { "library.v1": JSON.stringify(data) };
}

async function shelf(values: Record<string, string>, compact = false) {
  const app = await open("../../App.tsx", {
    ...options,
    ...(compact ? { width: 500, height: 475 } : {}),
    storage: values,
  });
  await app.waitFor("已保存");
  await app.press("我的作品");
  return app;
}

test("最后一本删除需再次确认，冷启显示空书架，恢复后重开保留原稿和分组", async () => {
  const data = initial();
  Object.assign(data.books[0], {
    name: "冬夜来信",
    originalGroup: "短篇",
    profile: { ...profileDefaults(), category: "悬疑灵异" },
  });
  data.books[0].chapters[0].body = "雪在凌晨停了。";
  const a = await shelf(storage(data));
  await a.press("更多 ···");
  await a.press("删除作品");
  await a.waitFor("删除确认");
  await a.press("取消");
  await a.waitFor("找到 1 部作品");
  expect(JSON.parse(a.storage()["library.v1"]).trash.length).toBe(0);
  await a.press("更多 ···");
  await a.press("删除作品");
  await a.press("确认删除作品");
  await a.waitFor("暂无作品");
  await a.wait(400);
  const removed = JSON.parse(a.storage()["library.v1"]);
  expect(removed.trash[0].recycledAt).toBeGreaterThan(0);
  expect(removed.trash[0].book.localBookId).toBe(1);
  const b = await shelf(a.storage(), true);
  await b.waitFor("暂无作品");
  expect(b.texts().includes("作品 1")).toBe(false);
  await b.press("回收站");
  await b.waitFor("冬夜来信");
  expect(
    b
      .texts()
      .some((line) => /^删除时间：\d{4}-\d\d-\d\d \d\d:\d\d$/.test(line)),
  ).toBe(true);
  expect(b.layout("恢复作品")?.clipped).toBe(false);
  await b.press("恢复作品");
  await b.waitFor("回收站空空如也");
  await b.press("关闭");
  await b.waitFor("短篇 · 1");
  await b.wait(420);
  const c = await shelf(b.storage());
  await c.waitFor("找到 1 部作品");
  await c.waitFor("短篇 · 1");
  await c.press("冬夜来信");
  expect(c.value("id:draft")).toBe("雪在凌晨停了。");
  const restored = JSON.parse(c.storage()["library.v1"]);
  expect(restored.books.length).toBe(1);
  expect(restored.books[0].localBookId).toBe(1);
  expect(restored.trash.length).toBe(0);
  expect([...a.requests(), ...b.requests(), ...c.requests()].length).toBe(0);
});

test("未建档的旧稿也能从更多菜单编辑作品，保留其他同名稿件和原设定", async () => {
  const data = initial();
  data.books[0].name = "渡口";
  data.books.push({
    ...book(2),
    localBookId: 2,
    name: "渡口",
    notes: "独立设定",
  });
  const a = await shelf(storage(data));
  await a.type("id:findBooks", "独立设定");
  await a.press("更多 ···");
  await a.press("text:编辑作品");
  await a.waitFor("落笔");
  expect(a.value("id:bookName")).toBe("渡口");
  await a.type("id:bookIntro", "雨中的旧渡口");
  await a.type("id:bookTag", "未确认");
  await a.press("落笔");
  await a.waitFor("修改成功");
  expect(a.shows("id:bookName")).toBe(false);
  await a.waitFor("没有匹配作品");
  await a.press("清空搜索");
  await a.waitFor("雨中的旧渡口");
  await a.wait(400);
  const saved = JSON.parse(a.storage()["library.v1"]);
  expect(saved.index).toBe(0);
  expect(saved.books[0].profile).toBe(undefined);
  expect(saved.books[1].profile.tags).toEqual([]);
  expect(saved.books[1].notes).toBe("独立设定");
  expect(saved.books[1].profile.intro).toBe("雨中的旧渡口");
});

test("兼容原书平台简称及英文视角，保存后仍保留扩展字段", async () => {
  const data = initial();
  data.books[0].profile = {
    ...profileDefaults(),
    platform: "番茄",
    perspective: "first",
    voice: "克制",
    audienceText: "青年读者",
  };
  const a = await shelf(storage(data));
  await a.press("编辑作品");
  await a.waitFor("叙述口吻 · 克制");
  await a.press("落笔");
  await a.waitFor("修改成功");
  expect(a.shows("id:bookName")).toBe(false);
  await a.press("编辑作品");
  await a.type("id:bookName", "续篇");
  await a.press("落笔");
  await a.waitUntil(() => !a.shows("id:bookName"));
  expect(
    JSON.parse(a.storage()["library.v1"]).books[0].name.endsWith("续篇"),
  ).toBe(true);
  const profile = JSON.parse(a.storage()["library.v1"]).books[0].profile;
  expect(profile.platform).toBe("番茄小说");
  expect(profile.perspective).toBe("第一人称");
  expect(profile.voice).toBe("克制");
  expect(profile.audienceText).toBe("青年读者");
});

test("分组键盘创建和下拉选择，取消删除或同名保存不更改归属", async () => {
  const data = initial();
  data.groupNames = ["长篇"];
  const a = await shelf(storage(data));
  await a.press("新建分组");
  await a.type("id:groupTitle", "随笔");
  await a.keyboard.press("enter");
  await a.waitFor("随笔 · 0");
  await a.press("更多 ···");
  await a.press("移动分组");
  await a.press("目标分组选择");
  await a.press("随笔");
  await a.press("确认移动");
  await a.waitFor("随笔 · 1");
  await a.press("管理分组");
  await a.press("删除 >> nth=1");
  await a.keyboard.press("escape");
  await a.waitFor("重命名");
  await a.press("重命名 >> nth=1");
  await a.press("保存");
  await a.waitFor("随笔 · 1");
  await a.wait(410);
  expect(JSON.parse(a.storage()["library.v1"]).books[0].groupOverride).toBe(
    "随笔",
  );
});

test("停止简介润色后迟到的响应不能覆盖原稿，取消表单不改书库", async () => {
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "model.local.remembered": "fixture" },
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done: true, response: "已中止的内容" },
        delay: 950,
      },
    },
  });
  await a.waitFor("尚未写入");
  await a.press("创建新作品");
  await a.type("id:bookIntro", "手写的简介");
  await a.press("AI 润色");
  await a.press("确认发送到本机模型");
  await a.waitFor("停止润色");
  await a.press("停止润色");
  await a.wait(1050);
  expect(a.value("id:bookIntro")).toBe("手写的简介");
  expect(a.texts().includes("撤销")).toBe(false);
  await a.press("取消");
  expect(a.storage()["library.v1"]).toBe(undefined);
});

test("回收站按页确认彻底删除，只解除对应工作流及候选链接，保留同名作品", async () => {
  const data = initial();
  for (let n = 2; n <= 12; n++) {
    const item = { ...book(n), localBookId: n, name: "旧渡口" };
    item.chapters[0].body = "册" + n;
    data.trash.push({ book: item, position: 1 });
  }
  const source = data.books[0];
  source.notes = "保留现有资料";
  source.plans = [2, 12].map((resultBookId) => ({
    ...plan(),
    created: true,
    resultBookId,
  }));
  source.runs = [2, 12].map((appliedBookId) => ({
    time: appliedBookId,
    model: "模拟",
    task: "写作对话",
    output: "旧渡口",
    inputTokens: 0,
    outputTokens: 0,
    applied: true,
    turn: {
      thread: "本机",
      question: "规划同名稿",
      creation: {
        ...parseCreationDraft({ entity: "book", fields: { title: "旧渡口" } }),
        appliedBookId,
      },
    },
  }));
  const a = await shelf(storage(data), true);
  await a.press("回收站");
  await a.waitFor("1 / 2");
  expect(a.layout("下一页")?.clipped).toBe(false);
  await a.press("下一页");
  await a.waitFor("旧渡口 #12");
  await a.press("彻底删除");
  await a.waitFor("从当前书库彻底删除，已有备份及独立附件保留");
  await a.press("再想想");
  await a.waitFor("2 / 2");
  expect(JSON.parse(a.storage()["library.v1"]).trash.length).toBe(11);
  await a.press("彻底删除");
  await a.keyboard.press("escape");
  await a.waitFor("旧渡口 #12");
  await a.press("彻底删除");
  await a.press("确认彻底删除");
  await a.waitFor("已从当前书库彻底删除");
  await a.waitFor("旧渡口 #2");
  await a.press("关闭");
  await a.wait(450);
  const l = JSON.parse(a.storage()["library.v1"]);
  expect(l.trash.length).toBe(10);
  expect(l.trash[0].book.chapters[0].body).toBe("册2");
  expect(l.trash[9].book.localBookId).toBe(11);
  expect(l.books[0].notes).toBe("保留现有资料");
  expect(l.books[0].plans[0].resultBookId).toBe(2);
  expect(l.books[0].plans[1].resultBookId).toBe(undefined);
  expect(l.books[0].runs[0].turn.creation.appliedBookId).toBe(2);
  expect(l.books[0].runs[1].turn.creation.appliedBookId).toBe(undefined);
  expect(l.books[0].runs[1].applied).toBe(true);
  const b = await shelf(a.storage());
  await b.press("回收站");
  await b.waitFor("旧渡口 #2");
  expect(b.texts().includes("旧渡口 #12")).toBe(false);
  expect(a.requests().length + b.requests().length).toBe(0);
});

test("回收站第二页恢复同名作品后回到有效页码，正文和标识均原样保留", async () => {
  const data = initial();
  for (let n = 2; n <= 12; n++) {
    const item = { ...book(n), localBookId: n, name: "渡口" };
    item.chapters[0].body = "正本" + n;
    data.trash.push({ book: item, position: 1 });
  }
  const a = await shelf(storage(data));
  await a.press("回收站");
  await a.press("下一页");
  await a.waitFor("渡口 #12");
  await a.press("恢复作品");
  await a.waitFor("渡口 #2");
  await a.press("关闭");
  await a.waitFor("渡口 #12");
  await a.wait(400);
  const l = JSON.parse(a.storage()["library.v1"]);
  expect(l.books[1].localBookId).toBe(12);
  expect(l.books[1].chapters[0].body).toBe("正本12");
  expect(l.trash.length).toBe(10);
  expect(a.requests().length).toBe(0);
});

test("作品改名写入失败时表单保留名称、简介和待确认标签", async () => {
  const main = "qa/inkboat-library.json";
  const data = initial();
  data.books[0].name = "渡口";
  data.books[0].profile = profileDefaults();
  const raw = JSON.stringify(data);
  const a = await open("./Conflict.tsx", {
    ...options,
    storage: {
      [main]: raw,
      "qa/inkboat-recovery.json": raw,
      "library.v1": "@file",
      "library.v1.backup": "@file",
      inject: main,
    },
  });
  await a.waitFor("已保存");
  await a.press("我的作品");
  await a.press("编辑作品");
  await a.type("id:bookName", "续篇");
  await a.type("id:bookIntro", "雾中归航");
  await a.type("id:bookTag", "海洋");
  await a.press("落笔");
  await a.waitFor("保存失败，请复制备份");
  expect(a.value("id:bookName")).toBe("渡口续篇");
  expect(a.value("id:bookIntro")).toBe("雾中归航");
  expect(a.value("id:bookTag")).toBe("海洋");
  expect(a.shows("修改成功")).toBe(false);
  expect(a.storage()[main]).toBe(raw);
});
