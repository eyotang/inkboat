import { open, test, expect } from "nsh/test";
import { book, initial } from "../../src/core/library";

const options = { platform: "macos" as const, width: 1320, height: 1020 };
const key = (d: Date) =>
  [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
test("统计跨书筛选不切换正在写的书，折线与月历共用同一筛选", async () => {
  const lib = initial(),
    now = new Date();
  lib.books[0].name = "渡口";
  lib.books[0].chapters[0].body = "留在渡口";
  lib.books[0].chapters[0].days[key(now)] = 8;
  const other = book(2);
  other.name = "江潮";
  other.chapters[0].days[key(now)] = 12;
  other.chapters[0].aiDays[key(now)] = 5;
  lib.books.push(other);
  const app = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(lib) },
  });
  await app.waitFor("已保存");
  await app.press("码字统计");
  await app.waitFor("今日概览 · 共 20 字");
  expect(
    app.layout("id:stats-today")!.x < app.layout("id:stats-chart")!.x,
  ).toBe(true);
  expect(
    app.layout("id:stats-calendar")!.x < app.layout("id:stats-goals")!.x,
  ).toBe(true);
  await app.press("选择作品");
  await app.press("江潮");
  await app.waitFor("今日概览 · 共 12 字");
  await app.press("30 天");
  await app.waitFor("近 30 天 · 其他输入 7 · 模型采纳 5");
  await app.press("id:calendar-" + now.getDate());
  await app.waitFor(
    now.getFullYear() +
      " 年 " +
      (now.getMonth() + 1) +
      " 月 " +
      now.getDate() +
      " 日 · 其他输入 7 · 模型采纳 5",
  );
  await app.setViewport(500, 475);
  expect(
    app.layout("id:stats-calendar")!.y < app.layout("id:stats-goals")!.y,
  ).toBe(true);
  await app.press("返回首页");
  await app.press("继续写作");
  expect(app.value("id:draft")).toBe("留在渡口");
  expect(app.requests().length).toBe(0);
});
test("码字计划可取消、拒绝超限、关闭目标，重开后保留", async () => {
  const app = await open("../../App.tsx", options);
  await app.waitFor("尚未写入");
  await app.press("码字统计");
  await app.press("修改计划");
  await app.clear("id:targetManual");
  await app.type("id:targetManual", "50001");
  await app.press("保存");
  await app.waitFor("每项请输入 0 至 50000 的整数");
  await app.press("取消");
  await app.press("修改计划");
  expect(app.value("id:targetManual")).toBe("4000");
  for (const field of ["id:targetManual", "id:targetAI"]) {
    await app.clear(field);
    await app.type(field, "0");
  }
  await app.press("保存");
  await app.waitFor("设置计划");
  await app.waitFor("已保存");
  const cold = await open("../../App.tsx", { ...options, storage: app.storage() });
  await cold.waitFor("已保存");
  await cold.press("码字统计");
  await cold.press("设置计划");
  expect(cold.value("id:targetAI")).toBe("0");
  expect(cold.value("id:targetManual")).toBe("0");
  await cold.press("古法码字目标增加一百");
  await cold.press("保存");
  await cold.waitFor("已保存");
  expect(JSON.parse(cold.storage()["library.v1"]).preferences.daily).toBe(100);
});
