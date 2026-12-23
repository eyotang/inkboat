import { test, open, expect } from "nsh/test";
import { initial, decode, type Library } from "../../src/core/library";
function fixture() {
  const data = initial(),
    b = data.books[0];
  b.name = "南港纪事";
  b.prosePlan = {
    perspective: "第三人称",
    settings: "灯塔",
    targetWords: "1800",
    chapterTargetWords: "60",
    volumes: [{ title: "第一卷", summary: "旧港", chapterCount: 1 }],
    worldItems: ["旧港"],
  };
  b.chapters[0].workflowId = "port";
  b.chapters[0].prosePlan = {
    summary: "抵达港口",
    detail: "风雨",
    expanded: true,
  };
  b.cards.push(
    {
      kind: "角色",
      title: "掌灯人",
      content: "守着港口",
      removed: false,
      character: {
        aliases: ["阿烛"],
        tags: ["引路"],
        age: "十八",
        appearance: "灰衣",
        ability: "引火",
        voice: "句尾上扬",
        role: 1,
      },
    },
    { kind: "角色", title: "船长", content: "出海", removed: false },
  );
  return data;
}
async function desk(data: Library = fixture(), width = 1216) {
  const raw = JSON.stringify(data);
  const a = await open("../../App.tsx", {
    width,
    height: 780,
    platform: "macos",
    network: {
      "POST http://127.0.0.1:11434/api/generate": {
        body: { done: true, response: "披一身青布。" },
      },
    },
    storage: {
      "library.v1": raw,
      "library.v1.backup": raw,
      "model.local.scene.chat": "fixture",
    },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.waitFor("id:draft");
  return a;
}
type App = Awaited<ReturnType<typeof desk>>;
async function read(a: App) {
  await a.wait(400);
  return decode(a.storage()["library.v1"]);
}
async function flow(a: App) {
  await a.press("自动生文");
  await a.press("id:workflow-角色");
  await a.waitFor("id:loreName");
}
test("普通角色侧栏以别名搜索，失焦保存，仅更新启用字段，可重开", async () => {
  const a = await desk();
  await a.press("id:rail-角色");
  await a.waitFor("角色列表");
  expect(a.value("id:loreName")).toBe("掌灯人");
  expect(a.shows("id:loreAge")).toBe(false);
  await a.type("id:loreSearch", "阿烛");
  expect(a.shows("船长")).toBe(false);
  await a.type("id:loreAppearance", "白帽");
  await a.keyboard.press("tab");
  const saved = await read(a),
    c = saved.books[0].cards[0];
  expect(c.character?.appearance).toBe("灰衣白帽");
  expect(c.character?.ability).toBe("引火");
  expect(c.content).toBe("守着港口");
  expect(a.requests().length).toBe(0);
  const b = await desk(saved);
  await flow(b);
  expect(b.value("id:loreAppearance")).toBe("灰衣白帽");
  expect(b.value("id:loreAge")).toBe("十八");
});
test("新建分组与角色、拖入同组、重命名和删除分组，回收角色保留原文", async () => {
  const a = await desk();
  await a.press("id:rail-角色");
  await a.press("id:loreGroupAdd");
  await a.type("id:loreDialogInput", "守灯");
  await a.press("id:loreDialogSave");
  await a.waitFor("守灯");
  await a.press("id:loreAdd");
  await a.clear("id:loreName");
  await a.type("id:loreName", "叶青");
  await a.keyboard.press("enter");
  await a.waitFor("叶青");
  await a.drag("id:loreRow-1-0", "id:loreGroup-0");
  let b = (await read(a)).books[0];
  expect(b.cards[0].character?.group).toBe("守灯");
  expect(b.cards[2].title).toBe("叶青");
  expect(b.cards[2].character?.group).toBe("守灯");
  await a.press("id:loreGroupEdit-0");
  await a.clear("id:loreDialogInput");
  await a.type("id:loreDialogInput", "巡守");
  await a.press("id:loreDialogSave");
  b = (await read(a)).books[0];
  expect(b.cards[0].character?.group).toBe("巡守");
  await a.press("id:loreGroupEdit-0");
  await a.press("id:loreDelete");
  await a.press("id:loreConfirm");
  b = (await read(a)).books[0];
  expect(b.cards[0].character?.group).toBe("");
  expect(b.materials?.groups?.length).toBe(0);
  await a.press("id:loreEdit-0-0");
  await a.press("id:loreDelete");
  await a.press("id:loreConfirm");
  b = (await read(a)).books[0];
  expect(b.cards[0].removed).toBe(true);
  expect(b.cards[0].content).toBe("守着港口");
});
test("工作流角色切换有放弃确认，切标签保留草稿，手动保存只修改指定资料", async () => {
  const a = await desk();
  await flow(a);
  await a.type("id:loreAge", "岁");
  await a.type("id:loreAliases", "、船长");
  await a.waitFor("「船长」也用于「船长」");
  await a.press("id:loreItem-1");
  await a.waitFor("放弃更改");
  await a.press("id:loreKeep");
  expect(a.value("id:loreAge")).toBe("十八岁");
  await a.press("id:workflow-世界");
  await a.waitFor("旧港");
  await a.press("id:workflow-角色");
  expect(a.value("id:loreAge")).toBe("十八岁");
  expect((await read(a)).books[0].cards[0].character?.age).toBe("十八");
  await a.press("id:loreSave");
  const c = (await read(a)).books[0].cards[0];
  expect(c.character?.age).toBe("十八岁");
  expect(c.character?.voice).toBe("句尾上扬");
  expect(c.character?.aliases?.length).toBe(2);
  await a.press("id:loreAdd");
  await a.type("id:loreName", "新船员");
  await a.press("id:loreCancel");
  expect((await read(a)).books[0].cards.length).toBe(2);
  await a.press("id:loreAdd");
  await a.type("id:loreName", "港长");
  await a.press("id:loreSave");
  expect((await read(a)).books[0].cards[2].title).toBe("港长");
});
test("旧工作流世界要点可编辑，保存后新卡片接替原要点，删除可取消", async () => {
  const a = await desk(fixture(), 860);
  await flow(a);
  await a.press("id:workflow-世界");
  await a.waitFor("旧港");
  await a.type("id:loreName", "湾");
  await a.type("id:loreContent", "一年两次潮汐");
  await a.press("id:loreSave");
  let b = (await read(a)).books[0];
  expect(b.prosePlan?.worldItems?.length).toBe(0);
  expect(b.cards[2].title).toBe("旧港湾");
  expect(b.cards[2].content).toBe("一年两次潮汐");
  await a.press("id:loreRemove-0");
  await a.press("id:loreKeep");
  expect(a.value("id:loreName")).toBe("旧港湾");
  await a.press("id:loreRemove-0");
  await a.press("id:loreConfirm");
  b = (await read(a)).books[0];
  expect(b.cards[2].removed).toBe(true);
  expect(a.requests().length).toBe(0);
});
test("角色润色显式确认，仅发送该字段，支持单独撤销", async () => {
  const a = await desk();
  await a.press("id:rail-角色");
  await a.press("id:polish-appearance");
  await a.waitFor("确认发送");
  expect(a.requests().length).toBe(0);
  await a.press("id:loreConfirm");
  await a.waitFor("role:button[撤销外貌特征润色]");
  expect(a.value("id:loreAppearance")).toBe("披一身青布。");
  const request = JSON.stringify(a.requests());
  expect(request.includes("灰衣")).toBe(true);
  expect(request.includes("引火")).toBe(false);
  await a.press("role:button[撤销外貌特征润色]");
  expect((await read(a)).books[0].cards[0].character?.appearance).toBe("灰衣");
});
test("别名按回车逐项提交，点击移除，不重复加入本名和已有标签", async () => {
  const a = await desk();
  await a.press("id:rail-角色");
  await a.type("id:loreAliases", "小灯、掌灯人、阿烛");
  await a.keyboard.press("enter");
  expect(a.value("id:loreAliases")).toBe("");
  expect((await read(a)).books[0].cards[0].character?.aliases?.join(",")).toBe(
    "阿烛,小灯",
  );
  await a.press("role:button[移除别名阿烛]");
  expect((await read(a)).books[0].cards[0].character?.aliases?.join(",")).toBe(
    "小灯",
  );
});
test("工作流与普通侧栏交错修改同一角色时，拒绝旧表单覆盖新内容", async () => {
  const a = await desk();
  await flow(a);
  await a.type("id:loreAge", "岁");
  await a.press("普通编辑");
  await a.press("id:rail-角色");
  await a.type("id:loreAppearance", "蓝帽");
  await a.keyboard.press("tab");
  await a.press("id:writingPanelClose");
  await a.press("自动生文");
  if (!a.shows("id:loreAge")) await a.press("id:workflow-角色");
  expect(a.value("id:loreAge")).toBe("十八岁");
  await a.press("id:loreSave");
  await a.waitFor("资料已在别处修改，请取消编辑后重新核对");
  await a.press("id:loreCancel");
  expect(a.value("id:loreAppearance")).toBe("灰衣蓝帽");
  const c = (await read(a)).books[0].cards[0];
  expect(c.character?.age).toBe("十八");
});
