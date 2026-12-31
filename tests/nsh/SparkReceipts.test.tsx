import { expect, test } from "nsh/test";
import { book, decode, initial } from "../../src/core/library";
import { mediaURL, parseMedia } from "../../src/core/sparkMedia";
import { wave } from "../../src/core/wave";
import { digest } from "../../src/exchange/digest";
import type { Desktop } from "../../src/persistence/ports";
import { createClosing } from "../../src/state/closing";
import { createSession } from "../../src/state/session";
import { createSparks } from "../../src/state/sparks";

const main = "library.v1", copy = "library.v1.backup";

// Pause only the first selected write. Attachment verification and repository
// sequencing run normally, without a clock, microphone, player or file system.
function setup(pause?: string) {
  const data = initial();
  data.books.push({ ...book(2), localBookId: 2, name: data.books[0].name });
  data.lastBookId = 2;
  const raw = JSON.stringify(data);
  const files = new Map([[main, raw], [copy, raw]]);
  let entered!: () => void, finish!: (ok: boolean) => void;
  const waiting = new Promise<void>(resolve => { entered = resolve; });
  const result = new Promise<boolean>(resolve => { finish = resolve; });
  const writes: string[] = [];
  const ports: Partial<Desktop> = {
    dataDir: null,
    fingerprint: text => digest(new TextEncoder().encode(text)),
    fingerprintBytes: digest,
    storage: {
      getItem: async key => files.get(key) ?? null,
      removeItem: async key => { files.delete(key); },
      async setItem(key, value) {
        writes.push(key);
        if (pause === key) {
          pause = undefined;
          entered();
          if (!(await result)) throw Error("拒写 " + key);
        }
        files.set(key, value);
      },
    },
  };
  const disk = ports as Desktop;
  const session = createSession(disk);
  session.data.set(data);
  session.loading.set(false);
  session.ready.set(true);
  const app = createSparks(session, disk, async () => { throw Error(); }, () => "");
  const file = { type: "语音" as const, bytes: wave(.04, () => .25), recorded: true };
  const id = digest(file.bytes);
  app.draft.set("甲岸");
  app.media.draftTag.set("独立甲");
  app.media.restore(file);
  function retained() {
    expect(app.draft()).toBe("甲岸");
    expect(app.media.draftTag()).toBe("独立甲");
    expect(app.media.pending()).toBe(file);
    expect(app.message().includes("灵感已保存")).toBe(false);
  }
  function cleared() {
    expect(app.draft()).toBe("");
    expect(app.media.draftTag()).toBe("");
    expect(app.media.pending()).toBe(undefined);
    expect(app.media.working()).toBe(false);
    expect(app.message()).toBe("灵感已保存");
  }
  const counts = () => [main, copy].map(k => decode(files.get(k)).books[0].cards.length);
  async function committed() {
    const receipt = await session.repo.drain();
    expect([receipt.primary, receipt.copy, receipt.revision])
      .toEqual(["saved", "saved", session.repo.current()]);
    expect(files.get(main)).toBe(files.get(copy));
    const cold = (await createSession(disk).repo.load()).data;
    for (const lib of [session.data(), cold]) {
      expect(lib.books.map(b => b.cards.length)).toEqual([1, 0]);
      expect(lib.inspirations.length).toBe(0);
      const note = lib.books[0].cards[0];
      expect([note.content, note.tag, note.sparkMedia?.id]).toEqual(["甲岸", "独立甲", id]);
    }
    expect([...files.keys()].filter(k => k.startsWith("spark."))).toEqual(["spark." + id]);
    expect(digest(parseMedia(files.get("spark." + id)!).bytes)).toBe(id);
  }
  const change = (index: number) => session.data.set({ ...session.data(), index });
  return { app, session, disk, file, files, key: "spark." + id, waiting, finish, writes, retained, cleared, counts, committed, change };
}

test("双份确认后才清除原稿、标签与附件并提示成功", async () => {
  const f = setup();
  await f.app.save();
  f.cleared();
  await f.committed();
});

for (const key of [main, copy]) {
  test("写入挂起时重复保存只提交一次，等齐两份才清稿 " + key, async () => {
    const f = setup(key);
    const first = f.app.save();
    await f.waiting;
    f.retained();
    expect(f.app.media.working()).toBe(true);
    expect(f.counts()).toEqual(key === main ? [0, 0] : [1, 0]);
    const duplicate = f.app.save();
    f.finish(true);
    await Promise.all([first, duplicate]);
    expect(f.writes.filter(k => k === main || k === copy)).toEqual([main, copy]);
    expect(f.writes.filter(k => k.startsWith("spark.")).length).toBe(1);
    f.cleared();
    await f.committed();
  });

  test("写失败保留附件与文字，原稿再次提交只重试一张卡 " + key, async () => {
    const f = setup(key);
    const first = f.app.save();
    await f.waiting;
    f.retained();
    f.finish(false);
    await first;
    const failed = await f.session.repo.drain();
    expect([failed.primary, failed.copy]).toEqual(
      key === main ? ["failed", "unchecked"] : ["saved", "failed"],
    );
    expect(f.counts()).toEqual(key === main ? [0, 0] : [1, 0]);
    f.retained();
    expect(f.app.media.working()).toBe(false);
    expect(f.app.message().includes("附件未能保存")).toBe(false);
    expect(f.app.message().includes(key === main ? "保存失败" : "副本写入失败")).toBe(true);
    expect(f.app.message().includes("重试")).toBe(true);
    const note = f.session.b().cards[0];
    await f.app.save();
    expect(f.session.b().cards[0]).toBe(note);
    f.cleared();
    await f.committed();
  });
}

test("主库失败后全局重试保存原卡，不清掉后来输入的次稿", async () => {
  const f = setup(main);
  const first = f.app.save();
  await f.waiting;
  f.finish(false);
  await first;
  f.retained();
  f.app.draft.set("次稿");
  if (!f.session.repo.retrySingle()) f.session.edit(() => {});
  await f.committed();
  expect(f.app.draft()).toBe("次稿");
});

test("挂起期间改写再改回相同文字，旧回执不能清理新稿", async () => {
  const f = setup(copy);
  const save = f.app.save();
  await f.waiting;
  f.app.draft.set("次稿");
  f.app.draft.set("甲岸");
  f.finish(true);
  await save;
  f.retained();
  expect(f.app.media.working()).toBe(false);
  await f.committed();
});

for (const ok of [true, false]) {
  test("同名切书后，原书迟到的" + (ok ? "成功" : "失败") + "回执不改新书草稿", async () => {
    const f = setup(main);
    const first = f.app.save();
    await f.waiting;
    f.change(1);
    expect(f.app.draft()).toBe("");
    expect(f.app.media.pending()).toBe(undefined);
    const other = { type: "语音" as const, bytes: wave(.04, () => -.25) };
    f.app.draft.set("乙岸");
    f.app.media.draftTag.set("独立乙");
    f.app.media.restore(other);
    f.app.message.set("乙书提示");
    f.finish(ok);
    await first;
    await f.session.repo.drain();
    expect(f.app.message()).toBe("乙书提示");
    expect(f.app.media.pending()).toBe(other);
    expect(f.app.draft()).toBe("乙岸");
    expect(f.app.media.draftTag()).toBe("独立乙");
    expect(f.counts()).toEqual(ok ? [1, 1] : [0, 0]);
    if (!ok) {
      f.change(0);
      f.retained();
      await f.app.save();
      f.change(1);
      expect(f.app.draft()).toBe("乙岸");
      expect(f.app.media.pending()).toBe(other);
    }
    await f.committed();
  });
}

for (const condition of [
  "仅本次新建", "取消退出", "预存文件", "另书引用", "共享引用", "另一草稿",
  "主库已有", "仅副本有", "仅副本失败", "归档换库", "废稿仍有", "改写正文",
]) {
  test("明确放弃前核对附件归属 " + condition, async () => {
    const f = setup(condition === "仅副本失败" ? copy : main);
    const { files, key, file, app, session } = f;
    const url = mediaURL(file.type, file.bytes);
    if (condition === "预存文件") files.set(key, url);
    const first = app.save();
    await f.waiting;
    f.finish(false);
    await first;
    f.retained();
    expect(files.get(key)).toBe(url);
    const data = session.data();
    const card = data.books[0].cards[0];
    if (condition === "另书引用") data.books[1].cards.push({ ...card });
    if (condition === "共享引用") data.inspirations.push({ ...card });
    if (condition === "废稿仍有") data.books[1].cards.push({ ...card, removed: true });
    if (condition === "改写正文") app.draft.set("更新的草稿");
    if (condition === "另一草稿") {
      f.change(1);
      app.media.restore({ ...file });
      f.change(0);
    }
    if (condition === "主库已有") files.set(main, JSON.stringify(data));
    if (condition === "仅副本有") files.set(copy, JSON.stringify(data));
    if (condition === "归档换库") session.data.set(initial());
    await app.abandon(() => condition !== "取消退出");
    expect(files.get(key)).toBe(condition === "仅本次新建" ? undefined : url);
  });
}

test("挂起时在同名乙书也保存，旧回执不抢先处理后一笔", async () => {
  const f = setup(main);
  const a = f.app.save();
  await f.waiting;
  f.change(1);
  f.app.draft.set("乙岸");
  const b = f.app.save();
  f.finish(false);
  await Promise.all([a, b]);
  f.cleared();
  const cold = (await createSession(f.disk).repo.load()).data;
  expect(cold.books.map(book => book.cards.map(card => card.content))).toEqual([["甲岸"], ["乙岸"]]);
  expect(f.files.get(main)).toBe(f.files.get(copy));
  expect(cold.books[0].cards[0].sparkMedia?.id).toBe(digest(f.file.bytes));
  expect(cold.books[1].cards[0].sparkMedia).toBe(undefined);
});

test("附件拒写、回读不符与整库失败可分别重试，正文标签试听仍在", async () => {
  const f = setup(main);
  const storage = f.disk.storage;
  const get = storage.getItem, set = storage.setItem;
  storage.setItem = async () => { throw Error("拒写附件"); };
  await f.app.save();
  f.retained();
  expect(f.app.message().includes("附件未能保存")).toBe(true);
  expect(f.session.b().cards.length).toBe(0);
  storage.setItem = set;
  let reads = 0;
  storage.getItem = async key => key === f.key && ++reads === 2 ? "损坏" : get(key);
  await f.app.save();
  f.retained();
  expect(f.app.message().includes("附件回读校验失败")).toBe(true);
  expect(f.session.b().cards.length).toBe(0);
  storage.getItem = get;
  const first = f.app.save();
  await f.waiting;
  f.finish(false);
  await first;
  f.retained();
  expect(f.app.message().includes("书库保存失败")).toBe(true);
  await Promise.all([f.app.save(), f.app.save()]);
  f.cleared();
  await f.committed();
});

function watchExit(f: ReturnType<typeof setup>) {
  return createClosing(f.session, undefined, f.app.drain, undefined, undefined,
    undefined, f.app.media.recording.prepareExit, f.app.exitDraft);
}

for (const fail of [true, false]) {
  test("首次写入等待中续写，关窗核对最后的草稿，拒写后全局重试 " + fail, async () => {
    const f = setup(main), closing = watchExit(f);
    const first = f.app.save();
    await f.waiting;
    f.app.draft.set("甲岸次稿");
    const decision = closing.request();
    expect(closing.busy()).toBe(true);
    expect(await closing.request()).toBe(false);
    f.app.draft.set("甲岸次稿又改");
    f.finish(!fail);
    await first;
    expect(await decision).toBe(false);
    if (fail) {
      expect(closing.warning()).toBe("本次修改未保存，退出将丢失修改");
      expect(closing.draftWarning().includes("未保存的灵感")).toBe(true);
      closing.cancel();
      expect(f.counts()).toEqual([0, 0]);
      expect(f.app.media.pending()).toBe(f.file);
      f.session.edit(() => {});
      expect(await closing.request()).toBe(false);
    }
    expect(closing.warning().includes("未保存的灵感")).toBe(true);
    expect(f.app.draft()).toBe("甲岸次稿又改");
    expect(f.app.media.pending()).toBe(f.file);
    await f.committed();
    closing.cancel();
    await Promise.all([f.app.save(), f.app.save()]);
    expect(await closing.request()).toBe(true);
    expect(f.files.get(main)).toBe(f.files.get(copy));
    const cold = (await createSession(f.disk).repo.load()).data;
    expect(cold.books[0].cards.map(c => c.content)).toEqual(["甲岸", "甲岸次稿又改"]);
    expect(cold.books[0].cards.map(c => c.sparkMedia?.id))
      .toEqual([digest(f.file.bytes), digest(f.file.bytes)]);
    expect(cold.books[1].cards.length + cold.inspirations.length).toBe(0);
    expect(f.writes.filter(k => k === f.key).length).toBe(1);
  });
}

test("重试回执先于保存提示返回，没有新输入时可以直接退出", async () => {
  const f = setup(main), closing = watchExit(f);
  const first = f.app.save();
  await f.waiting;
  f.finish(false);
  await first;
  expect(await closing.request()).toBe(false);
  closing.cancel();
  f.session.edit(() => {});
  expect(await closing.request()).toBe(true);
  f.cleared();
  await f.committed();
});

test("同名书分别核对，明确放弃一稿不丢另一书的标签和同一音频", async () => {
  const f = setup(), closing = watchExit(f);
  f.change(1);
  f.app.draft.set("乙岸");
  f.app.media.restore({ ...f.file });
  expect(await closing.request()).toBe(false);
  expect(closing.warning().includes("#2")).toBe(true);
  expect(closing.discardLabel()).toBe("仅放弃此草稿");
  expect(closing.confirmLeave()).toBe(undefined);
  expect(f.app.draft()).toBe("");
  expect(closing.warning().includes("#1")).toBe(true);
  const previous = closing.confirmLeave()!;
  expect(previous()).toBe(true);
  expect(closing.confirmLeave()).toBe(undefined);
  closing.cancel();
  expect(await closing.request()).toBe(false);
  expect(previous()).toBe(false);
  closing.cancel();
  f.change(0);
  f.retained();
  expect(f.writes).toEqual([]);
  await f.app.save();
  await f.committed();
  f.change(1);
  expect(f.app.draft()).toBe("");
  expect(f.app.media.pending()).toBe(undefined);
  expect(await closing.request()).toBe(true);
});

test("退出确认只对应当时的文字、标签和附件，改回原文也要重新确认", async () => {
  const f = setup(), closing = watchExit(f);
  expect(await closing.request()).toBe(false);
  const prior = closing.confirmLeave()!;
  f.app.draft.set("更新");
  f.app.draft.set("甲岸");
  expect(prior()).toBe(false);
  expect(await closing.request()).toBe(false);
  f.app.media.draftTag.set("新的标签");
  expect(closing.canLeave()).toBe(false);
  expect(await closing.request()).toBe(false);
  f.app.media.restore({ ...f.file });
  expect(closing.canLeave()).toBe(false);
  expect(f.writes).toEqual([]);
});

test("仅附件、仅标签要提示，清空后退出不产生空卡或文件", async () => {
  const f = setup(), closing = watchExit(f);
  f.app.draft.set("");
  f.app.media.draftTag.set("");
  expect(await closing.request()).toBe(false);
  closing.cancel();
  f.app.media.removeAttachment();
  f.app.media.draftTag.set("标签");
  expect(await closing.request()).toBe(false);
  closing.cancel();
  f.app.media.draftTag.set("");
  expect(await closing.request()).toBe(true);
  expect(f.writes).toEqual([]);
});
