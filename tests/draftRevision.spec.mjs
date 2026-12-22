import { test } from "node:test";
import assert from "node:assert/strict";
import { initial, decode, chapter } from "../src/core/library.ts";
import { executeBookTool, parseCall } from "../src/core/bookTools.ts";
import { draftRef, reviseDraft, pendingDraft } from "../src/core/drafts.ts";
import { chapterEnd, chapterSource } from "../src/core/newChapter.ts";
import { piFile } from "../src/core/piHistory.ts";
import { digest } from "../src/exchange/archive.ts";
import {
  brief,
  candidate,
  createRevisions,
  newChapterCandidate,
  replacement,
  replaceRun,
} from "../src/state/revisions.ts";

const thread = "当前对话";
const request = {
  question: "改成夜景",
  model: "fixture",
  inputTokens: 6,
  outputTokens: 8,
  decisions: [],
};
const call = (name, args = {}) => parseCall("call", name, args);
function step(owner, name, args = {}) {
  const item = call(name, args);
  return { call: item, result: executeBookTool(owner, [], item, 8, thread) };
}
function fixture() {
  const data = initial(),
    owner = data.books[0];
  owner.volumeNames = ["甲卷", "空卷", "尾卷"];
  owner.chapters = ["落日", "登船", "先写好的尾声"].map((body, i) => ({
    ...chapter(i + 1),
    volume: i === 2 ? "尾卷" : "甲卷",
    body,
  }));
  return { data, owner };
}
function proposal(owner, volumeId) {
  const turn = { thread, question: "初次提问" };
  const run = {
    task: "写作对话",
    model: "fixture",
    inputTokens: 1,
    outputTokens: 2,
    applied: false,
    time: 600,
    turn,
    output: "旧候选正文。",
  };
  if (volumeId) {
    const steps = [step(owner, "prepare_writing", { volumeId })];
    const item = call("write_prose", { volumeId, title: "靠岸" });
    steps.push({
      call: item,
      result: brief(
        owner,
        8,
        steps,
        item,
        turn.question,
        thread,
        [],
        owner.runs,
      ),
    });
    turn.newChapter = newChapterCandidate(
      owner,
      [],
      steps,
      item,
      turn.question,
      run.output,
    ).newChapter;
  } else {
    const steps = [
      step(owner, "read_chapter", { chapterId: "2", purpose: "revision" }),
    ];
    const item = call("write_prose", {
      chapterId: "2",
      baseVersion: 8,
      title: "登船改稿",
    });
    const c = candidate(owner, 8, steps, item, turn.question, run.output);
    c.chapter.agentKey = c.revision.key;
    run.revision = c.revision;
  }
  owner.runs.push(run);
  return run;
}
function actions(
  owner,
  path = () => owner.runs,
  access = {
    actionLocked: () => false,
    structureLocked: () => false,
  },
) {
  return createRevisions(
    {
      b: () => owner,
      access,
      ready: () => true,
      failed: () => false,
      edit: (change) => change(),
    },
    () => thread,
    () => [],
    () => false,
    path,
  );
}

for (const volumeId of [undefined, "2"]) {
  test(
    (volumeId ? "新章" : "原章") +
      "候选在采纳时重查生成状态，解锁后仍可采用原候选",
    () => {
      const { owner } = fixture();
      const run = proposal(owner, volumeId);
      let locked = false;
      const controls = actions(owner, undefined, {
        actionLocked: (chapter) => locked && chapter === owner.chapters[1],
        structureLocked: () => locked,
      });
      const commit = volumeId ? controls.decideChapter : controls.decide;
      const eligible = () =>
        volumeId ? !!controls.destination(run) : controls.matches(run);
      assert.ok(eligible());
      const before = structuredClone(owner);
      locked = true;
      assert.equal(eligible(), false);
      commit(run, true);
      assert.deepEqual(owner, before);
      locked = false;
      commit(run, true);
      assert.equal(run.applied, true);
      assert.ok(owner.chapters.some((c) => c.body === run.output));
    },
  );
}

test("分卷目录列出空卷。新章可写在非末卷或空卷，前文按目录选取、标注跨卷，不带后续章节", () => {
  for (const volumeId of ["1", "2"]) {
    const { data, owner } = fixture();
    const { 分卷, 目录 } = JSON.parse(step(owner, "list_chapters").result);
    assert.deepEqual(
      分卷.map((v) => [v.volumeId, v.标题]),
      [
        ["1", "甲卷"],
        ["2", "空卷"],
        ["3", "尾卷"],
      ],
    );
    assert.deepEqual(
      目录.map((c) => c.volumeId),
      ["1", "1", "3"],
    );
    const prep = JSON.parse(
      step(owner, "prepare_writing", { volumeId }).result,
    );
    assert.equal(!!prep.跨卷提示, volumeId === "2");
    assert.deepEqual(
      prep.前文.map((c) => [c.卷名, c.正文]),
      [
        ["甲卷", "落日"],
        ["甲卷", "登船"],
      ],
    );
    assert.ok(!JSON.stringify(prep).includes("尾声"));
    const before = structuredClone(owner.chapters);
    proposal(owner, volumeId);
    const saved = decode(JSON.stringify(data)).books[0];
    const r = saved.runs[0];
    actions(saved).decideChapter(r, true);
    actions(saved).decideChapter(r, true);
    assert.equal(saved.index, 2);
    assert.equal(saved.chapters[2].volume, prep.volume);
    assert.equal(saved.chapters[2].body, r.output);
    assert.deepEqual(
      saved.chapters.filter((_, i) => i !== 2),
      before,
    );
  }
});
test("所选卷末有预建章时保留作者章名；拒绝乱序、跨卷前文冲突和重排后的目标", () => {
  const { owner } = fixture();
  Object.assign(owner.chapters[1], { body: "", title: "作者预留" });
  const row = proposal(owner, "1");
  actions(owner).decideChapter(row, true);
  assert.equal(owner.chapters[1].title, "作者预留");
  assert.equal(owner.chapters[1].body, row.output);
  assert.equal(owner.chapters.length, 3);
  owner.chapters.reverse();
  assert.equal(chapterEnd(owner, undefined, "1").ready, false);

  for (const mutate of [
    (b) => (b.chapters[0].body = "换掉跨卷前文"),
    (b) => b.volumeNames.reverse(),
    (b) => (b.chapters[1].rich = { type: "doc", content: [] }),
    (b) => (b.volumeNames[1] = "换卷名"),
  ]) {
    const { owner: b } = fixture();
    const r = proposal(b, "2");
    mutate(b);
    const before = structuredClone(b);
    assert.ok(actions(b).editBody(r, 0, "不能编辑"));
    actions(b).decideChapter(r, true);
    assert.deepEqual(b, before);
  }
});
test("旧库仅带末卷前文指纹的候选可重开，带目录标志的新候选不能回退旧指纹", () => {
  const { data, owner } = fixture();
  const run = proposal(owner, "3");
  const end = chapterEnd(owner, run);
  const refs = step(owner, "read_references").result;
  const legacy = {
    ...end,
    previous: end.previous.filter((c) => c.volume === end.volume),
  };
  run.turn.newChapter.base = digest(
    new TextEncoder().encode(chapterSource(owner, legacy, refs)),
  );
  assert.equal(actions(owner).destination(run), undefined);
  delete run.turn.newChapter.continuity;
  const b = decode(JSON.stringify(data)).books[0];
  actions(b).decideChapter(b.runs[0], true);
  assert.equal(b.chapters.length, 4);
  assert.equal(b.chapters.at(-1).body, run.output);
});

for (const volumeId of [undefined, "2"]) {
  const name = volumeId ? "新章" : "原章改稿";
  test(
    name + "候选沿用标题和编号，生成只用当前候选，重开后核对并采用最新一版",
    () => {
      const { data, owner } = fixture();
      const r = proposal(owner, volumeId);
      const rows = [step(owner, "read_book", { view: "drafts" })];
      assert.ok(!rows[0].result.includes(r.output));
      const first = JSON.parse(rows[0].result).drafts[0];
      const target = draftRef(owner, r);
      assert.equal(first.draftId, target.draftId);
      assert.equal(first.revision, 0);
      const change = call("write_prose", {
        ...target,
        mode: "revise",
        title: "忽略此新标题",
      });
      const result = brief(
        owner,
        8,
        rows,
        change,
        request.question,
        thread,
        [],
        owner.runs,
      );
      assert.equal(JSON.parse(result).原文, r.output);
      assert.ok(!result.includes("先写好的尾声"));
      rows.push({ call: change, result });
      const revised = replacement(
        owner,
        [],
        thread,
        rows,
        change,
        request,
        "改成夜景了。",
        owner.runs,
      );
      replaceRun(owner, revised.prior, revised.next);
      assert.equal(owner.runs.length, 1);
      assert.deepEqual(draftRef(owner, revised.next), {
        ...target,
        revision: 1,
      });
      assert.equal(revised.next.turn.draftEdit.previous, r.output);
      assert.equal(revised.next.inputTokens, 7);
      assert.equal(
        (revised.next.revision ?? revised.next.turn.newChapter).title,
        first.title,
      );
      assert.throws(() =>
        replacement(
          owner,
          [],
          thread,
          rows,
          change,
          request,
          "第二次替换。",
          owner.runs,
        ),
      );
      assert.ok(actions(owner).editBody(r, 0, "过期编辑。"));
      assert.ok(actions(owner).editBody(revised.next, 0, "版本不符。"));
      assert.equal(
        actions(owner).editBody(revised.next, 1, "手动调整的夜景。"),
        "",
      );
      const b = decode(JSON.stringify(data)).books[0];
      const latest = b.runs[0];
      assert.equal(latest.turn.draftEdit.revision, 2);
      assert.equal(latest.turn.draftEdit.manual, true);
      assert.equal(latest.turn.draftEdit.previous, "改成夜景了。");
      assert.equal(latest.turn.draftEdit.initialQuestion, "初次提问");
      const decide = volumeId ? "decideChapter" : "decide";
      actions(b)[decide](latest, true);
      actions(b)[decide](latest, true);
      assert.equal(b.chapters[volumeId ? 2 : 1].body, "手动调整的夜景。");
      assert.equal(b.chapters.length, volumeId ? 4 : 3);
      if (!volumeId) assert.equal(b.chapters[1].history[0], "登船");
      assert.equal(pendingDraft(b, thread, target.draftId), undefined);
      assert.throws(() => reviseDraft(b, thread, latest, "不能继续修改"));
    },
  );
  test(
    name + "拒绝其他作品、分支、会话、重复编号、已搁置及原文变化后的修改",
    () => {
      for (const mutate of [
        (b) => b.localBookId++,
        (b, r) => (r.turn.thread = "其他对话"),
        (b, r) => b.runs.push(structuredClone(r)),
        (b, r) => (r.turn.removed = true),
        (b, r) => (r.applied = true),
        (b, r) => ((r.revision ?? r.turn.newChapter).declined = true),
        (b) => (b.chapters[1].body = "原文已变"),
      ]) {
        const { owner } = fixture();
        const r = proposal(owner, volumeId);
        const ref = draftRef(owner, r);
        const cmd = call("save_draft", { ...ref, content: "作者定稿" });
        const q = { ...request, question: ref.draftId + " 请换成作者定稿" };
        assert.throws(() =>
          replacement(owner, [], thread, [], cmd, q, undefined, []),
        );
        assert.ok(
          actions(owner, () => []).editBody(r, 0, "不能在别的分支修改"),
        );
        mutate(owner, r);
        const before = structuredClone(owner);
        assert.throws(() =>
          replacement(owner, [], thread, [], cmd, q, undefined, owner.runs),
        );
        assert.deepEqual(owner, before);
      }
    },
  );
}

test("原样定稿必须逐字来自本轮，Pi 既有分支和首问保持不变，候选正文未写进 JSONL", () => {
  const { owner, data } = fixture();
  const r = proposal(owner, "1");
  const session = "12345678-1234-1234-1234-123456789012";
  r.pi = { session, id: "1".repeat(24), parent: null };
  const reply = {
    ...r,
    turn: { thread, question: "下一问" },
    time: 650,
    output: "继续",
    pi: { session, id: "2".repeat(24), parent: r.pi.id },
  };
  owner.runs.unshift(reply);
  const raw = piFile(owner.runs, 1).raw;
  const ref = draftRef(owner, r);
  const cmd = call("save_new_chapter_draft", {
    ...ref,
    content: "仅作者提供的最终版本。",
  });
  const q = { ...request, question: "请改 " + ref.draftId };
  assert.throws(() =>
    replacement(owner, [], thread, [], cmd, q, undefined, owner.runs),
  );
  q.question += cmd.args.content;
  const { prior, next } = replacement(
    owner,
    [],
    thread,
    [],
    cmd,
    q,
    undefined,
    owner.runs,
  );
  replaceRun(owner, prior, next);
  assert.equal(next.turn.newChapter.verbatim, true);
  const after = decode(JSON.stringify(data)).books[0];
  assert.equal(after.runs[0].pi.parent, after.runs[1].pi.id);
  assert.equal(piFile(after.runs, 1).raw, raw);
  assert.equal(raw.includes(cmd.args.content), false);
});

test("候选目标互斥，拒绝未核对的编号、伪造目标及无效修订记录", () => {
  const { owner, data } = fixture();
  const r = proposal(owner, "2");
  const ref = draftRef(owner, r);
  for (const fields of [
    { chapterId: "1" },
    { volumeId: "1" },
    { baseVersion: 8 },
    { plan: "其他计划" },
    { revision: -1 },
    { revision: 1.2 },
    { draftId: "" },
    { mode: "new_chapter" },
  ])
    assert.throws(() => call("write_prose", { ...ref, ...fields }));
  assert.throws(() =>
    call("save_draft", { ...ref, kind: "skill", content: "正文" }),
  );
  assert.throws(() => call("save_new_chapter_draft", { ...ref, content: " " }));
  assert.throws(() =>
    brief(
      owner,
      8,
      [],
      call("write_prose", ref),
      request.question,
      thread,
      [],
      owner.runs,
    ),
  );
  owner.runs[0] = reviseDraft(owner, thread, r, "编辑过的候选");
  for (const fields of [
    { revision: 0 },
    { previous: " " },
    { manual: 1 },
    { initialQuestion: 7 },
  ]) {
    const bad = structuredClone(data);
    Object.assign(bad.books[0].runs[0].turn.draftEdit, fields);
    assert.throws(() => decode(JSON.stringify(bad)));
  }
});

test("富文本整章采纳先保存完整排版，再重建普通段落，历史可恢复", async () => {
  const { data, owner } = fixture(),
    c = owner.chapters[1];
  const doc = {
    type: "doc",
    content: [
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: c.body, marks: [{ type: "bold" }] }],
      },
    ],
  };
  c.rich = doc;
  c.formatted = { doc, body: c.body };
  const before = structuredClone(c.formatted);
  const r = proposal(owner);
  const output = "  夜深了。\n\n灯灭了。";
  assert.equal(actions(owner).editBody(r, 0, output), "");
  const b = decode(JSON.stringify(data)).books[0],
    next = b.runs[0],
    chapter = b.chapters[1];
  actions(b).decide(next, true);
  assert.equal(next.applied, true);
  assert.equal(chapter.body, output);
  assert.deepEqual(chapter.formats[0], before);
  assert.equal(chapter.versionMeta[0].remark, "Agent采用前快照");
  assert.deepEqual(
    chapter.rich.content.map((n) => n.type),
    ["paragraph", "paragraph", "paragraph"],
  );
  assert.equal(chapter.rich.content[0].content[0].marks, undefined);
  const { restore } = await import("../src/core/library.ts");
  assert.equal(restore(chapter, 0), true);
  assert.deepEqual(chapter.formatted, before);
  assert.equal(chapter.history[0], output);
});

test("章节只改排版时旧候选失效，放弃不触碰新版历史", () => {
  const { owner } = fixture(),
    c = owner.chapters[1];
  c.rich = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: c.body }] }],
  };
  c.formatted = { body: c.body, doc: c.rich };
  const r = proposal(owner),
    api = actions(owner);
  c.rich.content[0].content[0].marks = [{ type: "italic" }];
  assert.equal(api.matches(r), false);
  api.decide(r, true);
  assert.equal(r.applied, false);
  api.decide(r, false);
  assert.equal(r.revision.declined, true);
  assert.deepEqual(c.history, []);
  assert.equal(c.rich.content[0].content[0].marks[0].type, "italic");
});

function selectionRun() {
  const { owner, data } = fixture(),
    c = owner.chapters[1];
  c.body = "🌊前原\n文后\n末";
  const doc = {
    type: "doc",
    content: [
      {
        type: "blockquote",
        content: [
          {
            type: "paragraph",
            attrs: { textAlign: "center" },
            content: [
              { type: "text", text: "🌊前原", marks: [{ type: "bold" }] },
            ],
          },
          {
            type: "paragraph",
            content: [
              { type: "text", text: "文后", marks: [{ type: "italic" }] },
            ],
          },
        ],
      },
      { type: "paragraph", content: [{ type: "text", text: "末" }] },
    ],
  };
  c.rich = doc;
  c.formatted = { body: c.body, doc };
  const steps = [
    step(owner, "read_chapter", { chapterId: "2", purpose: "revision" }),
  ];
  const item = call("write_prose", { chapterId: "2", selection: "原\n文" });
  const d = candidate(owner, 8, steps, item, "修改选段", "新\n句");
  c.agentKey = d.revision.key;
  const run = {
    task: "写作对话",
    model: "fixture",
    applied: false,
    time: 700,
    turn: { thread, question: "修改选段" },
    output: d.content,
    revision: d.revision,
  };
  owner.runs.push(run);
  return { c, owner, data, run };
}
test("跨段改稿精确处理代理对、引文与两端标记，重开后按候选的新长度采用", () => {
  const { owner, data, run } = selectionRun();
  assert.deepEqual(run.revision.range, { start: 3, end: 6 });
  assert.match(actions(owner).editBody(run, 0, "篡改前后文"), /只修改选段/);
  assert.equal(actions(owner).editBody(run, 0, "🌊前一行\n两行后\n末"), "");
  const b = decode(JSON.stringify(data)).books[0];
  actions(b).decide(b.runs[0], true);
  const c = b.chapters[1],
    rows = c.rich.content[0].content;
  assert.equal(c.body, "🌊前一行\n两行后\n末");
  assert.equal(rows[0].attrs.textAlign, "center");
  assert.equal(rows[0].content[0].marks[0].type, "bold");
  assert.deepEqual(rows[0].content[1], { type: "text", text: "一行" });
  assert.deepEqual(rows[1].content[0], { type: "text", text: "两行" });
  assert.equal(rows[1].content[1].marks[0].type, "italic");
  assert.equal(
    c.formats[0].doc.content[0].content[0].content[0].text,
    "🌊前原",
  );
});
test("重开时拒绝非法选段，范围或选段外正文变化不能升级成整章写入", () => {
  const { owner, data, run, c } = selectionRun();
  const original = c.body;
  run.revision.range.end = -1;
  assert.throws(() => decode(JSON.stringify(data)));
  run.revision.range.end = 6;
  run.output = "外部修改" + run.output;
  actions(owner).decide(run, true);
  assert.equal(run.applied, false);
  delete run.revision.range;
  actions(owner).decide(run, true);
  assert.equal(run.applied, false);
  assert.equal(c.body, original);
  assert.deepEqual(c.history, []);
});

test("十五万码元整章读取、生成、编辑和重开，非改稿截取与超长保护独立", async () => {
  const { owner, data } = fixture(),
    c = owner.chapters[1];
  c.body = "旧".repeat(150000);
  const read = step(owner, "read_chapter", {
    chapterId: "2",
    purpose: "revision",
  });
  assert.equal(JSON.parse(read.result).正文.length, 150000);
  assert.equal(
    JSON.parse(
      step(owner, "read_chapter", { chapterId: "2", purpose: "context" })
        .result,
    ).已截取,
    true,
  );
  const { toolChat } = await import("../src/services/toolChat.ts");
  const write = call("write_prose", { chapterId: "2", baseVersion: 8 });
  const content = "改".repeat(150000);
  const ask = async (steps) =>
    toolChat(
      "fixture",
      "整章改稿",
      steps,
      new AbortController().signal,
      async (_url, opts) => {
        assert.equal(opts.body.includes(c.body), true);
        return {
          ok: true,
          json: async () => ({
            done: true,
            message: {
              role: "assistant",
              content: steps.length === 1 ? "已读取" : content,
            },
          }),
        };
      },
    );
  assert.equal((await ask([read])).answer, "已读取");
  const response = await ask([
    read,
    {
      call: write,
      result: brief(owner, 8, [read], write, "整章改稿", thread, [], []),
    },
  ]);
  assert.equal(response.answer.length, 150000);
  const r = proposal(owner);
  assert.equal(actions(owner).editBody(r, 0, response.answer), "");
  const b = decode(JSON.stringify(data)).books[0];
  assert.equal(b.runs[0].output.length, 150000);
  assert.throws(() => reviseDraft(b, thread, b.runs[0], content + "字"));
  c.body += "多";
  assert.throws(() => candidate(owner, 8, [read], write, "整章改稿", "短"));
});

test("仅在候选可编辑范围内定位重复原文，绑定修订号且不附带原章", () => {
  const { owner, run, c } = selectionRun();
  const api = actions(owner);
  assert.equal(api.editBody(run, 0, "🌊前灯。灯。后\n末"), "");
  const current = owner.runs[0],
    ref = draftRef(owner, current);
  const rows = [step(owner, "read_book", { view: "drafts" })];
  const args = { ...ref, selection: "灯。" };
  const item = call("write_prose", args);
  const material = () =>
    brief(owner, 8, rows, item, request.question, thread, [], owner.runs);
  assert.throws(material, /多次/);
  item.position = { occurrence: 2, version: 0 };
  assert.throws(material, /候选已变化/);
  item.position.version = 1;
  const result = material();
  assert.equal(JSON.parse(result).选段改写.before, "灯。");
  assert.equal(result.includes("🌊前"), false);
  rows.push({ call: item, result });
  const updated = replacement(
    owner,
    [],
    thread,
    rows,
    item,
    request,
    "夜。",
    owner.runs,
  );
  assert.equal(updated.next.output, "🌊前灯。夜。后\n末");
  assert.deepEqual(updated.next.revision.range, run.revision.range);
  replaceRun(owner, updated.prior, updated.next);
  api.decide(updated.next, true);
  assert.equal(c.body, "🌊前灯。夜。后\n末");
  assert.equal(c.rich.content[0].content[0].content[0].marks[0].type, "bold");
});

test("相邻相同样式合并后可继续原生编辑，旧排版快照保持独立", () => {
  const { owner } = fixture(),
    c = owner.chapters[1];
  c.body = "雨。钟声。船。钟声。夜。";
  const saved = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "雨。钟声。船。" },
          { type: "text", text: "钟声。", marks: [{ type: "underline" }] },
          { type: "text", text: "夜。" },
        ],
      },
    ],
  };
  c.rich = saved;
  c.formatted = { doc: saved, body: c.body };
  const read = step(owner, "read_chapter", {
    chapterId: "2",
    purpose: "revision",
  });
  const item = call("write_prose", { chapterId: "2", selection: "钟声。" });
  item.position = { occurrence: 2, version: 7 };
  assert.throws(() => candidate(owner, 8, [read], item, "替换", "汽笛。"));
  item.position.version = 8;
  const change = candidate(owner, 8, [read], item, "替换", "汽笛。");
  c.agentKey = change.revision.key;
  const run = {
    turn: { thread },
    revision: change.revision,
    output: change.content,
  };
  owner.runs.push(run);
  actions(owner).decide(run, true);
  assert.deepEqual(c.rich.content[0].content, [
    { type: "text", text: "雨。钟声。船。汽笛。夜。" },
  ]);
  assert.equal(c.formats[0].doc.content[0].content[0].text, "雨。钟声。船。");
  assert.equal(
    c.formats[0].doc.content[0].content[1].marks[0].type,
    "underline",
  );
});
test("重复位置按不重叠匹配编号，上下文不截断代理对，越界及伪造位置拒绝", async () => {
  const { passage, passageContext, passagePositions } = await import(
    "../src/core/proseBrief.ts"
  );
  assert.deepEqual(passagePositions("哈哈哈哈哈", "哈哈").starts, [0, 2]);
  const body = "🌊" + "前".repeat(23) + "灯" + "后".repeat(23) + "🌊灯";
  const source = passagePositions(body, "灯");
  const context = passageContext(source, 1);
  assert.equal(context.before, "前".repeat(23));
  assert.equal(context.after, "后".repeat(23));
  assert.equal(passage(body, "灯", 2).start, body.lastIndexOf("灯"));
  for (const n of [0, 3, -1, 1.5]) assert.throws(() => passage(body, "灯", n));
  for (const key of ["position", "occurrence", "selectionVersion"])
    assert.throws(() =>
      call("write_prose", { chapterId: "1", selection: "灯", [key]: 1 }),
    );
  assert.equal(
    passagePositions("灯".repeat(150000), "灯").starts.at(-1),
    149999,
  );
});
