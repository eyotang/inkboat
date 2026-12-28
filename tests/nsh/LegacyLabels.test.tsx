import { open, test, expect } from "nsh/test";
import { initial, book } from "../../src/core/library";
import { newInspiration } from "../../src/core/inspiration";
import { digest } from "../../src/exchange/archive";

const pixel =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const id = digest(new Uint8Array([...atob(pixel)].map((c) => c.charCodeAt(0))));
const text = "乙私未提交 QA-UNSAVED-B";
function seed(removed: boolean, inline: boolean) {
  const lib = initial();
  lib.books[0].name = "同名";
  lib.books.push({ ...book(2), name: "同名", localBookId: 2 });
  lib.lastBookId = 2;
  lib.inspirations.push({
    ...newInspiration((inline ? "#旧图 " : "") + text),
    tag: "旧图",
    removed,
    pinned: true,
    sparkUpdated: 100,
    sparkMedia: { type: "图片", id },
  });
  const raw = JSON.stringify(lib);
  return {
    "library.v1": raw,
    "library.v1.backup": raw,
    ["spark." + id]: "data:image/png;base64," + pixel,
  };
}
async function boot(storage: Record<string, string>) {
  const a = await open("../../App.tsx", {
    platform: "linux",
    width: 1240,
    height: 780,
    network: {},
    storage,
  });
  await a.waitFor("已保存");
  return a;
}
for (const [removed, inline] of [
  [true, false],
  [false, false],
  [true, true],
]) {
  test(
    "同名书从 Agent 底部直切，主副本独立标签和附件不变 · " +
      (removed ? "废稿" : "在用") +
      (inline ? "井号" : "独立"),
    async () => {
      const storage = seed(removed, inline);
      const a = await boot(storage);
      await a.press("Agent 写作");
      await a.press("选择作品");
      await a.press("同名 #2");
      await a.wait(570);
      await a.waitFor("已保存");
      const values = a.storage();
      const primary = JSON.parse(values["library.v1"]),
        backup = JSON.parse(values["library.v1.backup"]);
      console.log(
        "switch",
        primary.index,
        "removed",
        removed,
        "inline",
        inline,
        "labels",
        JSON.stringify([
          primary.inspirations[0].tag,
          backup.inspirations[0].tag,
        ]),
      );
      expect(primary.index).toBe(1);
      expect(primary.inspirations).toEqual(
        JSON.parse(storage["library.v1"]).inspirations,
      );
      expect(values["library.v1"]).toBe(values["library.v1.backup"]);
      expect(values["spark." + id]).toBe(storage["spark." + id]);
      const b = await boot(values);
      await b.press("灵感素材");
      if (removed) await b.press("查看废稿");
      await b.press("#旧图 · 1");
      expect(b.shows((inline ? "#旧图 " : "") + text)).toBe(true);
      expect(a.requests().length + b.requests().length).toBe(0);
    },
  );
}
test("显式改独立标签、取消及移除均不改正文，不把标签补进正文，重启仍生效", async () => {
  const a = await boot(seed(false, false));
  await a.press("灵感素材");
  await a.press("修改独立标签");
  await a.clear("id:legacyTag");
  await a.type("id:legacyTag", "新图");
  await a.press("取消改签");
  expect(a.shows("#旧图 · 1")).toBe(true);
  await a.press("修改独立标签");
  await a.clear("id:legacyTag");
  await a.type("id:legacyTag", "新图");
  await a.press("保存标签");
  await a.wait(530);
  const after = a.storage();
  const note = JSON.parse(after["library.v1"]).inspirations[0];
  expect([note.tag, note.content, note.sparkMedia.id]).toEqual([
    "新图",
    text,
    id,
  ]);
  const b = await boot(after);
  await b.press("灵感素材");
  await b.press("#新图 · 1");
  await b.press("修改独立标签");
  await b.press("移除独立标签");
  await b.wait(550);
  const final = b.storage(),
    row = JSON.parse(final["library.v1"]).inspirations[0];
  expect(row.tag).toBe(undefined);
  expect(row.content).toBe(text);
  expect(final["library.v1"]).toBe(final["library.v1.backup"]);
  const c = await boot(final);
  await c.press("灵感素材");
  expect(c.shows("#新图 · 1")).toBe(false);
  expect(c.shows(text)).toBe(true);
  expect(c.shows("查看图片")).toBe(true);
});

async function editBody(
  a: Awaited<ReturnType<typeof boot>>,
  before: string,
  after: string,
) {
  await a.press(before);
  await a.clear("id:inspirationEdit");
  await a.type("id:inspirationEdit", after);
  await a.press("完成编辑");
  await a.wait(620);
  const next = a.storage();
  expect(next["library.v1"]).toBe(next["library.v1.backup"]);
  expect(next["spark." + id]).toBe("data:image/png;base64," + pixel);
  const row = JSON.parse(next["library.v1"]).inspirations[0];
  expect(row.content).toBe(after);
  expect(row.pinned).toBe(true);
  expect(row.sparkMedia).toEqual({ type: "图片", id });
  expect(row.removed).toBe(false);
  expect(a.requests().length).toBe(0);
  return row;
}
const overlap = "#旧图 原文";
test("独立签与首个井号同名，冷启、同名异书、废稿恢复和仅副本恢复均保留来源", async () => {
  const a = await boot(seed(false, false));
  await a.press("灵感素材");
  const row = await editBody(a, text, overlap);
  expect(row.tag).toBe("旧图");
  const b = await boot(a.storage());
  await b.press("Agent 写作");
  await b.press("选择作品");
  await b.press("同名 #2");
  await b.wait(610);
  const saved = b.storage();
  expect(JSON.parse(saved["library.v1"]).index).toBe(1);
  expect(JSON.parse(saved["library.v1"]).inspirations[0]).toEqual(row);
  expect(saved["library.v1"]).toBe(saved["library.v1.backup"]);
  const c = await boot(saved);
  await c.press("灵感素材");
  await c.press("#旧图 · 1");
  await c.press("移至废稿");
  await c.wait(580);
  const trash = c.storage();
  expect(JSON.parse(trash["library.v1.backup"]).inspirations[0]).toEqual({
    ...row,
    removed: true,
  });
  const d = await open("../../App.tsx", {
    platform: "linux",
    width: 1240,
    height: 780,
    network: {},
    storage: {
      "library.v1.backup": trash["library.v1.backup"],
      ["spark." + id]: trash["spark." + id],
    },
  });
  await d.waitFor("已恢复备份");
  await d.press("灵感素材");
  await d.press("查看废稿");
  await d.press("恢复卡片");
  await d.wait(570);
  expect(JSON.parse(d.storage()["library.v1"]).inspirations[0]).toEqual(row);
  await d.press("返回在用");
  const after = await editBody(d, overlap, "移除井号留正文");
  expect(after.tag).toBe("旧图");
  const e = await boot(d.storage());
  await e.press("灵感素材");
  await e.press("#旧图 · 1");
  expect(e.shows("移除井号留正文")).toBe(true);
  expect(e.shows("修改独立标签")).toBe(true);
  expect([a, b, c, d, e].reduce((n, x) => n + x.requests().length, 0)).toBe(0);
}, 45000);
for (const kind of ["仅正文", "移除独立标签", "改成新签"]) {
  test(kind + "，正文去井号后不回填旧签", async () => {
    const a = await boot(seed(false, kind === "仅正文"));
    await a.press("灵感素材");
    if (kind !== "仅正文") {
      await editBody(a, text, overlap);
      await a.press("修改独立标签");
      if (kind === "改成新签") {
        await a.clear("id:legacyTag");
        await a.type("id:legacyTag", "新图");
        await a.press("保存标签");
      } else await a.press("移除独立标签");
      await a.wait(570);
    }
    const b = await boot(a.storage());
    await b.press("灵感素材");
    expect(b.shows("#旧图 · 1")).toBe(true);
    expect(b.shows("修改独立标签")).toBe(kind === "改成新签");
    const after = await editBody(
      b,
      kind === "仅正文" ? "#旧图 " + text : overlap,
      "改后正文",
    );
    expect(after.tag).toBe(kind === "改成新签" ? "新图" : undefined);
    const c = await boot(b.storage());
    await c.press("灵感素材");
    expect(c.shows("#旧图 · 1")).toBe(false);
    expect(c.shows("#新图 · 1")).toBe(kind === "改成新签");
  });
}

for (const failure of [false, true]) {
  test("清签按钮随持久化更新 " + (failure ? "失败重试" : "正常"), async () => {
    const disk = seed(false, true);
    const lib = JSON.parse(disk["library.v1"]);
    lib.inspirations[0].sparkTagIndependent = true;
    disk["library.v1"] = disk["library.v1.backup"] = JSON.stringify(lib);
    const a = await open(failure ? "./LabelFailure.tsx" : "../../App.tsx", {
      platform: "linux", network: {}, width: 1240, height: 790, storage: disk,
    });
    await a.waitFor("已保存");
    await a.press("灵感素材");
    await a.press("修改独立标签");
    await a.press("取消改签");
    expect(a.shows("修改独立标签")).toBe(true);
    await a.press("修改独立标签");
    await a.clear("id:legacyTag");
    await a.type("id:legacyTag", "未提交");
    await a.press("移除独立标签");
    if (failure) {
      await a.wait(90);
      expect(a.shows("正在保存标签变更")).toBe(true);
      expect(a.shows("修改独立标签")).toBe(true);
      await a.keyboard.press("tab");
      await a.waitFor("重试保存标签");
      console.log("focus after delayed failure", JSON.stringify(a.viewStyle("id:sparkImage-0")));
      expect(!!a.viewStyle("id:sparkImage-0")?.boxShadow).toBe(true);
      expect(a.shows("修改独立标签")).toBe(true);
      expect(a.storage()["library.v1"]).toBe(disk["library.v1"]);
      await a.press("重试保存标签");
    }
    await a.waitFor("已保存");
    await a.wait(60);
    expect(a.shows("修改独立标签")).toBe(false);
    expect(a.shows("移除独立标签")).toBe(false);
    expect(a.viewStyle("id:legacyTag")).toBe(null);
    expect(a.shows("#旧图 · 1")).toBe(true);
    const ring = a.viewStyle("id:focusBody0")?.boxShadow;
    console.log("card ring", JSON.stringify(ring));
    expect(!!ring).toBe(true);
    const saved = a.storage();
    expect(saved["library.v1"]).toBe(saved["library.v1.backup"]);
    expect(saved["spark." + id]).toBe(disk["spark." + id]);
    const row = JSON.parse(saved["library.v1"]).inspirations[0];
    const { sparkTagIndependent, ...prior } = lib.inspirations[0];
    expect(row).toEqual({...prior, sparkUpdated: row.sparkUpdated});
    await a.keyboard.press("tab");
    await a.keyboard.press("space");
    await a.wait(600);
    console.log("Tab Space image",a.shows("收起图片"));
    expect(a.shows("收起图片")).toBe(true);
    const b = await boot(saved);
    await b.press("灵感素材");
    expect(b.shows("修改独立标签")).toBe(false);
    expect(b.shows("#旧图 · 1")).toBe(true);
    expect(a.requests().length+b.requests().length).toBe(0);
  });
}
test("清签延迟成功不夺回焦点", async () => {
    const disk = seed(false, true);
    const lib = JSON.parse(disk["library.v1"]);
    lib.inspirations[0].sparkTagIndependent = true;
    disk["library.v1"] = disk["library.v1.backup"] = JSON.stringify(lib);
    const a = await open("./LabelDelay.tsx", {
      platform: "linux", network: {}, width: 756, colorScheme: "dark", height: 790, storage: disk,
    });
    await a.waitFor("已保存");
    await a.press("灵感素材");
    await a.press("修改独立标签");
    await a.press("取消改签");
    expect(a.shows("修改独立标签")).toBe(true);
    await a.press("修改独立标签");
    await a.clear("id:legacyTag");
    await a.type("id:legacyTag", "未提交");
    await a.press("移除独立标签");
    await a.wait(100);
    await a.keyboard.press("tab");
    await a.waitFor("已保存");
    await a.wait(100);
    console.log("delayed success",JSON.stringify(a.viewStyle("id:sparkImage-0")));
    expect(!!a.viewStyle("id:sparkImage-0")?.boxShadow).toBe(true);
    expect(a.shows("修改独立标签")).toBe(false);
});
