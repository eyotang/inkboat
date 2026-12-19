import { open, test, expect } from "nsh/test";
const raw = (body: string) =>
  JSON.stringify({
    index: 0,
    books: [
      {
        name: "冲突合成",
        notes: "",
        index: 0,
        chapters: [{ title: "渡口", body, history: [] }],
      },
    ],
  });
for (const choice of ["主文件", "副本"])
  test(choice, async () => {
    const m = "qa/inkboat-library.json",
      b = "qa/inkboat-recovery.json",
      x = raw("主稿甲"),
      y = raw("副本乙"),
      opts = { width: 1150, height: 900, platform: "macos" as const };
    let a = await open("./Conflict.tsx", {
      ...opts,
      storage: {
        [m]: x,
        [b]: y,
        "library.v1": "@file",
        "library.v1.backup": "@file",
      },
    });
    await a.waitFor("存档并使用主文件");
    for (const key of ["mod+v", "mod+l", "mod+f", "mod+s", "a"])
      await a.keyboard.press(key);
    for (const id of [
      "继续写作",
      "新建章节",
      "id:draft",
      "id:chapterTitle",
      "id:find",
    ])
      expect(a.shows(id)).toBe(false);
    console.log("lock", choice, "no editor or shortcuts");
    expect(a.shows("已保存")).toBe(false);
    expect(a.storage()[m]).toBe(x);
    expect(a.storage()[b]).toBe(y);
    await a.press("存档并使用" + choice);
    await a.waitFor("已保存");
    const data = a.storage(),
      snap = Object.keys(data).filter(
        (k) => k.includes("restore-") || k.includes("conflict-choice"),
      );
    console.log(
      "archives",
      choice,
      snap.map((k) => [k, JSON.parse(data[k]).books[0].chapters[0].body]),
    );
    expect(
      snap.some((k) => data[k] === x) && snap.some((k) => data[k] === y),
    ).toBe(true);
    await a.press("继续写作");
    const selected = choice === "主文件" ? "主稿甲" : "副本乙";
    expect(a.value("id:draft")).toBe(selected);
    await a.type("id:draft", "续写松涛");
    await a.waitFor("已保存");
    const expected = selected + "续写松涛";
    expect(a.value("id:draft")).toBe(expected);
    await a.press("新建章节");
    await a.waitFor("已保存");
    await a.press("渡口");
    expect(a.value("id:draft")).toBe(expected);
    await a.waitFor("已保存");
    const stored = a.storage();
    expect(stored[m] === stored[b]).toBe(true);
    expect(JSON.parse(stored[m]).books[0].chapters[0].body).toBe(expected);
    for (const path of snap) expect(stored[path]).toBe(data[path]);
    a = await open("./Conflict.tsx", { ...opts, storage: stored });
    await a.waitFor("已保存");
    await a.press("继续写作");
    console.log("restart", choice, a.value("id:draft"));
    expect(a.value("id:draft")).toBe(
      (choice === "主文件" ? "主稿甲" : "副本乙") + "续写松涛",
    );
    await a.press("工具");
    await a.press("读取覆盖前快照");
    await a.press("追加包内作品");
    await a.waitFor("已保存");
    const books=JSON.parse(a.storage()[m]).books;
    expect(books.length).toBe(2);
    expect(books[0].chapters[0].body).toBe(expected);
    expect(books[1].chapters[0].body).toBe(choice==="主文件"?"副本乙":"主稿甲");
    console.log("recovered",books[0].chapters[0].body,books[1].chapters[0].body);
  });
