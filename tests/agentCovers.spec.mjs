import test from "node:test";
import assert from "node:assert/strict";
import { initial, book, decode } from "../src/core/library.ts";
import { recycle, bringBack } from "../src/core/catalog.ts";
import { coverBrief } from "../src/core/coverBrief.ts";
import {
  negativeCoverPrompt,
  agentCoverView,
  localCoverImage,
  validateAgentCovers,
} from "../src/core/agentCoverTask.ts";
import { createAgentCoverQueue } from "../src/state/agentCoverQueue.ts";
const png =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const art = coverBrief({
  summary: "海上月色",
  prompt: "一道灯光穿过海雾",
  style: "水墨",
});
const thread = "1";
const saved = { primary: "saved", copy: "saved" };
const tick = () => new Promise((r) => setImmediate(r));
const deferred = () => Promise.withResolvers();
function sample() {
  const lib = initial(),
    owner = lib.books[0];
  owner.name = "灯塔";
  owner.notes = "不外传设定";
  owner.chapters[0].body = "私密正文";
  lib.books.push({ ...book(2), localBookId: 2 });
  lib.lastBookId = 2;
  return lib;
}
function fixture({
  data = sample(),
  generate = () => png,
  crop = () => png,
  inspect = () => true,
  drain,
} = {}) {
  const owner = data.books[0],
    calls = [],
    writes = [],
    finished = [],
    advances = [],
    crops = [];
  let revision = 0,
    active = thread,
    failed = false;
  const session = {
    data: () => data,
    b: () => data.books[data.index],
    ready: () => true,
    failed: () => failed,
    edit(fn) {
      fn();
      writes.push(JSON.stringify(data));
      revision++;
    },
    repo: {
      current: () => revision,
      drain: async () => drain?.(revision) ?? { ...saved, revision },
    },
  };
  const queue = createAgentCoverQueue(
    session,
    (prompt, size, { negativePrompt, signal }) => {
      const call = { prompt, size, negativePrompt, signal };
      calls.push(call);
      return generate(call);
    },
    {
      inspect: async (url) => inspect(url),
      crop: async (url) => {
        crops.push(url);
        return crop(url);
      },
    },
    () => active,
  );
  queue.onFinished((book, t) => finished.push([book, t.status, t.id]));
  queue.onAdvance((from, to, b, thread) =>
    advances.push([from, to, b, thread]),
  );
  function add(brief = art) {
    const task = queue.prepare(owner, active, brief);
    session.edit(() => {
      (owner.agentCovers ??= []).unshift(task);
      owner.runs.unshift({
        task: "写作对话",
        model: "fixture",
        output: "生成封面",
        applied: false,
        inputTokens: 0,
        outputTokens: 0,
        time: Date.now(),
        agentTaskId: task.id,
        agentMode: "pi",
        turn: { thread: active, question: "封面" },
      });
    });
    return task;
  }
  const change = (id) => (active = id);
  const fault = (value) => (failed = value);
  return {
    queue,
    session,
    data,
    owner,
    add,
    change,
    fault,
    writes,
    calls,
    finished,
    advances,
    crops,
  };
}
test("先写入确认记录再异步出图，只携带画面简报，完成后作者手动裁切并采用", async () => {
  const wait = deferred();
  const f = fixture({ drain: (n) => (n === 1 ? wait.promise : undefined) });
  const { owner, queue } = f;
  const task = f.add(),
    run = queue.start(owner, task);
  await queue.start(owner, task);
  assert.equal(f.calls.length, 0);
  assert.equal(queue.pending(), true);
  assert.equal(queue.views(owner, thread)[0].actions.cancel, true);
  assert.equal(agentCoverView(task, task.created + 300000).percent, 90);
  wait.resolve(saved);
  await run;
  assert.equal(f.calls.length, 1);
  const [call] = f.calls;
  assert.equal(call.prompt, "一道灯光穿过海雾，水墨风格");
  assert.equal(call.negativePrompt, negativeCoverPrompt);
  assert.deepEqual(call.size, [768, 1024]);
  assert.doesNotMatch(JSON.stringify(call), /私密正文|不外传设定/);
  assert.equal(owner.coverOverride, null);
  assert.equal(f.finished.length, 1);
  assert.equal(f.advances.length, 1);
  assert.equal(queue.pending(), false);
  const view = queue.views(owner, thread)[0];
  assert.equal(view.result.label, "预览并采用");
  assert.equal(view.percent, 100);
  assert.doesNotMatch(JSON.stringify(view), /base64|一道灯光/);
  assert.match(queue.eventMessage(owner, thread, task.id), /采用为封面/);
  const restored = fixture({ data: decode(f.writes.at(-1)) });
  restored.queue.recover();
  assert.equal(restored.calls.length, 0);
  const choice = restored.queue.selection(restored.owner, thread, task.id);
  assert.equal(choice.image, png);
  await choice.apply();
  assert.equal(restored.crops.length, 1);
  assert.equal(restored.owner.coverOverride, png);
  assert.equal(
    restored.queue.views(restored.owner, thread)[0].statusLabel,
    "已采用",
  );
  assert.equal(restored.advances.length, 0);
  await assert.rejects(choice.apply(), /重新打开/);
  const copy = decode(restored.writes.at(-1)).books[0];
  assert.ok(copy.agentCovers[0].appliedAt);
  assert.equal(copy.coverOverride, png);
});
test("取消中断底层请求，模型迟到不覆盖，也不能暂停或重复启动", async () => {
  const response = deferred();
  const f = fixture({ generate: () => response.promise });
  const { queue, owner } = f,
    t = f.add();
  const step = queue.start(owner, t);
  await tick();
  assert.equal(f.calls.length, 1);
  await assert.rejects(queue.control(owner, thread, t.id, "pause"), /只能取消/);
  await assert.rejects(
    queue.control(owner, thread, t.id, "resume"),
    /只能取消/,
  );
  const view = await queue.control(owner, thread, t.id, "cancel");
  assert.equal(view.status, "cancelled");
  assert.equal(f.calls[0].signal.aborted, true);
  response.resolve(png);
  await step;
  await queue.start(owner, t);
  assert.equal(t.status, "cancelled");
  assert.equal(t.imageUrl, undefined);
  assert.deepEqual(f.finished, []);
  assert.equal(queue.eventMessage(owner, thread, t.id), null);
  assert.equal(owner.coverOverride, null);
  assert.equal(f.calls.length, 1);
  await assert.rejects(
    queue.control(owner, thread, t.id, "cancel"),
    /已经结束/,
  );
});
test("同书不同会话和其他作品不能读取或操作封面，回到原会话后候选仍可用", async () => {
  const hold = deferred(),
    f = fixture({ generate: () => hold.promise });
  const { queue, owner } = f,
    t = f.add(),
    step = queue.start(owner, t);
  await tick();
  f.change("2");
  const other = f.add();
  assert.deepEqual(
    queue.views(owner, "2").map((x) => x.id),
    [other.id],
  );
  assert.equal(queue.views(owner, "1").length, 0);
  await assert.rejects(queue.control(owner, "2", t.id, "cancel"), /本会话/);
  await assert.rejects(queue.control(owner, "1", t.id, "cancel"), /本会话/);
  hold.resolve(png);
  await step;
  assert.equal(queue.eventMessage(owner, "1", t.id), null);
  assert.throws(() => queue.selection(owner, "2", t.id), /本会话/);
  f.change(thread);
  const choice = queue.selection(owner, thread, t.id);
  f.data.index = 1;
  assert.throws(() => queue.selection(owner, thread, t.id), /本会话/);
  await assert.rejects(choice.apply(), /重新打开/);
  f.data.index = 0;
  f.data.books[1].agentCovers = [structuredClone(t)];
  assert.throws(() => queue.selection(owner, thread, t.id), /本会话/);
  delete f.data.books[1].agentCovers;
  owner.runs.find((r) => r.agentTaskId === t.id).turn.removed = true;
  assert.equal(queue.views(owner, thread).length, 0);
  assert.throws(() => queue.selection(owner, thread, t.id), /本会话/);
});
test("重复释放、中断恢复、伪造任务及发起前切换均不会重放已确认请求", async () => {
  const wait = deferred();
  const f = fixture({ drain: (n) => (n === 1 ? wait.promise : undefined) });
  const { queue, owner } = f,
    t = f.add(),
    start = queue.start(owner, t);
  const copy = fixture({ data: decode(f.writes[0]) });
  copy.queue.recover();
  copy.queue.recover();
  const old = copy.owner.agentCovers[0];
  assert.equal(old.status, "failed");
  assert.match(old.error, /上次生成/);
  await copy.queue.start(copy.owner, old);
  assert.equal(copy.writes.length, 1);
  assert.equal(copy.calls.length, 0);
  queue.dispose();
  queue.dispose();
  wait.resolve(saved);
  await start;
  assert.equal(t.status, "failed");
  assert.equal(f.calls.length, 0);
  const next = f.add();
  await queue.start(owner, structuredClone(next));
  assert.equal(f.calls.length, 0);
  await queue.start(owner, next);
  assert.equal(f.calls.length, 1);
  const last = f.add();
  last.brief.prompt = "未授权的其他内容";
  await queue.start(owner, last);
  assert.equal(f.calls.length, 1);
  assert.equal(last.status, "failed");
  const swapped = f.add();
  f.change("2");
  await queue.start(owner, swapped);
  assert.equal(swapped.status, "failed");
  assert.equal(f.calls.length, 1);
});
test("生成中移入回收站，迟到的图片不写书也不接说，恢复后不再显示正在生成", async () => {
  const response = deferred(),
    f = fixture({ generate: () => response.promise });
  const { queue, owner, data } = f,
    task = f.add(),
    step = queue.start(owner, task);
  await tick();
  assert.equal(f.calls.length, 1);
  assert.ok(recycle(data, owner));
  response.resolve(png);
  await step;
  assert.equal(f.finished.length, 0);
  assert.equal(task.status, "failed");
  assert.equal(task.imageUrl, undefined);
  bringBack(data, 0);
  assert.equal(queue.views(owner, thread)[0].active, false);
  assert.equal(owner.coverOverride, null);
  assert.equal(queue.pending(), false);
});
test("采用时二次核验封面、会话和当前预览，延迟合成不得替换作者新图", async () => {
  for (const action of ["change", "switch", "dismiss", "dispose", "remove"]) {
    const wait = deferred(),
      f = fixture({ crop: () => wait.promise });
    const { queue, owner } = f,
      t = f.add();
    owner.originalCover = "已有本地封面";
    await queue.start(owner, t);
    const preview = queue.selection(owner, thread, t.id);
    assert.ok(preview.existing);
    let shown = true;
    const use = preview.apply(() => shown);
    await tick();
    await assert.rejects(preview.apply(), /正在保存/);
    if (action === "change") owner.coverOverride = "作者改图";
    if (action === "switch") f.change("2");
    if (action === "dismiss") shown = false;
    if (action === "dispose") queue.dispose();
    if (action === "remove") owner.runs = [];
    wait.resolve(png);
    await assert.rejects(use, /重新打开/);
    assert.equal(owner.coverOverride, action === "change" ? "作者改图" : null);
    assert.equal(t.appliedAt, undefined);
  }
});
test("写入失败分阶段处理，确认未存不出图，候选未存不接说，采用未存回退原封面", async () => {
  for (const mode of [
    { primary: "failed", copy: "unchecked" },
    { primary: "saved", copy: "failed" },
  ]) {
    for (const when of [1, 2, 3]) {
      let bad = when;
      const f = fixture({ drain: (n) => (n === bad ? mode : undefined) });
      const { owner, queue } = f,
        t = f.add();
      owner.coverOverride = "原封面";
      await queue.start(owner, t);
      if (when === 1) {
        assert.equal(f.calls.length, 0);
        assert.equal(t.status, "failed");
        assert.equal(f.finished.length, 0);
        continue;
      }
      assert.equal(t.status, "completed");
      assert.equal(t.imageUrl, png);
      const choice = queue.selection(owner, thread, t.id);
      await assert.rejects(choice.apply(), /保存/);
      assert.equal(t.appliedAt, undefined);
      assert.equal(owner.coverOverride, "原封面");
      if (when === 2) assert.equal(f.finished.length, 0);
      if (when === 3)
        assert.equal(decode(f.writes.at(-1)).books[0].coverOverride, "原封面");
      bad = 0;
      await choice.apply();
      assert.equal(f.calls.length, 1);
      assert.equal(owner.coverOverride, png);
    }
  }
});
test("非图像、外链、超大图片、解码失败和损坏的持久化任务不进入可采用状态", async () => {
  const oversized = png.replace("AAAAEAAAAB", "AQAADAAAAB");
  for (const bad of [
    "",
    "data:image/png;base64,iVBORw0KGgo=",
    oversized,
    "file:///本地路径",
    "https://example.invalid/image.jpg",
    png + "\n",
  ]) {
    assert.equal(localCoverImage(bad), false);
    const f = fixture({ generate: () => bad });
    const t = f.add();
    await f.queue.start(f.owner, t);
    assert.equal(t.status, "failed");
    assert.throws(() => f.queue.selection(f.owner, thread, t.id), /还没生成/);
  }
  const f = fixture({
    inspect: () => {
      throw Error("隐私目录");
    },
  });
  const t = f.add();
  await f.queue.start(f.owner, t);
  assert.equal(t.status, "failed");
  assert.doesNotMatch(t.error, /隐私/);
  for (const broken of [
    { imageUrl: png },
    { appliedAt: Date.now() },
    { status: "completed" },
    { status: "paused" },
    { id: "batch-" + crypto.randomUUID() },
    { thread: "" },
    { brief: { ...t.brief, size: [128, 128] } },
  ]) {
    assert.throws(() => validateAgentCovers([{ ...t, ...broken }]));
  }
  assert.throws(() => validateAgentCovers([t, t]));
  assert.throws(() =>
    decode(
      JSON.stringify({
        ...f.data,
        books: [
          {
            ...f.owner,
            agentCovers: [
              {
                ...t,
                status: "completed",
                imageUrl: "https://example.invalid/pic.png",
              },
            ],
          },
        ],
      }),
    ),
  );
});

test("本库主副本与增量备份均保留未采用候选，恢复后不会再次发起出图", async () => {
  const { createHash } = await import("node:crypto");
  const { createRepository } = await import("../src/persistence/repository.ts");
  const { saveIncrement, loadIncrement } = await import(
    "../src/persistence/incremental.ts"
  );
  const files = new Map();
  const disk = {
    fingerprint: (raw) => createHash("sha256").update(raw).digest("hex"),
    storage: {
      getItem: async (k) => files.get(k) ?? null,
      setItem: async (k, v) => files.set(k, v),
      removeItem: async (k) => files.delete(k),
    },
    readText: async (k) => files.get(k),
    atomic: async (k, v) => files.set(k, v),
  };
  const f = fixture(),
    t = f.add();
  await f.queue.start(f.owner, t);
  const repo = createRepository(disk, () => {});
  const raw = f.writes.at(-1);
  repo.save(raw);
  assert.equal((await repo.drain()).copy, "saved");
  const main = await createRepository(disk, () => {}).load();
  await saveIncrement(disk, "fixture", 1, raw);
  const copy = decode(await loadIncrement(disk, "fixture", 1));
  for (const data of [
    main.data,
    decode(files.get("library.v1.backup")),
    copy,
  ]) {
    const restart = fixture({ data });
    restart.queue.recover();
    assert.equal(
      restart.queue.selection(restart.owner, thread, t.id).image,
      png,
    );
    assert.equal(restart.owner.coverOverride, null);
    assert.equal(restart.calls.length, 0);
  }
});
