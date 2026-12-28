import test from "node:test";
import assert from "node:assert/strict";
import { createRepository } from "../src/persistence/repository.ts";
import { ChangedLibrary } from "../src/persistence/libraryLock.ts";
import { initial, decode } from "../src/core/library.ts";
import { readStudyDocument } from "../src/exchange/documents.ts";
import { existingStudy, stageStudySource } from "../src/core/studyImport.ts";
import { studyHash as hash } from "../src/exchange/breakdown.ts";
const main = "/shared/inkboat-library.json",
  copy = "/shared/inkboat-recovery.json";
async function setup() {
  const data = initial();
  data.books[0].name = "原稿";
  const raw = JSON.stringify(data);
  const files = new Map([
    [main, raw],
    [copy, raw],
    ["library.v1", "@file"],
    ["library.v1.backup", "@file"],
  ]);
  let held = 0,
    count = 0,
    writes = 0;
  const disk = {
    dataDir: "/shared",
    fingerprint: hash,
    libraryLock: {
      enter() {
        if (held) return 0;
        return (held = ++count);
      },
      leave(token) {
        assert.equal(token, held);
        held = 0;
      },
    },
    storage: {
      async getItem(k) {
        return files.get(k) ?? null;
      },
      async setItem(k, v) {
        files.set(k, v);
      },
      async removeItem(k) {
        files.delete(k);
      },
    },
    async readText(k) {
      return files.get(k);
    },
    async atomic(k, v) {
      assert.ok(held);
      if (k === main) writes++;
      await new Promise((r) => setTimeout(r, 1));
      files.set(k, v);
    },
  };
  async function open() {
    const repo = createRepository(disk, () => {});
    let { data } = await repo.load();
    const first = data.books[0];
    return {
      repo,
      get data() {
        return data;
      },
      first,
      add(text, name = "江.txt", valid = () => true) {
        const { value: candidate, fingerprint } = readStudyDocument(
          name,
          new TextEncoder().encode(text),
          hash,
        );
        Array.from(stageStudySource(candidate, fingerprint));
        return repo.importStudy(
          () => data,
          candidate,
          (books) =>
            existingStudy(books, candidate, () => 0, { fingerprint, hash }),
          (next) => (data = next),
          valid,
        );
      },
    };
  }
  return {
    files,
    disk,
    open,
    a: await open(),
    b: await open(),
    get writes() {
      return writes;
    },
    check() {
      assert.equal(held, 0);
      assert.equal(files.get(main), files.get(copy));
      return decode(files.get(main));
    },
  };
}
test("同名同源并发只写一次，后到窗口复用同一项目", async () => {
  const s = await setup();
  const [x, y] = await Promise.all([
    s.a.add("第一章 河\n舟"),
    s.b.add("第一章 河\n舟"),
  ]);
  assert.equal(x.reused, false);
  assert.equal(y.reused, true);
  assert.equal(s.writes, 1);
  assert.equal(s.check().books.length, 2);
  assert.deepEqual(x.book.studyProject, y.book.studyProject);
  assert.equal(s.b.data.books[0], s.b.first);
});
test("不同项目并发保留两份，旧窗口再次导入同步新增项目", async () => {
  const s = await setup();
  await Promise.all([s.a.add("第一章 河\n舟"), s.b.add("第二章 山\n云")]);
  assert.deepEqual(
    s.check().books.map((x) => x.localBookId),
    [1, 2, 3],
  );
  const reused = await s.a.add("第二章 山\n云");
  assert.equal(reused.reused, true);
  assert.equal(s.a.data.books.length, 3);
  assert.equal(s.writes, 2);
});
test("旧稿不能覆盖新稿，保存、恢复和拆书均重新核对", async () => {
  const s = await setup();
  s.a.first.name = "重写";
  s.a.repo.save(JSON.stringify(s.a.data));
  await s.a.repo.drain();
  await assert.rejects(s.b.add("江"), ChangedLibrary);
  await assert.rejects(
    s.b.repo.commit("旧", "旧", "", () => assert.fail()),
    ChangedLibrary,
  );
  s.b.repo.save(JSON.stringify(s.b.data));
  assert.match((await s.b.repo.drain()).status, /其他窗口/);
  assert.equal(s.check().books[0].name, "重写");
});
test("副本失败不从另一个窗口盲目合并，原窗口可重试修复", async () => {
  const s = await setup(),
    atomic = s.disk.atomic;
  let fail = true;
  const disk = {
    ...s.disk,
    async atomic(k, v) {
      if (k === copy && fail) throw Error();
      await atomic(k, v);
    },
  };
  await s.a.add("江");
  const r = createRepository(disk, () => {});
  const loaded = await r.load();
  loaded.data.books[0].name = "新稿";
  r.save(JSON.stringify(loaded.data));
  assert.equal((await r.drain()).copy, "failed");
  await assert.rejects(s.b.add("江"), ChangedLibrary);
  fail = false;
  r.save(JSON.stringify(loaded.data));
  assert.equal((await r.drain()).copy, "saved");
  assert.equal(s.check().books[0].name, "新稿");
});
test("锁内取消不发布，后续写入可用", async () => {
  const s = await setup();
  await assert.rejects(s.a.add("江", "test.txt", () => false));
  assert.equal(s.writes, 0);
  assert.equal(s.check().books.length, 1);
  await s.b.add("舟");
  assert.equal(s.check().books.length, 2);
});
test("先提交的窗口进入工作台时接纳另一窗口追加的拆书，并保留当前对象", async () => {
  const s = await setup();
  const first = await s.a.add("第一章\n潮水", "江.txt");
  await s.b.add("第二章\n归帆", "晚钟.txt");
  const current = s.a.data;
  current.index = 1;
  const notices = [];
  s.a.repo.save(JSON.stringify(current), {
    current: () => current,
    publish: (next) => {
      notices.push(next);
      Object.assign(current, next);
    },
  });
  assert.equal((await s.a.repo.drain()).primary, "saved");
  assert.equal(notices.length, 1);
  assert.equal(current.books[1], first.book);
  assert.equal(current.books[0], s.a.first);
  assert.equal(current.books[2].name, "晚钟");
  assert.equal(s.check().index, 1);
  assert.equal(s.check().books.length, 3);
});
test("切换工作台不能覆盖另一窗口刚编辑的章节", async () => {
  const s = await setup();
  await s.a.add("第一章\n潮水", "江.txt");
  const other = await s.open();
  other.data.books[1].chapters[0].body = "新章节";
  other.repo.save(JSON.stringify(other.data));
  await other.repo.drain();
  s.a.data.index = 1;
  s.a.repo.save(JSON.stringify(s.a.data), {
    current: () => s.a.data,
    publish: () => assert.fail(),
  });
  assert.equal((await s.a.repo.drain()).primary, "failed");
  assert.equal(s.check().books[1].chapters[0].body, "新章节");
});

test("只接收拆书断点和追加卡，保留当前选书、章节引用和编辑写入保护", async () => {
  const s = await setup();
  const { book } = await s.a.add("第一章 春\n春水\n第二章 秋\n秋月");
  const observer = await s.open(),
    library = observer.data;
  let current = library;
  const refresh = () =>
    observer.repo.refreshStudy(
      () => current,
      (next) => (current = next),
      () => true,
    );
  const original = current.books[1],
    chapter = original.chapters[0];
  const key = hash(JSON.stringify({ 章题: chapter.title, 正文: chapter.body }));
  s.a.data.index = 1;
  book.chapters[0].studyWork = { key, state: "pending" };
  s.a.repo.save(JSON.stringify(s.a.data));
  await s.a.repo.drain();
  const writes = s.writes;
  assert.equal(await refresh(), true);
  assert.equal(s.writes, writes);
  assert.equal(current.index, 0);
  assert.equal(current.books[1], original);
  assert.equal(current.books[1].chapters[0], chapter);
  assert.equal(chapter.studyWork.state, "pending");
  assert.equal(await refresh(), false);
  delete book.chapters[0].studyWork;
  book.chapters[0].studyId = 1;
  book.runs.unshift({
    task: "拆解",
    model: "样例",
    time: 42,
    inputTokens: 1,
    outputTokens: 1,
    applied: false,
    study: key,
    studyId: 1,
    output: JSON.stringify({ summary: "春水涨潮" }),
  });
  book.studyProject.names = ["渔夫"];
  book.studyProject.updated = new Date(42).toISOString();
  s.a.repo.save(JSON.stringify(s.a.data));
  await s.a.repo.drain();
  assert.equal(await refresh(), true);
  assert.equal(chapter.studyWork, undefined);
  assert.equal(chapter.studyId, 1);
  assert.equal(original.runs[0].output, book.runs[0].output);
  assert.deepEqual(original.studyProject.names, ["渔夫"]);
  await observer.repo.checkStudy();
  book.chapters[1].studyWork = { key, state: "pending" };
  s.a.data.books[0].chapters[0].body = "原稿修订";
  s.a.repo.save(JSON.stringify(s.a.data));
  await s.a.repo.drain();
  await assert.rejects(refresh, ChangedLibrary);
  assert.equal(original.chapters[1].studyWork, undefined);
  await assert.rejects(observer.repo.checkStudy(), ChangedLibrary);
  assert.equal(current.books[0].chapters[0].body, "");
  assert.equal(s.check().books[0].chapters[0].body, "原稿修订");
});
test("拆书刷新拒绝主副不一致、旧结果改写和读盘中途的编辑", async () => {
  const s = await setup();
  const { book } = await s.a.add("第一章 舟\n云水");
  const key = hash(
    JSON.stringify({
      章题: book.chapters[0].title,
      正文: book.chapters[0].body,
    }),
  );
  book.runs.unshift({
    task: "拆解",
    model: "样例",
    time: 42,
    inputTokens: 1,
    outputTokens: 1,
    applied: false,
    study: key,
    output: "已有拆解",
  });
  s.a.repo.save(JSON.stringify(s.a.data));
  await s.a.repo.drain();
  const observer = await s.open();
  let updates = 0;
  const refresh = (valid = () => true) =>
    observer.repo.refreshStudy(
      () => observer.data,
      () => updates++,
      valid,
    );
  book.runs[0].output = "改写旧结果";
  s.files.set(main, JSON.stringify(s.a.data));
  await assert.rejects(refresh, ChangedLibrary);
  s.files.set(copy, s.files.get(main));
  await assert.rejects(refresh, ChangedLibrary);
  let checks = 0;
  assert.equal(await refresh(() => ++checks === 1), false);
  assert.equal(updates, 0);
  assert.equal(observer.data.books[1].runs[0].output, "已有拆解");
});

test("另一窗口在取消和失败后同步断点，后一本书冲突时整批不应用", async () => {
  const s = await setup();
  const { book } = await s.a.add("第一章 舟\n落霞");
  const { book: last } = await s.a.add("第一章 水\n孤鹜");
  const observer = await s.open();
  let current = observer.data;
  const chapter = book.chapters[0];
  const original = current.books[1].chapters[0];
  const key = hash(JSON.stringify({ 章题: chapter.title, 正文: chapter.body }));
  async function sync() {
    s.a.repo.save(JSON.stringify(s.a.data));
    await s.a.repo.drain();
    return observer.repo.refreshStudy(
      () => current,
      (next) => (current = next),
      () => true,
    );
  }
  for (const state of ["pending", undefined, "pending", "unavailable"]) {
    if (state) chapter.studyWork = { key, state };
    else delete chapter.studyWork;
    assert.equal(await sync(), true);
    assert.equal(current.books[1].chapters[0], original);
    assert.deepEqual(original.studyWork, chapter.studyWork);
  }
  delete chapter.studyWork;
  last.chapters[0].body = "另一份改稿";
  await assert.rejects(sync, ChangedLibrary);
  assert.equal(original.studyWork.state, "unavailable");
  assert.equal(current.books[2].chapters[0].body, "孤鹜");
});

test("跨名跨格式不得自动合并进度", async () => {
  const s = await setup();
  const [x,y] = await Promise.all([
    s.a.add("第一章 河\n舟"),
    s.b.add("# 第一章 河\n**舟**", "海.md"),
  ]);
  assert.equal(y.reused, false);
  assert.notEqual(x.book.studyProject.id, y.book.studyProject.id);
  assert.equal(s.check().books.length, 3);
});
