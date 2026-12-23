import { open, expect, test } from "nsh/test";
import { initial, decode } from "../../src/core/library";
const root = "/合成测试";
const raw = () => {
  const d = initial();
  d.books[0].name = "落潮以后";
  d.books[0].chapters[0].body = "回到港口。";
  d.preferences.copies = 2;
  return JSON.stringify(d);
};
const seed = () => ({
  "editor.preferences": JSON.stringify(decode(raw()).preferences),
  "library.v1": raw(),
  "library.v1.backup": raw(),
});
const options = { platform: "macos" as const, width: 1512, height: 875 };
type App = Awaited<ReturnType<typeof open>>;
async function enter(a: App) {
  await a.press("设置");
  await a.press("id:settings-sync");
  await a.waitFor("id:settings-sync-content");
}
async function start(storage: Record<string, string> = seed(), height = 875) {
  const a = await open("../CenterSyncHarness.tsx", {
    ...options,
    height,
    storage,
  });
  await a.waitFor("已保存");
  await enter(a);
  return a;
}
const prefs = (a: App) => JSON.parse(a.storage()["editor.preferences"]);
async function change(a: App, text: string) {
  await a.press("修改目录");
  await a.clear("id:sync-directory");
  await a.type("id:sync-directory", text);
  await a.press("使用此目录");
}
async function close(a: App, save: boolean) {
  await a.press(save ? "id:settings-save" : "id:settings-cancel");
  await a.waitUntil(() => !a.shows("id:settings-save"));
}
test("保存与备份显示最近一份轮换时间，未保存不创建目录，取消保留频率、保留份数及原目录", async () => {
  const path = root + "/inkboat-auto-0.json";
  const a = await start({
    ...seed(),
    [path]: raw(),
    [root + "/inkboat-auto-1.json"]: raw(),
  });
  await a.waitFor("备份时间 1714440001000");
  expect(a.storage()["fixture-prompt-directory"]).toBe(root + "/砚舟提示词");
  expect(
    Object.keys(a.storage()).filter((key) =>
      key.startsWith("prompt.working.v1."),
    ).length,
  ).toBe(17);
  expect(a.shows("最近本地备份：暂无")).toBe(false);
  await a.press("id:sync-frequency");
  await a.press("每 20 分钟");
  await a.press("id:sync-more");
  expect(a.value("id:sync-copies")).toBe("3");
  await change(a, "../不合法");
  await a.waitFor("目录名限 1–32 个中文、英文字母、数字、横线或下划线");
  await a.clear("id:sync-directory");
  await a.type("id:sync-directory", "Draft");
  await a.press("使用此目录");
  await a.waitFor(root + "/inkboat-archives-draft");
  await a.waitFor("备份目录已修改，请先保存设置再使用新目录。");
  expect(a.accessibility("id:sync-now")?.disabled).toBe(true);
  expect(a.storage()["fixture-directory"]).toBe(undefined);
  await close(a, false);
  expect(prefs(a).minutes).toBe(10);
  expect(prefs(a).copies).toBe(2);
  expect(prefs(a).archiveDir).toBe("");
  expect(a.storage()["fixture-directory"]).toBe(undefined);
  expect(a.storage()[path]).toBe(raw());
  expect(a.requests().length).toBe(0);
});
test("目录创建失败不提交；再次保存写入新目录和轮换偏好，重开保留，旧备份不覆盖", async () => {
  const a = await start({ ...seed(), [root + "/inkboat-auto-0.json"]: raw() });
  await change(a, "失败");
  await a.press("id:settings-save");
  await a.waitFor("备份目录不可用，请检查目录设置");
  expect(prefs(a).archiveDir).toBe("");
  await change(a, "新目录");
  await a.press("id:sync-frequency");
  await a.press("每 30 分钟");
  await a.press("id:sync-less");
  expect(a.value("id:sync-copies")).toBe("1");
  expect(a.accessibility("id:sync-less")?.disabled).toBe(true);
  await close(a, true);
  expect(prefs(a).archiveDir).toBe("新目录");
  expect(prefs(a).minutes).toBe(30);
  expect(prefs(a).copies).toBe(1);
  const path = root + "/inkboat-archives-新目录";
  expect(a.storage()["fixture-directory"]).toBe(path);
  const b = await start(a.storage());
  await b.waitFor("最近本地备份：暂无");
  await b.press("打开目录");
  expect(b.storage()["fixture-reveal"]).toBe(path);
  await b.press("id:sync-now");
  await b.waitUntil(() => b.texts().some((t) => t.startsWith("文件备份 1 · ")));
  expect(b.shows("最近本地备份：暂无")).toBe(false);
  expect(decode(b.storage()[path + "/inkboat-auto-0.json"]).books[0].name).toBe(
    "落潮以后",
  );
  expect(b.storage()[root + "/inkboat-auto-0.json"]).toBe(raw());
  expect(b.requests().length).toBe(0);
});
test("恢复前校验损坏文件，预览和取消均不写原稿，确认后原子追加", async () => {
  const a = await start({
    ...seed(),
    [root + "/inkboat-auto-0.json"]: "{",
    [root + "/inkboat-auto-1.json"]: raw(),
  });
  await a.press("恢复备份");
  await a.press("id:sync-read-1");
  await a.waitFor("备份编号无效、文件不存在或已损坏，未导入");
  await a.press("id:sync-read-2");
  await a.waitFor("备份校验通过 · 1 部作品，可追加恢复。");
  await a.waitFor("落潮以后 · 1 章");
  await a.press("id:sync-dismiss");
  expect(a.storage()["library.v1"]).toBe(raw());
  await a.press("恢复备份");
  await a.press("id:sync-read-2");
  await a.press("追加恢复");
  await a.waitFor("作品总数 2");
  expect(
    decode(a.storage()[root + "/inkboat-library.json"])
      .books.map((b) => b.chapters[0].body)
      .join(),
  ).toBe("回到港口。,回到港口。");
  expect(a.requests().length).toBe(0);
});
test("增量块先校验后恢复，校验损坏的清单不会追加作品", async () => {
  const a = await start(seed(), 1250);
  await a.press("增量备份");
  await a.waitFor("增量备份 1 · 新写 1 / 1 个不同章节");
  const saved = a.storage();
  await a.press("校验增量");
  await a.press("读取增量");
  await a.waitFor("备份校验通过 · 1 部作品，可追加恢复。");
  await a.press("追加恢复");
  await a.waitFor("作品总数 2");
  const invalid = await start({
    ...saved,
    [root + "/inkboat-inc-0.json"]: "{}",
  });
  await invalid.press("恢复备份");
  await invalid.press("读取增量");
  await invalid.waitFor("备份编号无效、文件不存在或已损坏，未导入");
  expect(invalid.shows("追加恢复")).toBe(false);
  expect(invalid.storage()["library.v1"]).toBe(raw());
  expect(a.requests().length + invalid.requests().length).toBe(0);
});
test("ZIP 先校验再合并或两次确认覆盖，可恢复覆盖前的快照", async () => {
  const a = await start(seed(), 1250);
  await a.press("一键备份");
  await a.waitUntil(() =>
    a.texts().some((t) => t.startsWith("已导出 1 部作品 · ")),
  );
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() => a.texts().some((t) => t.includes("版本历史")), {
    timeout: 30000,
  });
  await a.waitFor("落潮以后 · 1 章");
  await a.waitUntil(() =>
    a.texts().some((t) => t.includes("应用备份中的写作偏好")),
  );
  await a.press("完整覆盖");
  await a.press("开始恢复");
  await a.waitFor("确认完整覆盖");
  await a.press("id:sync-dismiss");
  expect(a.storage()["library.v1"]).toBe(raw());
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() => a.texts().some((t) => t.includes("版本历史")), {
    timeout: 30000,
  });
  await a.press("合并到现有数据");
  await a.press("开始恢复");
  await finish(a, true);
  await a.waitFor("作品总数 2");
  expect(a.storage()["probe.safety-path"]).toBe(undefined);
  await enter(a);
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() => a.texts().some((t) => t.includes("版本历史")), {
    timeout: 30000,
  });
  await a.press("完整覆盖");
  await a.press("开始恢复");
  await a.press("确认完整覆盖");
  await finish(a, false);
  await a.waitFor("作品总数 1");
  const path = a.storage()["zip.previous"];
  expect(decode(a.storage()[path]).books.length).toBe(2);
  const safety = a.storage()["probe.safety-data"];
  expect(
    /^\/合成测试\/砚舟安全备份-\d{8}-\d{6}-\d{3}\.zip$/.test(
      a.storage()["probe.safety-path"],
    ),
  ).toBe(true);
  const fresh = await start({ ...seed(), "fixture-safety": safety }, 1250);
  await fresh.press("一键恢复");
  await fresh.press("id:sync-choose-archive");
  await fresh.waitUntil(() =>
    fresh.texts().some((t) => t.includes("2 本 · 2 章")),
  );
  await fresh.press("开始恢复");
  await fresh.press("id:sync-safety");
  await fresh.waitFor("开始恢复");
  await fresh.press("开始恢复");
  await fresh.press("确认完整覆盖");
  await finish(fresh, false);
  await fresh.waitFor("作品总数 2");
  expect(fresh.storage()["probe.safety-path"]).toBe(undefined);
  const recovered = decode(fresh.storage()[root + "/inkboat-library.json"]);
  expect(recovered.books.map((b) => b.chapters[0].body).join("|")).toBe(
    "回到港口。|回到港口。",
  );
  await enter(a);
  await a.press("恢复覆盖前快照");
  await a.waitFor("已读取覆盖前快照 · 2 部作品。选择覆盖恢复或追加。");
  await a.press("完整覆盖");
  await a.press("确认完整覆盖");
  await a.waitFor("作品总数 2");
  expect(a.requests().length).toBe(0);
});
test("无桌面目录时显示设备说明并停用本机文件操作，可禁用定时任务、编辑份数并保存", async () => {
  const a = await open("../../App.tsx", { ...options, storage: seed() });
  await a.waitFor("已保存");
  await enter(a);
  await a.waitFor("桌面客户端支持目录管理");
  expect(a.accessibility("id:sync-now")?.disabled).toBe(true);
  await a.press("id:sync-frequency");
  await a.press("关闭自动备份");
  await a.clear("id:sync-copies");
  await a.type("id:sync-copies", "100");
  expect(a.accessibility("id:sync-more")?.disabled).toBe(true);
  await close(a, true);
  expect(decode(a.storage()["library.v1"]).preferences.copies).toBe(100);
  expect(decode(a.storage()["library.v1"]).preferences.autoBackup).toBe(false);
  expect(a.requests().length).toBe(0);
});

test("ZIP 预览每日目标，合并保留本地值，覆盖恢复零目标，快照回滚", async () => {
  const a = await start({ ...seed(), "fixture-goals": "1" }, 1250);
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() => a.texts().some((t) => t.includes("版本历史")), {
    timeout: 30000,
  });
  await a.waitUntil(() =>
    a.texts().some((t) => t.includes("古法 1234 字，AI 0 字")),
  );
  await a.press("合并到现有数据");
  await a.press("开始恢复");
  await finish(a, true);
  await a.waitFor("作品总数 2");
  expect(prefs(a).tone).toBe(2);
  expect(prefs(a).typingEffect).toBe("mist");
  expect(prefs(a).typewriter).toBe(60);
  expect(prefs(a).focusMode).toBe(true);
  expect(prefs(a).wordCountMode).toBe("text");
  expect(prefs(a).lineHeight).toBe(38);
  expect(prefs(a).minutes).toBe(30);
  expect(prefs(a).copies).toBe(8);
  expect(prefs(a).otherDaily).toBe(4000);
  expect(prefs(a).modelDaily).toBe(4000);
  await enter(a);
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() => a.texts().some((t) => t.includes("版本历史")), {
    timeout: 30000,
  });
  await a.press("完整覆盖");
  await a.press("开始恢复");
  await a.press("确认完整覆盖");
  await finish(a, false);
  await a.waitFor("作品总数 1");
  expect(prefs(a).otherDaily).toBe(1234);
  expect(prefs(a).modelDaily).toBe(0);
  expect(prefs(a).daily).toBe(1234);
  await enter(a);
  await a.press("恢复覆盖前快照");
  await a.press("完整覆盖");
  await a.press("确认完整覆盖");
  await a.waitFor("作品总数 2");
  expect(prefs(a).otherDaily).toBe(4000);
  expect(prefs(a).modelDaily).toBe(4000);
});
test("同名书 ZIP 取消不写，合并和覆盖按本机新编号保存位置并应用关闭开关", async () => {
  const local = decode(raw());
  Object.assign(local.preferences, {
    hiddenHome: ["听书", "首页"],
    desktopExtras: true,
    scale: 12 / 14,
  });
  const value = JSON.stringify(local);
  const a = await start(
    {
      "editor.preferences": JSON.stringify(local.preferences),
      "library.v1": value,
      "library.v1.backup": value,
      "fixture-position": "1",
    },
    1250,
  );
  const key = "ew-writing-positions";
  const check = () => {
    const data = decode(a.storage()[root + "/inkboat-library.json"]);
    const book = data.books[data.index];
    expect(prefs(a).hiddenHome.join(",")).toBe("Agent 写作,我的作品,听书");
    expect(prefs(a).desktopExtras).toBe(true);
    expect(prefs(a).scale).toBe(18 / 14);
    const rows = JSON.parse(a.storage()[key]);
    const matching = Object.keys(rows).filter((k) =>
      k.startsWith(book.localBookId + ":"),
    );
    expect(matching.length).toBe(1);
    expect(rows[matching[0]].pos).toBe(9);
    expect(rows[matching[0]].scrollTop).toBe(212);
    expect(a.storage()["ew-restore-writing-position"]).toBe("false");
    return book.localBookId;
  };
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() => a.texts().some((t) => t.includes("版本历史")), {
    timeout: 30000,
  });
  await a.waitUntil(() =>
    a.texts().some((t) => t.includes("回到上次编辑位置”将关闭")),
  );
  await a.press("id:sync-dismiss");
  expect(prefs(a).scale).toBe(12 / 14);
  expect(prefs(a).hiddenHome.join(",")).toBe("听书,首页");
  expect(a.storage()[key]).toBe(undefined);
  expect(a.storage()["ew-restore-writing-position"]).toBe(undefined);
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() => a.texts().some((t) => t.includes("版本历史")), {
    timeout: 30000,
  });
  await a.press("合并到现有数据");
  await a.press("开始恢复");
  await finish(a, true);
  await a.waitUntil(() => !a.shows("id:settings-sync"));
  const first = check();
  expect(Object.keys(JSON.parse(a.storage()[key])).length).toBe(1);
  await enter(a);
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitUntil(() => a.texts().some((t) => t.includes("版本历史")), {
    timeout: 30000,
  });
  await a.press("完整覆盖");
  await a.press("开始恢复");
  await a.press("确认完整覆盖");
  await finish(a, false);
  await a.waitUntil(() => !a.shows("id:settings-sync"));
  expect(check() > first).toBe(true);
  expect(a.requests().length).toBe(0);
});

test("系统目录选择、放弃、失效与重开，两类文件同号时可分别校验和恢复", async () => {
  const token = "af".repeat(16);
  const boot = async (storage: Record<string, string>) => {
    const a = await open("../ExternalFolderHarness.tsx", {
      ...options,
      height: 1250,
      storage,
      network: {},
    });
    await a.waitFor("已保存");
    await enter(a);
    return a;
  };
  const pick = async (a: App) => {
    await a.press("修改目录");
    await a.waitFor("/模拟选取/砚舟备份");
    expect(a.enabled("id:sync-now")).toBe(false);
  };
  const cancel = await boot({ ...seed(), "mock.cancel": "1" });
  await cancel.press("修改目录");
  expect(cancel.enabled("id:sync-now")).toBe(true);
  await close(cancel, false);
  const denied = await boot({ ...seed(), "mock.offline": "1" });
  await pick(denied);
  await denied.press("id:settings-save");
  await denied.waitFor("备份目录不可用，请检查目录设置");
  expect(prefs(denied).archiveDir).toBe("");
  const a = await boot(seed());
  await pick(a);
  await close(a, false);
  expect(a.storage()["mock.prepared"]).toBe(undefined);
  await enter(a);
  await pick(a);
  await close(a, true);
  expect(prefs(a).archiveDir).toBe("@" + token);
  const b = await boot(a.storage());
  await b.waitFor("/模拟选取/砚舟备份");
  await b.press("打开目录");
  expect(b.storage()["mock.reveal"]).toBe(token);
  await b.press("id:sync-now");
  await b.waitUntil(() => b.texts().some((t) => t.startsWith("文件备份 1 ·")));
  await b.press("增量备份");
  await b.waitFor("增量备份 1 · 新写 1 / 1 个不同章节");
  const saved = b.storage();
  expect(saved[root + "/inkboat-auto-0.json"]).toBe(undefined);
  expect(decode(saved[token + "/inkboat-auto-0.json"]).books[0].name).toBe(
    "落潮以后",
  );
  await b.press("恢复备份");
  await b.waitFor("id:sync-read-1");
  await b.press("id:sync-inc-read-1");
  await b.waitFor("落潮以后 · 1 章");
  await b.press("追加恢复");
  await b.waitUntil(() => !b.shows("id:settings-save"));
  expect(decode(b.storage()[root + "/inkboat-library.json"]).books.length).toBe(
    2,
  );
  const c = await boot({ ...saved, "mock.offline": "1" });
  await c.press("id:sync-now");
  await c.waitFor("文件备份失败，请检查所选目录、磁盘连接和写入权限");
  expect(c.storage()[token + "/inkboat-auto-1.json"]).toBe(undefined);
  await c.press("应用内目录");
  await c.press("使用此目录");
  await close(c, true);
  expect(prefs(c).archiveDir).toBe("");
  expect(c.storage()[token + "/inkboat-auto-0.json"]).toBe(
    saved[token + "/inkboat-auto-0.json"],
  );
});

test("砚舟恢复逐本提交，坏资料隔离，重试不重复成功副本", async () => {
  const scan = {
    directory: "砚舟备份",
    warnings: [],
    files: [
      { path: "第一部_-1/卷_4/第一章_3/20261015-130000.txt", content: "秋水" },
      {
        path: "第二部_-2/资料/20261015-140000.json",
        content: JSON.stringify({
          version: 1,
          bookId: -2,
          reference: { characters: [{ id: 3, bookId: -8, name: "异书" }] },
        }),
      },
      { path: "第三部_-3/卷_4/第一章_3/20261015-140000.txt", content: "长天" },
    ],
  };
  const a = await start({ ...seed(), "fixture-scan": JSON.stringify(scan) });
  await a.press("恢复备份");
  await a.waitUntil(() => a.enabled("id:folder-pick"));
  await a.press("id:folder-pick");
  await a.waitFor("id:folder-book-2");
  const lib = () =>
    decode(
      a.storage()[root + "/inkboat-library.json"] ?? a.storage()["library.v1"],
    );
  await a.press("恢复所选");
  await a.waitFor("确认恢复");
  expect(lib().books.length).toBe(1);
  await a.press("确认恢复");
  await a.waitUntil(
    () => a.shows("查看作品") && a.enabled("id:folder-restore"),
  );
  expect(lib().books.length).toBe(3);
  expect(lib().books[1].chapters[0].body).toBe("秋水");
  expect(lib().books[2].chapters[0].body).toBe("长天");
  expect(prefs(a).copies).toBe(2);
  expect(a.enabled("id:folder-book-0")).toBe(false);
  expect(a.enabled("id:folder-book-1")).toBe(true);
  expect(a.enabled("id:folder-book-2")).toBe(false);
  await a.press("恢复所选");
  await a.press("确认恢复");
  await a.waitFor("恢复所选");
  expect(lib().books.length).toBe(3);
  expect(new Set(lib().books.map((b) => b.localBookId)).size).toBe(3);
});
test("一键恢复未选文件时禁用提交，重选与切换模式都会取消覆盖确认", async () => {
  const a = await start(seed(), 1250);
  await a.press("一键备份");
  await a.waitUntil(() =>
    a.texts().some((t) => t.startsWith("已导出 1 部作品 · ")),
  );
  await a.press("一键恢复");
  expect(a.accessibility("开始恢复")?.disabled).toBe(true);
  for (const change of ["合并到现有数据", "id:sync-choose-archive"]) {
    await a.press("id:sync-choose-archive");
    await a.waitFor("来源版本");
    await a.press("完整覆盖");
    await a.press("开始恢复");
    await a.waitFor("确认完整覆盖");
    await a.press(change);
    await a.waitFor("开始恢复");
  }
  await a.press("id:sync-dismiss");
  expect(a.storage()["library.v1"]).toBe(raw());
});

for (const fault of ["write", "read"])
  test("安全 ZIP 出错保留书库，明确关闭后可重试 " + fault, async () => {
    const a = await start(
      { ...seed(), "fixture-goals": "1", "fixture-safety-error": fault },
      1250,
    );
    await a.press("一键恢复");
    await a.press("id:sync-choose-archive");
    await a.waitFor("id:sync-safety");
    await a.press("开始恢复");
    await a.press("确认完整覆盖");
    await a.waitUntil(() =>
      a.texts().some((t) => t.includes("安全备份失败，未覆盖书库")),
    );
    expect(a.storage()["library.v1"]).toBe(raw());
    expect(a.storage()["zip.previous"]).toBe(undefined);
    await a.press("id:sync-safety");
    await a.press("开始恢复");
    await a.press("确认完整覆盖");
    await finish(a, false);
    await a.waitUntil(() => !a.shows("id:settings-sync"));
    expect(
      decode(a.storage()[root + "/inkboat-library.json"]).books[0].name,
    ).toBe("新目标");
    expect(decode(a.storage()[a.storage()["zip.previous"]]).books[0].name).toBe(
      "落潮以后",
    );
  });
async function finish(a: App, merge: boolean) {
  await a.waitFor("id:sync-result");
  expect(a.shows("id:sync-dismiss")).toBe(false);
  expect(a.shows("开始恢复")).toBe(false);
  expect(
    a
      .texts()
      .some((t) =>
        t.startsWith((merge ? "合并到现有数据" : "完整覆盖") + " · 作品 "),
      ),
  ).toBe(true);
  await a.press("id:sync-finish");
  await a.waitUntil(() => !a.shows("id:settings-sync"));
}
test("结果页保留安全路径，重启前保存受阻或重启失败均能留在原页重试", async () => {
  const a = await start(
    {
      ...seed(),
      "fixture-goals": "1",
      "restart.fail": "1",
      "restart.block": "1",
    },
    1250,
  );
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitFor("id:sync-safety");
  await a.press("开始恢复");
  await a.press("确认完整覆盖");
  await a.waitFor("id:sync-result");
  await a.waitFor(a.storage()["probe.safety-path"]);
  expect(a.storage()["probe.restart"]).toBe(undefined);
  await a.keyboard.press("Escape");
  await a.waitFor("重新启动应用");
  await a.press("id:sync-finish");
  await a.waitFor("请先保存或取消当前编辑");
  expect(a.storage()["probe.restart"]).toBe(undefined);
  await a.press("id:sync-finish");
  await a.waitFor("未能重新启动。请关闭应用后手动打开，已恢复的数据仍然保留。");
  expect(a.storage()["probe.restart"]).toBe("1");
  await finish(a, false);
  expect(a.storage()["probe.restart"]).toBe("2");
  expect(
    decode(a.storage()[root + "/inkboat-library.json"]).books[0].name,
  ).toBe("新目标");
});
test("覆盖后副本失败显示警告，重启前重试，不向新章节额外插入版本", async () => {
  const a = await start(
    { ...seed(), "fixture-goals": "1", "restart.copyFail": "1" },
    1250,
  );
  await a.press("一键恢复");
  await a.press("id:sync-choose-archive");
  await a.waitFor("id:sync-safety");
  await a.press("开始恢复");
  await a.press("确认完整覆盖");
  await a.waitFor("主文件已写入，副本写入失败。重启前将重试写入副本。");
  const restored = a.storage()[root + "/inkboat-library.json"];
  await a.press("id:sync-finish");
  await a.waitFor("主文件已写入，副本写入失败");
  expect(a.storage()["probe.restart"]).toBe(undefined);
  await finish(a, false);
  expect(a.storage()["probe.restart"]).toBe("1");
  expect(a.storage()["probe.copies"]).toBe("3");
  expect(a.storage()[root + "/inkboat-recovery.json"]).toBe(restored);
  expect(a.storage()[root + "/inkboat-library.json"]).toBe(restored);
  expect(a.storage()["zip.restore.pending"]).toBe(undefined);
});
