import { open, test, expect } from "nsh/test";

import { initial } from "../../src/core/library";
const button = (label: string) => "role:button[" + label + "]";

test("书架操作静止可辨，悬停有反馈，管理态与删除确认分明", async () => {
  const bookcase = initial();
  bookcase.books.push({ ...initial().books[0], name: "合成二", localBookId: 2 });
  const app = await open("../../App.tsx", {
    width: 1216, height: 780, platform: "macos",
    storage: { "library.v1": JSON.stringify(bookcase) },
  });
  await app.waitFor("已保存");
  for (const scheme of ["light", "dark"] as const) {
    await app.setColorScheme(scheme);
    const manage = button("管理书架");
    const base = app.viewStyle(manage)!;
    console.log(scheme, "管理书架", base, app.layout(manage));
    expect(Boolean(base.backgroundColor)).toBe(true);
    expect(base.borderWidths?.[0]).toBe(1);
    expect(app.layout(manage)!.height >= 32).toBe(true);
    await app.hover(manage);
    expect(app.viewStyle(manage)!.backgroundColor !== base.backgroundColor).toBe(true);
    await app.press(manage);
    expect(app.accessibility(button("收起管理"))?.selected).toBe(true);
    expect(app.enabled(button("加入分组"))).toBe(false);
    await app.type("id:shelfGroup", "临时组");
    expect(app.enabled(button("加入分组"))).toBe(true);
    const remove = button("移入回收站");
    expect(app.viewStyle(remove)!.borderColors?.[0] !== base.borderColors?.[0]).toBe(true);
    await app.press(remove);
    expect(app.viewStyle(button("确认移入回收站"))!.backgroundColor !==
      app.viewStyle(button("取消删除"))!.backgroundColor).toBe(true);
    await app.press("取消删除");
    await app.press("收起管理");
    await app.hover(button("继续写作"));
  }
  expect(app.requests().length).toBe(0);
});

test("两种配色和五种窗口下，工具栏与素材分类可见，已选项、主次操作可分辨", async () => {
  const app = await open("../../App.tsx", {width: 1216, height: 780, platform: "macos"});
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  const fill = (name: string) => app.viewStyle(button(name))?.backgroundColor;
  for (const scheme of ["light","dark"] as const) {
    await app.setColorScheme(scheme);
    for (const width of [500, 756, 850, 1100, 1216]) {
      await app.setViewport(width, width >= 1100 ? 780 : 475);
      const wide = width >= 1100;
      const focus = app.layout(button("全屏"))!;
      if (wide) {
        await app.hover("id:draft");
        expect(app.viewStyle("id:writingShortcuts")?.effectiveOpacity).toBe(0);
        await app.hover(button("字体"));
        expect(app.viewStyle("id:writingShortcuts")?.effectiveOpacity).toBe(1);
        expect(app.layout(button("全屏"))?.x).toBe(focus.x);
      }
      let last = 0;
      for (const name of ["书架", "目录", "排版", "素材", ...(wide ? ["设定", "全屏"] : ["全屏", "设定"]), "替换", "历史", "工具"]) {
        const rect = app.layout(button(name))!;
        expect(rect.clipped).toBe(false);
        expect(rect.x >= last && rect.x + rect.width <= width).toBe(true);
        expect(Boolean(fill(name))).toBe(true);
        expect(app.viewStyle(button(name))?.effectiveOpacity).toBe(1);
        last = rect.x + rect.width;
      }
      await app.press("素材");
      expect(app.accessibility(button("素材"))?.selected).toBe(true);
      if (wide) {
        await app.hover("id:draft");
        expect(app.viewStyle(button("素材"))?.effectiveOpacity).toBe(1);
      }
      await app.press("灵感卡");
      expect(app.accessibility(button("灵感卡"))?.selected).toBe(true);
      expect(fill("灵感卡") !== fill("角色卡")).toBe(true);
      expect(fill("新建卡片") !== fill("查看废稿")).toBe(true);
      for (const name of ["收起参考","查看全库灵感","新建卡片","查看废稿"]) {
        const rect = app.layout(button(name))!;
        console.log(scheme, width, name, rect);
        expect(rect.clipped).toBe(false);
      }
      await app.press("收起参考");
      expect(app.accessibility(button("素材"))?.selected).toBe(false);
    }
  }
  expect(app.requests().length).toBe(0);
});

test("历史空态与无效序号无法恢复，排版选中态能随引用和正文切换", async () => {
  const app = await open("../../App.tsx", {width: 1216, height: 780, platform: "macos"});
  await app.waitFor("尚未写入");
  await app.press("继续写作");
  await app.press("历史");
  expect(app.enabled(button("恢复上版"))).toBe(false);
  await app.press("收起历史");
  await app.type("id:draft","同一段");
  await app.press("排版");
  expect(app.accessibility(button("正文"))?.selected).toBe(true);
  await app.press("引用");
  expect(app.accessibility(button("引用"))?.selected).toBe(true);
  expect(app.accessibility(button("正文"))?.selected).toBe(false);
  await app.press("正文");
  expect(app.accessibility(button("引用"))?.selected).toBe(false);
  await app.press("完成排版");
  await app.press("历史");
  expect(app.enabled(button("恢复上版"))).toBe(true);
  await app.type("id:versionIndex","999");
  expect(app.enabled(button("恢复所选版本"))).toBe(false);
  expect(app.enabled(button("与当前对比"))).toBe(false);
  await app.clear("id:versionIndex");
  expect(app.enabled(button("恢复所选版本"))).toBe(true);
  await app.press("恢复所选版本");
  await app.press("取消恢复");
  expect(app.value("id:draft")).toBe("同一段");
});

test("设置、统计和备份显示真实选择，切换分组不改变正文", async () => {
  const app = await open("../../App.tsx", {width: 1216, height: 780, platform: "macos"});
  const selected = (name: string) => app.accessibility(button(name))?.selected;
  await app.waitFor("尚未写入");
  await app.press("设置");
  await app.press("id:settings-appearance");
  expect(selected("外观主题")).toBe(true);
  await app.press("暗夜水墨版");
  expect(selected("暗夜水墨版")).toBe(true);
  expect(selected("无界通透版")).toBe(false);
  await app.press("无界通透版");
  expect(selected("无界通透版")).toBe(true);
  await app.press("id:settings-save");
  await app.waitUntil(() => !app.shows("id:settings-save"));
  await app.press("码字统计");
  expect(selected("码字统计")).toBe(true);
  await app.press("15 天");
  expect(selected("15 天")).toBe(true);
  await app.press("id:calendar-2");
  expect(app.accessibility("id:calendar-2")?.selected).toBe(true);
  await app.press("下月");
  expect(app.accessibility("id:calendar-2")?.selected).toBe(false);
  await app.press("返回首页");
  await app.press("备份与恢复");
  await app.press("自动与增量备份");
  expect(selected("自动与增量备份")).toBe(true);
  expect(selected("导入与导出")).toBe(false);
  await app.press("20 分钟");
  expect(selected("20 分钟")).toBe(true);
  await app.press("书架");
  await app.press("继续写作");
  expect(app.value("id:draft")).toBe("");
  expect(app.requests().length).toBe(0);
});
