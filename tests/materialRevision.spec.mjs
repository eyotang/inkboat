import { test } from "node:test";
import assert from "node:assert/strict";
import { decode, initial } from "../src/core/library.ts";
import {
  bookTools,
  executeBookTool,
  parseCall,
} from "../src/core/bookTools.ts";
import { creationText, parseCreationDraft } from "../src/core/creationDraft.ts";
import { draftRef } from "../src/core/drafts.ts";
import { entityReplacement } from "../src/core/materialRevision.ts";
import {
  prepareMaterial,
  prepareOutline,
  pinMaterial,
  applyMaterial,
  materialText,
} from "../src/core/materials.ts";
import { validMaterial, parseMaterial } from "../src/core/materialContract.ts";
import { replaceRun } from "../src/state/revisions.ts";
import { appendLibrary } from "../src/core/identity.ts";
import { piFile } from "../src/core/piHistory.ts";

const thread = "对话甲";
const request = {
  model: "新模型",
  question: "再改一稿",
  decisions: ["已核对资料"],
  inputTokens: 6,
  outputTokens: 9,
};
const character = {
  entity: "character",
  targetId: "21",
  fields: { age: "22" },
};
const book = {
  entity: "book",
  fields: { title: "第一版", intro: "只在候选预览出现" },
};
const call = (name, args = {}) => parseCall("edit", name, args);
function read(b, name = "list_drafts", args = {}) {
  const item = call(name, args);
  return { call: item, result: executeBookTool(b, b.cards, item, 1, thread) };
}
function fixture(input = book) {
  const data = initial(),
    b = data.books[0];
  b.cards.push(
    ...[21, 22, 23].map((id) => ({
      kind: "角色",
      materialId: id,
      title: "夏" + id,
      content: "",
      character: { age: "20" },
      removed: false,
    })),
    {
      kind: "大纲",
      materialId: 31,
      title: "码头",
      content: "初稿",
      removed: false,
    },
  );
  const turn = { thread, question: "最初问题", title: "码头", pinned: true };
  const steps = [read(b, "read_references"), read(b, "list_chapters")];
  if (input.entity === "book") turn.creation = parseCreationDraft(input);
  else {
    turn.material = input.outlineId
      ? prepareOutline(b, b.cards, input, steps)
      : prepareMaterial(b, b.cards, input, steps);
    pinMaterial(b, b.cards, turn.material);
  }
  const run = {
    task: "写作对话",
    model: "模拟",
    time: 42,
    applied: false,
    inputTokens: 1,
    outputTokens: 3,
    turn,
    output: turn.creation
      ? creationText(turn.creation)
      : materialText(turn.material),
    pi: {
      session: "f".repeat(8) + "-aaaa-0000-0000-123456789012",
      id: "a".repeat(24),
      parent: null,
      tools: ["save_creation_draft"],
    },
  };
  b.runs.push(run);
  return { data, b, run };
}
function update(b, input, alias = false) {
  const { draftId, draftRevision } = draftRef(b, b.runs[0]);
  const args = { draftId, draftRevision, ...input };
  return alias
    ? call("save_draft", { kind: "entity", ...args })
    : call("save_creation_draft", args);
}
const revise = (b, item, steps = [read(b)], path = b.runs, scope = thread) =>
  entityReplacement(b, b.cards, scope, steps, item, request, path);

test("创建与更新区分参数。两种工具均要求文字编号和正整数修订号，拒绝越权字段", () => {
  const { b } = fixture();
  const item = update(b, book);
  for (const name of ["save_creation_draft", "save_draft"]) {
    const props = bookTools.find((t) => t.function.name === name).function
      .parameters.properties;
    assert.equal(props.draftRevision.minimum, 1);
    assert.equal(props.draftRevision.type, "integer");
    assert.match(item.args.draftId, new RegExp(props.draftId.pattern));
    assert.equal(call(name, item.args).name, "save_creation_draft");
    for (const bad of [
      ...[
        null,
        "1",
        0,
        -1,
        1.2,
        undefined,
        NaN,
        Infinity,
        Number.MAX_SAFE_INTEGER,
      ].map((draftRevision) => ({ draftRevision })),
      ...[
        1,
        null,
        undefined,
        "",
        "draft-1-42-1",
        "draft-1-42-new",
        "draft-1-42-material",
      ].map((draftId) => ({ draftId })),
      { agentId: "别的身份" },
      { targetId: "21" },
      { revision: 1 },
      { declined: false },
      { sessionId: "外部" },
      { bookId: 1 },
    ])
      assert.throws(() => call(name, { ...item.args, ...bad }));
    assert.throws(() => call(name, { ...book, draftRevision: 1 }));
    assert.throws(() => call(name, { ...book, draftId: item.args.draftId }));
  }
  assert.throws(() => parseCreationDraft(item.args));
  assert.throws(() =>
    parseMaterial(update(fixture(character).b, character).args),
  );
});
test("新书候选覆写维持 Pi 身份与位置，重启后继续修订，不能重放旧请求", () => {
  const { b, run, data } = fixture();
  const old = structuredClone(run),
    step = read(b, "read_platform_state");
  const [row] = JSON.parse(step.result).drafts;
  assert.deepEqual(draftRef(b, run), {
    draftId: row.draftId,
    draftRevision: 1,
    revision: 1,
  });
  assert.equal(row.revision, 1);
  assert.equal(row.draftRevision, 1);
  assert.doesNotMatch(step.result, /只在候选预览出现/);
  const item = update(
    b,
    { ...book, fields: { title: "第二版", tags: ["重逢"] } },
    true,
  );
  const { prior, next } = revise(b, item, [step]);
  assert.equal(prior, run);
  assert.deepEqual(prior, old);
  assert.notEqual(next.turn, run.turn);
  assert.equal(next.turn.title, "码头");
  assert.equal(next.turn.pinned, true);
  assert.equal(next.turn.thread, thread);
  assert.equal(next.time, 42);
  assert.deepEqual(next.pi, old.pi);
  assert.equal(next.inputTokens, 7);
  assert.equal(next.outputTokens, 12);
  assert.equal(next.turn.question, old.turn.question);
  assert.equal(next.turn.creation.fields.intro, "");
  assert.equal(next.output, creationText(next.turn.creation));
  assert.match(next.output, /第二版/);
  assert.equal(next.applied, false);
  replaceRun(b, prior, next);
  assert.equal(b.runs.length, 1);
  assert.equal(data.books.length, 1);
  assert.throws(() => replaceRun(b, prior, next));
  assert.throws(() => revise(b, item, [step]));
  const restored = decode(JSON.stringify(data)).books[0];
  assert.deepEqual(draftRef(restored, restored.runs[0]), {
    draftId: row.draftId,
    draftRevision: 2,
    revision: 2,
  });
  const third = update(restored, { ...book, fields: { title: "第三版" } });
  assert.throws(() => revise(restored, third, [step]));
  const current = revise(restored, third);
  assert.equal(current.next.turn.creation.revision, 3);
  assert.equal(current.next.turn.creation.fields.title, "第三版");
  assert.doesNotThrow(() => piFile([current.next], restored.localBookId));
});
test("更新较早的候选不改动 Pi 的父子节点或 JSONL，修订内容仍留在书库", () => {
  for (const input of [book, character]) {
    const { b, data, run } = fixture(input);
    const item = update(b, {
      ...input,
      fields:
        input === book ? { title: "重修待审" } : { background: "重修待审" },
    });
    b.runs.unshift({
      ...run,
      time: 81,
      turn: { thread, question: "下一问" },
      output: "已答复",
      pi: { session: run.pi.session, id: "b".repeat(24), parent: run.pi.id },
    });
    const raw = piFile(b.runs, b.localBookId).raw;
    const { prior, next } = revise(b, item, [
      read(b),
      read(b, "read_references"),
    ]);
    replaceRun(b, prior, next);
    const after = decode(JSON.stringify(data)).books[0];
    assert.match(after.runs[1].output, /重修待审/);
    assert.equal(after.runs[0].pi.parent, after.runs[1].pi.id);
    assert.equal(piFile(after.runs, after.localBookId).raw, raw);
    assert.doesNotMatch(raw, /重修待审/);
  }
});
test("未读取、跨路径、跨会话、重复编号、已撤销或已采纳的请求全部拒绝", () => {
  for (const input of [book, character]) {
    const { b, run } = fixture(input);
    const item = update(b, input);
    const steps = [read(b), read(b, "read_references")];
    assert.throws(() => revise(b, item, []));
    assert.throws(() => revise(b, item, [steps[1]]));
    assert.throws(() => revise(b, item, steps, []));
    assert.throws(() => revise(b, item, steps, [structuredClone(run)]));
    assert.throws(() => revise(b, item, steps, b.runs, "对话乙"));
    assert.throws(() => revise(b, { ...item, name: "save_draft" }, steps));
    b.runs.push(structuredClone(run));
    assert.throws(() => revise(b, item, steps));
    b.runs.pop();
    run.turn.removed = true;
    assert.throws(() => revise(b, item, steps));
    delete run.turn.removed;
    run.applied = true;
    assert.throws(() => revise(b, item, steps));
    run.applied = false;
    const record = run.turn.material ?? run.turn.creation;
    record.declined = true;
    assert.throws(() => revise(b, item, steps));
    delete record.declined;
    if (run.turn.material) record.appliedEntityId = "21";
    else record.appliedBookId = 2;
    assert.throws(() => revise(b, item, steps));
  }
});
test("修改人物保留目标，须重新读资料，覆写后仍要作者确认，书库合并重映射身份", () => {
  const { b, run, data } = fixture(character);
  const step = read(b, "read_book", { view: "drafts" });
  const row = JSON.parse(step.result).drafts[0];
  assert.equal(row.entity, "character");
  assert.equal(row.targetId, "21");
  const item = update(b, {
    ...character,
    fields: { age: "27", background: "海边" },
  });
  assert.throws(() => revise(b, item, [step]));
  const steps = [step, read(b, "read_book", { view: "references" })];
  for (const wrong of [
    { ...character, targetId: "22" },
    { entity: "character", fields: { name: "新建" } },
    { entity: "world_setting", fields: { name: "小岛" } },
  ])
    assert.throws(() => revise(b, update(b, wrong), steps));
  const { prior, next } = revise(b, item, steps);
  const edited = next.turn.material;
  assert.equal(edited.revision, 2);
  assert.equal(edited.targetId, "21");
  assert.equal(edited.bookId, b.localBookId);
  assert.equal(edited.fields.age, "27");
  assert.equal(run.turn.material.fields.age, "22");
  assert.equal(next.output, materialText(edited));
  pinMaterial(b, b.cards, edited);
  replaceRun(b, prior, next);
  assert.equal(b.cards[0].character.age, "20");
  const target = initial();
  appendLibrary(target, decode(JSON.stringify(data)));
  const merged = decode(JSON.stringify(target)).books.at(-1);
  assert.notEqual(merged.localBookId, b.localBookId);
  assert.equal(merged.runs[0].turn.material.bookId, merged.localBookId);
  assert.throws(() => revise(merged, item, steps));
  const saved = applyMaterial(
    merged,
    merged.cards,
    merged.runs[0].turn.material,
  );
  assert.equal(saved.revision, 2);
  assert.equal(saved.appliedEntityId, "21");
  assert.equal(merged.cards[0].character.age, "27");
  assert.equal(merged.cards[1].character.age, "20");
  assert.equal(b.cards[0].character.age, "20");
});
test("重读也不能跳过旧目标和关联对象变化。修改引用须重新读取新关联", () => {
  const oldRelation = {
    entity: "character_relation",
    fields: { fromId: "21", toId: "22", label: "故人" },
  };
  for (const input of [character, oldRelation]) {
    const { b } = fixture(input);
    const item = update(b, input);
    b.cards[0].character.age = "21";
    assert.throws(
      () => revise(b, item, [read(b), read(b, "read_references")]),
      /变化/,
    );
  }
  const { b } = fixture(oldRelation);
  const item = update(b, {
    ...oldRelation,
    fields: { ...oldRelation.fields, toId: "23" },
  });
  assert.throws(() => revise(b, item));
  const { next } = revise(b, item, [read(b), read(b, "read_references")]);
  assert.equal(next.turn.material.fields.toId, 23);
  assert.deepEqual(next.turn.material.basis.map((x) => x.id).sort(), [
    "21",
    "23",
  ]);
});
test("独立大纲草稿和资料型大纲身份有别，持久化拒绝无效修订号", () => {
  const outline = {
    entity: "outline",
    targetId: "31",
    fields: { title: "码头", content: "第二稿" },
  };
  const { b, run } = fixture({ outlineId: "31", ...outline.fields });
  assert.equal(run.turn.material.origin, "outline");
  assert.throws(() =>
    revise(b, update(b, outline), [read(b), read(b, "read_references")]),
  );
  const other = fixture(outline).b;
  assert.ok(
    validMaterial(
      revise(other, update(other, outline), [
        read(other),
        read(other, "read_references"),
      ]).next.turn.material,
    ),
  );
  for (const input of [book, character]) {
    const { data, run } = fixture(input);
    const record = run.turn.creation ?? run.turn.material;
    for (const n of [null, "1", 0, -1, 1.1, Number.MAX_SAFE_INTEGER + 1]) {
      record.revision = n;
      assert.throws(() => decode(JSON.stringify(data)));
    }
  }
});
