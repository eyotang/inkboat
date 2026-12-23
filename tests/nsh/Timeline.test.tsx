import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import { eventDate } from "../../src/core/dates";
const events = ["2025-02-20 靠岸", "2025-02-01 出航", "2025-02-08 遇雾"];
async function openCards(titles: string[], storage?: Record<string, string>) {
  const lib = initial();
  lib.books[0].cards = titles.map((title) => ({
    kind: "时间线",
    title,
    content: title,
    removed: false,
  }));
  const raw = JSON.stringify(lib);
  const a = await open("../../App.tsx", {
    platform: "macos",
    width: 756,
    height: 950,
    storage: storage ?? { "library.v1": raw, "library.v1.backup": raw },
  });
  await a.waitFor("已保存");
  await a.press("继续写作");
  await a.press("工具");
  await a.press("参考与素材");
  await a.press("时间线卡");
  return a;
}
for (const byDate of [false, true])
  test("同月节点与连线 " + (byDate ? "日期" : "手排"), async () => {
    const a = await openCards(events);
    await a.press(events[0]);
    await a.press("时间线关系图");
    await a.type("id:relationLabel", "因果");
    await a.press("连接 → " + events[2]);
    await a.waitFor("已保存");
    if (byDate) await a.press("按日期查看关系图");
    const texts = a.texts(),
      i = texts.findIndex((s) => s.includes("由「"));
    const nodes = texts.slice(i + 1, i + 4);
    console.log("节点", nodes);
    expect(JSON.stringify(nodes)).toBe(
      JSON.stringify(byDate ? [events[1], events[2], events[0]] : events),
    );
    await a.drag("id:node-0", "id:node-1");
    await a.waitFor("已保存");
    const cold = await openCards([], a.storage());
    await cold.press(events[0]);
    await cold.press("时间线关系图");
    await cold.waitFor("断开 · 因果 → " + events[2]);
    const words = cold.texts(),
      j = words.findIndex((s) => s.includes("由「"));
    console.log("重开手排", words.slice(j + 1, j + 4));
    expect(words[j + 1]).toBe(byDate ? events[0] : events[1]);
    expect(cold.requests().length).toBe(0);
  });
for (const suffix of ["9时出航", " 9时出航", "出航"])
  test("中文时刻 " + suffix, async () => {
    const feb = "2025年2月4日" + suffix,
      oct = "2025-10-3 靠岸";
    const a = await openCards([oct, feb]);
    const list = a.layout(feb)!.y < a.layout(oct)!.y;
    await a.press(feb);
    const normalized = a.shows("2025-02-04");
    await a.press("时间线关系图");
    await a.press("按日期查看关系图");
    const words = a.texts(),
      i = words.findIndex((s) => s.includes("由「"));
    console.log(feb, list, normalized, words.slice(i + 1, i + 3));
    expect(list && normalized).toBe(true);
    expect(words[i + 1]).toBe(feb);
    for (const bad of [
      "2025-02-041 靠岸",
      "2025-2-29",
      "2025年2月29日9时",
      "2025年2月444日",
    ])
      expect(eventDate(bad)).toBe("");
  });
test("同前缀超长事件的完整索引和双向排序",async()=>{
 const titles=events.map(t=>t.slice(0,11)+"沿岸".repeat(55)+t.slice(-2));
 const a=await openCards(titles);
 await a.press(titles[0]);await a.press("时间线关系图");await a.type("id:relationLabel","因果");await a.press("连接 → "+titles[2]);await a.waitFor("已保存");
 await a.waitFor("事件 1 → 事件 3 · 因果");await a.waitFor("事件 1 · "+titles[0]);
 await a.press("按日期查看关系图");await a.waitFor("事件 3 → 事件 2 · 因果");await a.waitFor("事件 2 · "+titles[2]);
});
test("编辑原版时间标签和摘要，重开后按实际日期排列",async()=>{
 const a=await openCards(["晚潮","早潮"]);await a.press("晚潮");
 await a.type("id:event-timeLabel","2026-02-10");await a.type("id:event-location","码头");await a.press("返回列表");
 await a.press("早潮");await a.type("id:event-timePoint","2026-01-01");await a.waitFor("已保存");
 const b=await openCards([],a.storage());await b.press("晚潮");expect(b.value("id:event-location")).toBe("码头");
 await b.press("时间线关系图");await b.press("按日期查看关系图");
 const rows=b.texts();expect(rows[rows.findIndex(s=>s.includes("由「"))+1]).toBe("早潮");
});
