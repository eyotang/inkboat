import { open, test, expect } from "nsh/test";
import { initial } from "../../src/core/library";
import { homeItems } from "../../src/core/palette";

const options = { width: 500, height: 475, platform: "macos" as const };
test("19 个入口均有对应页面，返回首页保持原作品，离线功能不发送", async () => {
  const l = initial();
  l.books[0].name = "临港";
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(l) },
  });
  await a.waitFor("已保存");
  const targets: Record<string, string> = {
    我的作品: "创建作品",
    "Agent 写作": "新对话",
    工作流建书: "新建工作流草稿",
    书籍检索: "导入本地书目",
    竞品拆书: "筛选与选章",
    灵感速记: "灵感列表",
    工作流历史: "前往工作流建书",
    封面制作: "选择封面",
    听书: "这一章还没有正文",
    灵感素材: "只看本书",
    参考与素材: "收起参考",
    提示词管理: "编辑器-续写补全",
    模型管理: "我的模型",
    备份与恢复: "选择砚舟 ZIP",
    微信机器人: "本地预演",
    检查更新: "比较版本",
    问题反馈: "展开反馈草稿",
    榜单风向: "番茄阅读榜 · 男频 · 全部",
    码字统计: "今日概览 · 共 0 字",
  };
  expect(homeItems.length).toBe(19);
  for (const name of homeItems) {
    expect(typeof targets[name]).toBe("string");
    await a.press(name==="灵感速记"?"id:quick-灵感速记":name);
    await a.waitFor(targets[name]);
    await a.press(a.shows("返回首页") ? "返回首页" : "书架");
    if(name==="听书")await a.press("返回首页");
    await a.waitFor("临港");
    expect(a.requests().length).toBe(0);
    console.log(name, targets[name]);
  }
});
test("仅调整备份不连带应用未提交的写作目标", async () => {
  const l = initial();
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(l) },
  });
  await a.waitFor("已保存");
  await a.press("码字统计");
  await a.type("id:otherDaily", "4200");
  await a.press("返回首页");
  await a.press("备份与恢复");
  await a.press("自动与增量备份");
  await a.press("应用备份份数");
  await a.waitFor("设置已应用，缩减轮换范围不会删除旧文件");
  await a.wait(350);
  expect(JSON.parse(a.storage()["library.v1"]).preferences.otherDaily).toBe(
    l.preferences.otherDaily,
  );
  expect(a.requests().length).toBe(0);
});
