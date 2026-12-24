import { test, open, expect } from "nsh/test";
import { initial } from "../../src/core/library";
const options = { width: 1216, height: 780, platform: "macos" as const };

test("换肤、主题与自动备份开关随书库重开，设置覆盖层退出后仍能编辑", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  await a.press("id:个性换肤");
  await a.press("竹影清风");
  await a.press("id:切换主题");
  await a.press("森系护眼版");
  await a.press("设置");
  await a.waitFor("设置中心");
  await a.press("id:settings-autobackup");
  await a.press("id:settings-save");
  await a.waitFor("已保存");
  const l = JSON.parse(a.storage()["library.v1"]);
  expect(l.preferences.skin).toBe("竹影清风");
  expect(l.preferences.paperTone).toBe("green");
  expect(l.preferences.autoBackup).toBe(false);
  const b = await open("../../App.tsx", { ...options, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("设置");
  await b.waitFor("森系护眼版");
  await b.waitFor("竹影清风");
  await b.press("id:settings-autobackup");
  await b.press("id:settings-cancel");
  await b.waitFor("暂无作品");
  await b.press("进入写作模式");
  await b.waitFor("落笔");
  await b.type("id:bookName", "松林");
  await b.press("落笔");
  await b.waitFor("id:draft");
  await b.type("id:draft", "晨雾");
  expect(b.value("id:draft")).toBe("晨雾");
  expect(b.requests().length).toBe(0);
});

test("内置词可停用、恢复，与旧自定义词库合并，切换后不遗留陈旧检测结果", async () => {
  const l = initial();
  l.books[0].chapters[0].body = "风暴来临\n风暴与雷管";
  const a = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(l) },
  });
  await a.waitFor("已保存");
  await a.press("设置");
  await a.press("敏感词库");
  await a.press("检测本章");
  await a.waitFor("雷管 × 1 · 首见第 2 行");
  await a.press("雷管");
  expect(a.shows("雷管 × 1 · 首见第 2 行")).toBe(false);
  await a.type("id:lexiconWord", "风暴");
  await a.press("暴力血腥");
  await a.press("添加");
  await a.press("检测本章");
  await a.waitFor("风暴 × 2 · 首见第 1 行");
  await a.press("关闭");
  await a.waitFor("已保存");
  const b = await open("../../App.tsx", { ...options, storage: a.storage() });
  await b.waitFor("已保存");
  await b.press("设置");
  await b.press("敏感词库");
  await b.press("已停用 · 雷管");
  await b.press("风暴 · 暴力血腥 ×");
  await b.press("检测本章");
  await b.waitFor("雷管 × 1 · 首见第 2 行");
});

test("问题反馈只在作者点击时复制，浏览器链接不包含反馈或书目", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  await a.press("问题反馈");
  await a.press("复制并前往 GitHub");
  await a.waitFor("请输入问题标题");
  await a.type("id:feedbackTitle", "测试标题");
  await a.type("id:feedback", "本地合成描述");
  expect(a.openedUrls().length).toBe(0);
  await a.press("复制并前往 GitHub");
  expect(a.clipboard()?.includes("本地合成描述")).toBe(true);
  expect(a.openedUrls().join("")).toBe(
    "https://github.com/eyotang/inkboat/issues/new",
  );
  expect(a.requests().length).toBe(0);
});

test("Agent 共用导航和创作建议不自动请求模型", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  await a.press("Agent 写作");
  await a.waitFor("今天，想写点什么？");
  expect(a.layout("id:homeRail")!.width).toBe(56);
  const y = a.layout("id:studioQuestion")!.y;
  await a.press("开一本新书");
  expect(a.layout("id:studioQuestion")!.y).toBe(y);
  expect(a.value("id:studioQuestion")?.includes("创作方向")).toBe(true);
  const draft = a.value("id:studioQuestion");
  for (const section of ["记忆", "写作资源", "本书技能库"]) {
    await a.press(section);
    const input = a.layout("id:studioQuestion")!;
    expect(input.hidden).toBe(false);
    expect(input.x + input.width <= a.layout("id:agent-inspector")!.x).toBe(
      true,
    );
    await a.press("返回对话");
    expect(a.value("id:studioQuestion")).toBe(draft);
  }
  const toggle = a.layout("id:agent-sidebar-toggle")!;
  await a.press("收起对话列表");
  await a.waitFor("展开对话列表");
  expect(a.layout("id:agent-sidebar-toggle")!.x).toBe(toggle.x);
  expect(a.layout("id:agent-sidebar-toggle")!.y).toBe(toggle.y);
  expect(a.layout("id:homeRail")!.width).toBe(56);
  await a.press("展开对话列表");
  await a.waitFor("收起对话列表");
  expect(a.value("id:studioQuestion")).toBe(draft);
  await a.press("返回首页");
  await a.waitFor("我的书架");
  expect(a.requests().length).toBe(0);
});

test("在首页子页打开搜索，取消保留草稿，选择后正确跳转", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  await a.press("问题反馈");
  await a.type("id:feedback", "尚未提交");
  await a.keyboard.press("mod+k");
  await a.waitFor("id:globalSearch");
  await a.type("id:globalQuery", "备份");
  await a.keyboard.press("escape");
  expect(a.shows("id:globalSearch")).toBe(false);
  expect(a.value("id:feedback")).toBe("尚未提交");
  await a.press("id:搜索作品或功能");
  expect(a.value("id:globalQuery")).toBe("");
  await a.type("id:globalQuery", "首页");
  await a.keyboard.press("enter");
  await a.waitFor("我的书架");
  expect(a.shows("id:feedback")).toBe(false);
  expect(a.requests().length).toBe(0);
});

test("首页的进入写作模式按最近编辑排序，切到正确作品后再保存", async () => {
  const lib = initial();
  const newer = initial().books[0];
  newer.name = "最近的书";
  newer.localBookId = 2;
  newer.chapters[0].body = "霜落";
  newer.chapters[0].edited = Date.now();
  lib.books.push(newer);
  const app = await open("../../App.tsx", {
    ...options,
    storage: { "library.v1": JSON.stringify(lib) },
  });
  await app.waitFor("已保存");
  expect(app.layout("最近的书")!.y < app.layout("作品 1")!.y).toBe(true);
  await app.press("进入写作模式");
  expect(app.value("id:draft")).toBe("霜落");
  await app.type("id:draft", "庭前");
  await app.wait(420);
  const saved = JSON.parse(app.storage()["library.v1"]);
  expect(saved.index).toBe(1);
  expect(saved.books[0].chapters[0].body).toBe("");
  expect(saved.books[1].chapters[0].body).toBe("霜落庭前");
});

test("只有占位稿时禁止单书、ZIP、数据库导出，仍可使用全库 JSON", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  await a.press("备份与恢复");
  await a.waitFor("导出 JSON");
  for (const label of [
    "导出本书 TXT",
    "导出砚舟单书 JSON",
    "导出本地作品 ZIP",
    "导出 SQLite 副本",
  ]) {
    expect(a.shows(label)).toBe(true);
    expect(a.enabled(label)).toBe(false);
  }
  await a.press("导出 JSON");
  const lib = JSON.parse(a.value("id:transfer")!);
  expect(lib.starterId).toBe(lib.books[0].localBookId);
});

test("榜单反馈固定跳转时的筛选，复制预览后不向网址或菜单反馈泄漏搜索词", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  await a.press("榜单风向");
  await a.waitFor("番茄阅读榜 · 男频 · 全部");
  await a.press("都市高武");
  await a.type("id:rankSearch", "  落潮以后  ");
  await a.press("id:rankFeedback");
  await a.waitFor("当前上下文");
  expect(a.layout("id:feedbackContact")?.width).toBe(360);
  await a.type("id:feedbackTitle", " 查询 ");
  await a.press("填入示例");
  await a.press("复制内容");
  const preview = [
    "问题标题：查询",
    "问题描述：",
    "问题页面：",
    "复现步骤：",
    "实际结果：",
    "期望结果：",
    "",
    "上下文信息：",
    "- from：novelRank",
    "- 平台：fanqie",
    "- platformName：番茄小说网",
    "- 榜单类型：reading",
    "- rankTypeLabel：阅读榜",
    "- 男女频：male",
    "- genderLabel：男频",
    "- 分类编码：1_2_1014",
    "- categoryName：都市高武",
    "- 搜索词：落潮以后",
    "- bookTitle：落潮以后",
  ].join("\n");
  expect(a.clipboard()).toBe(preview);
  await a.setViewport(500, 475);
  expect(
    a.layout("id:feedbackContact")!.y > a.layout("id:feedbackForm")!.y,
  ).toBe(true);
  await a.press("复制并前往 GitHub");
  expect(a.clipboard()).toBe(preview);
  expect(a.openedUrls().join("")).toBe(
    "https://github.com/eyotang/inkboat/issues/new",
  );
  await a.press("返回首页");
  await a.press("问题反馈");
  expect(a.shows("当前上下文")).toBe(false);
  await a.press("复制内容");
  expect(a.clipboard()).toBe("问题标题：未填写\n问题描述：\n未填写");
  expect(a.requests().length).toBe(0);
});

test("砚舟反馈只链接项目仓库，无远程二维码", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  await a.press("问题反馈");
  const site = "https://github.com/eyotang/inkboat";
  await a.press("查看已有问题");
  expect(a.openedUrls()[0]).toBe(site + "/issues");
  await a.failOpenUrls(site);
  await a.press("砚舟项目主页");
  await a.waitFor("未能打开页面，请在浏览器中访问 " + site);
  expect(a.requests().length).toBe(0);
});

test("反馈校验空描述，标题上限、取消设置和打开网页失败均保留原文", async () => {
  const a = await open("../../App.tsx", options);
  await a.waitFor("尚未写入");
  await a.press("问题反馈");
  await a.type("id:feedbackTitle", "字".repeat(121));
  expect(a.value("id:feedbackTitle")?.length).toBe(120);
  await a.type("id:feedback", "  ");
  await a.press("复制并前往 GitHub");
  await a.waitFor("请输入问题描述");
  expect(a.openedUrls().length).toBe(0);
  await a.press("填入示例");
  await a.press("id:rail-设置");
  await a.waitFor("设置中心");
  await a.press("id:settings-cancel");
  await a.failOpenUrls("https://github.com/*");
  await a.press("复制并前往 GitHub");
  await a.waitFor(
    "未能打开页面，请在浏览器中访问 https://github.com/eyotang/inkboat/issues/new",
  );
  expect(a.clipboard()).toBe(
    "问题标题：" +
      "字".repeat(120) +
      "\n问题描述：\n问题页面：\n复现步骤：\n实际结果：\n期望结果：",
  );
  expect(a.value("id:feedbackTitle")?.length).toBe(120);
});
