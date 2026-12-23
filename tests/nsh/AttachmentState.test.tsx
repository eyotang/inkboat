import { test, expect } from "nsh/test";
import { signal } from "nsh";
import { createSession } from "../../src/state/session";
import { createAttachments } from "../../src/state/attachments";
import type { Desktop } from "../../src/persistence/ports";
import { initial, book } from "../../src/core/library";

async function setup(existing?: Map<string, string>) {
  const db = existing ?? new Map<string, string>();
  if (!existing) {
    const data = initial();
    data.books.push({ ...book(2), localBookId: 2 });
    data.lastBookId = 2;
    db.set("library.v1", JSON.stringify(data));
    db.set("library.v1.backup", JSON.stringify(data));
  }
  const disk = {
    dataDir: null,
    storage: {
      async getItem(key: string) {
        return db.get(key) ?? null;
      },
      async setItem(key: string, text: string) {
        db.set(key, text);
      },
      async removeItem(key: string) {
        db.delete(key);
      },
    },
    fingerprint: (v: string) => v,
    async pick() {
      return {
        name: "本地参考书.txt",
        file: {
          async arrayBuffer() {
            return new TextEncoder().encode(
              "第一章 海港\n密文标记\n1. 第一页\n浪花\n2. 第二页\n沙滩",
            ).buffer;
          },
        },
      };
    },
  } as Desktop;
  const session = createSession(disk);
  await session.load();
  const current = signal("1");
  const a = createAttachments(
    session,
    disk,
    current,
    () => false,
    () => {},
    current,
  );
  await Promise.resolve();
  for (let i = 0; i < 6; i++) await Promise.resolve();
  return { session, current, a, db };
}
async function refused(cb: () => unknown) {
  try {
    await cb();
    return false;
  } catch {
    return true;
  }
}
test("附件只在核对后登记，未发消息重开可读，切书、同号会话和过期复核不能复用", async () => {
  const { a, session, current, db } = await setup();
  const owner = session.b();
  await a.pick();
  expect(a.pending()?.view.chapterCount).toBe(1);
  expect(owner.attachmentScopes).toBe(undefined);
  a.style("numbered");
  expect(a.pending()?.view.chapterCount).toBe(2);
  a.discard();
  expect(a.pending()).toBe(null);
  await a.pick();
  expect(await a.register()).toBe(true);
  const id = a.chosen()!;
  expect(a.view(id).filename).toBe("本地参考书.txt");
  expect(a.hint().includes("密文标记")).toBe(false);
  expect(db.get("library.v1")!.includes("密文标记")).toBe(false);
  expect(
    a
      .read({ attachmentId: id, chapterNo: 1, includeSource: true })
      .includes("密文标记"),
  ).toBe(true);
  const change = () =>
    a.prepare({ attachmentId: id, headingStyle: "numbered" });
  const old = change();
  current.set("2");
  expect(a.hint()).toBe("");
  expect(a.list().length).toBe(0);
  expect(await refused(() => a.book(id))).toBe(true);
  expect(await refused(() => a.apply(old, () => true))).toBe(true);
  expect(a.revision(owner, "1", id)).toBe(1);
  expect(a.resolve(owner, "1", id).chapters.length).toBe(1);
  current.set("1");
  session.edit(() => {
    session.data().index = 1;
  });
  expect(a.list().length).toBe(0);
  expect(await refused(() => a.resolve(session.b(), "1", id))).toBe(true);
  session.edit(() => {
    session.data().index = 0;
  });
  const first = change(),
    other = change();
  expect(first.after.chapterCount).toBe(2);
  expect(await refused(() => a.apply(other, () => false))).toBe(true);
  const duplicate = change();
  const updated = JSON.parse(await a.apply(first, () => true));
  expect(updated.totalChapters).toBe(2);
  expect(updated.attachment.revision).toBe(2);
  expect(await refused(() => a.apply(duplicate, () => true))).toBe(true);
  await session.repo.drain();
  const restarted = await setup(db);
  expect(restarted.a.hint()).toBe("");
  expect(restarted.a.view(id).revision).toBe(2);
  expect(restarted.a.book(id).chapters[1].body).toBe("沙滩");
  expect(await restarted.a.remove(id)).toBe(true);
  await restarted.session.repo.drain();
  expect(restarted.a.list().length).toBe(0);
  expect([...db.values()].some((raw) => raw.includes("密文标记"))).toBe(false);
});
test("已回收对话不可读，删除清理原文，同号会话不获得附件", async () => {
  const { session, a, db } = await setup();
  await a.pick();
  expect(await a.register()).toBe(true);
  const id = a.chosen()!;
  const owner = session.b();
  session.edit(() =>
    owner.runs.push({
      task: "写作对话",
      model: "模拟",
      time: 7,
      output: "已答复",
      turn: { thread: "1", question: "拆书", removed: true },
      inputTokens: 0,
      outputTokens: 0,
      applied: false,
    }),
  );
  expect(a.hint()).toBe("");
  expect(await refused(() => a.read({ attachmentId: id }))).toBe(true);
  await a.purge(owner, "1");
  session.edit(() => {
    owner.runs = [];
    delete owner.attachmentScopes;
  });
  await session.repo.drain();
  expect([...db.values()].some((raw) => raw.includes("密文标记"))).toBe(false);
  expect(await refused(() => a.book(id))).toBe(true);
});

import { createPiTrash } from "../../src/state/piTrash";
import type { PiHistory } from "../../src/state/piHistory";
for (const mode of ["中途冲突", "主库写入失败", "回滚时外部更新"] as const) {
  test(
    "清空附件时发生" + mode + "，恢复已删除内容且不覆盖外部改动",
    async () => {
      const { session, current, a, db } = await setup();
      for (const id of ["1", "2"]) {
        current.set(id);
        await a.pick();
        expect(await a.register()).toBe(true);
      }
      const owner = session.b();
      const [first, second] = owner.attachmentScopes!.map(
        (s) => "pi.attachments.v1." + s.key,
      );
      const one = db.get(first),
        two = db.get(second);
      session.edit(() =>
        owner.runs.push(
          ...["1", "2"].map((thread) => ({
            task: "写作对话" as const,
            model: "fixture",
            time: Number(thread),
            output: "回复",
            turn: { thread, question: "拆书" + thread, removed: true },
            inputTokens: 0,
            outputTokens: 0,
            applied: false,
          })),
        ),
      );
      await session.repo.drain();
      let calls = 0;
      const shadow = {
        ...session,
        repo: {
          ...session.repo,
          async drain() {
            const state = await session.repo.drain();
            if (++calls === 2 && mode !== "中途冲突") {
              if (mode === "回滚时外部更新") db.set(first, "外部改动");
              return { ...state, primary: "failed" as const };
            }
            return state;
          },
        },
      };
      if (mode === "中途冲突") db.set(second, "外部改动");
      const trash = createPiTrash(shadow, {} as PiHistory, signal(false), a);
      trash.prepare();
      await trash.confirm();
      await session.repo.drain();
      expect(owner.runs.length).toBe(2);
      expect(owner.attachmentScopes?.length).toBe(2);
      expect(db.get(first)).toBe(mode === "回滚时外部更新" ? "外部改动" : one);
      expect(db.get(second)).toBe(mode === "中途冲突" ? "外部改动" : two);
      expect(
        trash
          .message()
          ?.includes(
            mode === "回滚时外部更新" ? "部分附件未能恢复" : "未完成删除",
          ),
      ).toBe(true);
    },
  );
}
