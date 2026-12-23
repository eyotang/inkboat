import { test, open, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import { newPlan } from "../../src/core/plans";
const options = { width: 1024, height: 760, platform: "macos" as const };
const endpoint = "POST http://127.0.0.1:11434/api/generate";
function fixture(settings = "渔场") {
  const data = initial();
  data.books[0].plans.push({
    ...newPlan("fixture"),
    idea: "灯船",
    step: 2,
    settings,
    outline: JSON.stringify({
      titleOptions: [{ id: "t", name: "渔场" }],
      selectedTitleId: "t",
      selectedVolumeId: "v2",
      volumes: [
        {
          id: "v1",
          title: "出海",
          chapterCount: 6,
          chapterRange: { min: 4, max: 8 },
        },
        {
          id: "v2",
          title: "归来",
          chapterCount: 10,
          chapterRange: { min: 8, max: 12 },
          stages: [
            { id: "s1", title: "进港", goal: "报平安", mustHappen: ["引航"] },
            { id: "s2", title: "靠岸", goal: "会合" },
          ],
        },
      ],
      chapters: [],
      worldItems: ["海边小镇"],
    }),
  });
  return { "library.v1": JSON.stringify(data) };
}
test("全空动态卷编辑范围与阶段后可恢复、删回空卷并建成真实作品", async () => {
  const a = await open("../../App.tsx", { ...options, storage: fixture() });
  await a.waitFor("已保存");
  await a.press("工作流建书");
  await a.press("分卷编辑");
  await a.waitFor("本卷暂无章纲，写到本卷时将按规划分批生成。");
  expect(a.value("id:plan-volumeTitle")).toBe("归来");
  await a.clear("id:plan-range-max");
  await a.type("id:plan-range-max", "18");
  await a.type("id:plan-stage-goal", "见家人");
  await a.type("id:plan-stage-mustHappen", "；停船");
  await a.press("id:plan-stage-1");
  expect(a.value("id:plan-stage-title")).toBe("靠岸");
  await a.type("id:plan-stage-endState", "满载到家");
  await a.press("追加章纲");
  await a.press("移除这一章");
  await a.press("确认移除");
  await a.press("保存当前进度");
  await a.waitFor("已保存");
  const b = await open("../../App.tsx", { ...options, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("工作流建书");
  await b.waitFor("阶段锚点");
  expect(b.value("id:plan-range-max")).toBe("18");
  expect(b.value("id:plan-stage-goal")).toBe("报平安见家人");
  await b.press("下一步");
  await b.waitFor("全书预计 19 章，其余章纲在逐章生成时按卷规划。");
  await b.press("按方案建书并编辑");
  await b.waitFor("已保存");
  const book = JSON.parse(b.storage()["library.v1"]).books[1];
  expect(book.chapters.length).toBe(0);
  expect(book.volumeNames.join("、")).toBe("出海、归来");
  expect(book.prosePlan.volumes[1].chapterCount).toBe(13);
  expect(book.prosePlan.volumes[1].stages[0].mustHappen.join("、")).toBe(
    "引航、停船",
  );
  expect(book.prosePlan.volumes[1].stages[1].endState).toBe("满载到家");
  expect(a.requests().length + b.requests().length).toBe(0);
});
test("原版结构化设定可按分区编辑并生成角色资料和真实故事线", async () => {
  const response = JSON.stringify({
    worldCards: [{ title: "码头", content: "旧码头" }],
    core: { resources: { intro: "食物有限" } },
    characters: [{ name: "阿海", identity: "水手", aliases: ["船长"] }],
    storylines: [{ title: "归来", desc: "找人", keyEvent: "会合" }],
  });
  const a = await open("../../App.tsx", {
    ...options,
    storage: fixture(""),
    network: { [endpoint]: { body: { done: true, response } } },
  });
  await a.waitFor("已保存");
  await a.press("工作流建书");
  await a.press("下一步");
  expect(a.requests().length).toBe(0);
  await a.press("确认发送到本机模型");
  await a.waitFor("已填入，可修改");
  await a.press("角色卡");
  await a.type("id:plan-characters", "\n动机：救援");
  await a.press("按方案建书并编辑");
  await a.waitFor("已保存");
  const book = JSON.parse(a.storage()["library.v1"]).books[1];
  expect(book.cards[3].character.aliases[0]).toBe("船长");
  expect(book.cards[3].character.personality).toBe("身份：水手\n动机：救援");
  expect(book.stories.storylines[0].goal).toBe("会合");
  expect(a.requests().length).toBe(1);
});
