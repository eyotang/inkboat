// Adapted from the reference implementation 2.1.3 agent-pi/style-tools.ts (AGPL-3.0).
// This reader never enumerates other books or resolves a path from a tool call.
import type { Library } from "./library.ts";
import {
  accessibleResource,
  type WritingResourceRecord,
} from "./piResources.ts";
import { validSkillFiles, type SkillFile } from "./skills.ts";

type Owner = Library["books"][number];
type Row = Record<string, unknown>;
type Hash = (text: string) => string;
const field = (maxLength: number) => ({
  type: "string",
  minLength: 1,
  maxLength,
});
export const styleExampleFields = {
  skill: field(160),
  query: field(1000),
  sampleId: field(200),
  version: field(128),
  includeGuidance: { type: "boolean" },
  scene: field(120),
  kinds: { type: "array", maxItems: 32, items: field(120) },
  limit: { type: "integer", minimum: 1, maximum: 8 },
};
function text(value: unknown, limit: number): value is string {
  return (
    typeof value === "string" &&
    value.length <= limit &&
    !!value.trim() &&
    !value.includes("\0")
  );
}
function invalid(): never {
  throw Error("文风取样参数无效，请核对技能、场景和样本编号");
}
export function validateStyleExample(args: Row) {
  if (
    !args ||
    typeof args !== "object" ||
    Array.isArray(args) ||
    Object.keys(args).some((key) => !Object.hasOwn(styleExampleFields, key))
  )
    invalid();
  const {
    skill,
    query,
    sampleId,
    version,
    scene,
    kinds = [],
    includeGuidance = true,
    limit = 4,
  } = args;
  if (
    !text(skill, 160) ||
    (query !== undefined && !text(query, 1000)) ||
    (sampleId !== undefined && !text(sampleId, 200)) ||
    (version !== undefined && !text(version, 128)) ||
    (scene !== undefined && !text(scene, 120)) ||
    !Array.isArray(kinds) ||
    kinds.length > 32 ||
    !kinds.every((k) => text(k, 120)) ||
    typeof includeGuidance !== "boolean" ||
    typeof limit !== "number" ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 8
  )
    invalid();
  if (sampleId && !version)
    throw Error("指定样本需提供查询返回的版本，请重新查询");
  return {
    skill: skill.trim(),
    query: query?.trim(),
    sampleId: sampleId?.trim(),
    version,
    scene: scene?.trim(),
    kinds: [...new Set(kinds.map((k: string) => k.trim()))],
    includeGuidance,
    limit,
  };
}

type Sample = {
  id: string;
  scene: string;
  text: string;
  from: string;
  chapterNo?: number;
  startPara?: number;
  endPara?: number;
  why?: string;
};
type Profile = { samples: Sample[]; modern: boolean; raw: Row; structure: Row };
const filesOf = (files: SkillFile[]) =>
  ["references/examples.json", "references/structure.json"].map(
    (path) => files.find((f) => f.path === path)?.content ?? "",
  );
function bad(): never {
  throw Error("文风样本库损坏或没有有效的原文样本");
}
const row = (x: unknown): Row =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Row) : {};
const rows = (x: unknown) => (Array.isArray(x) ? x.map(row) : []);
const short = (x: unknown, limit = 500) =>
  typeof x === "string"
    ? Array.from(x.slice(0, limit * 2))
        .slice(0, limit)
        .join("")
    : "";
const strings = (x: unknown): string[] =>
  Array.isArray(x) ? x.filter((v) => text(v, 500)).slice(0, 64) : [];
const positive = (x: unknown): x is number =>
  typeof x === "number" && Number.isSafeInteger(x) && x > 0;
function parse(raw: string) {
  try {
    return row(JSON.parse(raw.replace(/^\uFEFF/, "")));
  } catch {
    return bad();
  }
}
export function styleProfile(files: SkillFile[]): Profile {
  if (!validSkillFiles(files)) bad();
  const [examples, structure] = filesOf(files);
  const raw = parse(examples);
  const modern = Array.isArray(raw.samples) && raw.samples.length > 0;
  const items = rows(modern ? raw.samples : raw.examples);
  if (!items.length) bad();
  const ids = new Set<string>();
  const samples = items.map((item) => {
    const { id, text: passage, startPara, endPara } = item;
    const scene = modern ? item.scene : item.kind;
    const src = row(item.source);
    const no = modern ? item.chapterNo : src.no;
    const title = short(modern ? item.chapterTitle : src.title, 160);
    if (
      !text(id, 200) ||
      id !== id.trim() ||
      ids.has(id) ||
      !text(scene, 120) ||
      !text(passage, 12000)
    )
      bad();
    ids.add(id);
    if (
      modern &&
      (!positive(no) ||
        !positive(startPara) ||
        !positive(endPara) ||
        endPara < startPara)
    )
      bad();
    const from = positive(no)
      ? "第" + no + "章" + (title ? "《" + title + "》" : "")
      : "references/examples.json #" + id;
    return {
      id,
      scene,
      text: passage,
      chapterNo: positive(no) ? no : undefined,
      ...(modern && positive(startPara) && positive(endPara)
        ? {
            from: from + "第 " + startPara + "–" + endPara + " 段",
            startPara,
            endPara,
          }
        : { from, why: short(item.why) }),
    };
  });
  return { samples, modern, raw, structure: structure ? parse(structure) : {} };
}

const missing = (): never => {
  throw Error("没有可用的文风样本库，请核对技能名称、启用状态和材料授权");
};
type Source = {
  profile: Profile;
  identity: object;
  material: string;
  source: Row;
  guidance?: string[];
};
function fromRows(samples: Sample[]): Profile {
  if (!samples.length) missing();
  return { samples, modern: true, raw: {}, structure: {} };
}
function author(owner: Owner, hash?: Hash): Source {
  if (!hash || owner.studySource) missing();
  const samples: Sample[] = [];
  owner.chapters.forEach((c, i) => {
    const p = c.authorPassage;
    if (!p || !p.text || hash!(c.body) !== p.stamp) return;
    const pos = c.body.indexOf(p.text);
    if (pos < 0) return;
    const startPara = c.body.slice(0, pos).split(/\r?\n/).length;
    const endPara = startPara + p.text.split(/\r?\n/).length - 1;
    samples.push({
      id: "chapter-" + (i + 1),
      scene: "作者范文",
      text: p.text,
      chapterNo: i + 1,
      startPara,
      endPara,
      from:
        "本书第" +
        (i + 1) +
        "章《" +
        short(c.title, 120) +
        "》第 " +
        startPara +
        "–" +
        endPara +
        " 段",
    });
  });
  return {
    profile: fromRows(samples),
    identity: owner,
    material: JSON.stringify([owner.localBookId, samples]),
    source: { kind: "author", bookId: String(owner.localBookId) },
  };
}
// Resource paragraph numbers use the same one-based physical lines as read_writing_resource.
function resource(
  owner: Owner,
  catalog: WritingResourceRecord[],
  name: string,
): Source {
  const matches = catalog.filter((record) => {
    const r = record.current;
    return (
      record.type === "resource" &&
      record.id === r.id &&
      r.kind === "style" &&
      (name.startsWith("resource/")
        ? record.id === name.slice(9)
        : r.title === name) &&
      (r.source.rights === "original" || r.source.rights === "licensed") &&
      !!r.content.trim() &&
      ["author", "book", "public"].includes(r.scope) &&
      accessibleResource(record, owner)
    );
  });
  if (matches.length !== 1) missing();
  const r = matches[0].current,
    samples: Sample[] = [];
  const { title, locator, version, date, rights } = r.source;
  const scene = r.tags[0] || "原文";
  r.content.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const chars = Array.from(line);
    for (let j = 0; j < chars.length; j += 1800) {
      const part = chars.slice(j, j + 1800).join("");
      const offset =
        chars.length > 1800
          ? "，第 " + (j + 1) + "–" + (j + Array.from(part).length) + " 字"
          : "";
      samples.push({
        id: "p" + (i + 1) + (j ? "-" + (j + 1) : ""),
        scene,
        text: part,
        startPara: i + 1,
        endPara: i + 1,
        from: "《" + title + "》" + locator + " 第 " + (i + 1) + " 段" + offset,
      });
    }
  });
  const source = {
    kind: "resource",
    id: r.id,
    title: r.title,
    version: r.version,
    materialVersion: r.materialVersion,
    origin: { title, locator, version, date, rights },
  };
  return {
    profile: fromRows(samples),
    identity: r,
    material: JSON.stringify([source, r.tags, r.content, r.explanation]),
    source,
    guidance: r.explanation ? [short(r.explanation, 2000)] : [],
  };
}
function sourceFor(
  owner: Owner,
  catalog: WritingResourceRecord[],
  skill: string,
  hash?: Hash,
): Source {
  const installed = owner.skills.find((s) => s.name === skill);
  if (installed) {
    if (
      !installed.enabled ||
      !installed.files?.some((f) => f.path === "references/examples.json")
    )
      missing();
    const files = installed.files!;
    const profile = styleProfile(files);
    const ref = row(profile.raw.source);
    const source = {
      kind: "skill",
      name: skill,
      path: "references/examples.json",
      ...(positive(profile.raw.version) ? { format: profile.raw.version } : {}),
      ...(text(ref.title, 300) ? { title: ref.title } : {}),
      ...(text(ref.scope, 120) ? { scope: ref.scope } : {}),
    };
    return {
      profile,
      identity: installed,
      material: filesOf(files).join("\n"),
      source,
    };
  }
  return skill === "本书范文"
    ? author(owner, hash)
    : resource(owner, catalog, skill);
}

// The application supplies SHA-256. Direct, in-memory calls without a digest
// can still pin a sample to an exact immutable revision in this session.
const versions = new WeakMap<object, { text: string; id: string }>();
function versionOf(source: Source, hash?: Hash) {
  if (hash) return hash(source.material);
  const prior = versions.get(source.identity);
  if (prior?.text === source.material) return prior.id;
  const id = crypto.randomUUID();
  versions.set(source.identity, { text: source.material, id });
  return id;
}
const defaults = [
  "钩子",
  "反差反转",
  "立人设",
  "装弱爆发",
  "群像反应",
  "设定植入",
  "幽默",
  "情绪冲击",
  "战斗",
  "烟火气",
];
const note =
  "样本只供参考写法。作者要求和本书事实优先，不照搬人物、事件或原句。";
function terms(query: string) {
  return [
    ...new Set(
      query
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter(Boolean)
        .flatMap((word) => {
          const letters = Array.from(word);
          return letters.length > 1 && /\p{Script=Han}/u.test(word)
            ? letters.slice(1).map((v, i) => letters[i] + v)
            : [word];
        }),
    ),
  ];
}
function candidates(samples: Sample[], query: string) {
  const keys = terms(query);
  return samples
    .map((sample) => {
      const content = [sample.scene, sample.why, sample.text]
        .join(" ")
        .toLowerCase();
      return { sample, score: keys.filter((k) => content.includes(k)).length };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ sample: s }) => ({
      id: s.id,
      scene: s.scene,
      summary: short(s.text, 220),
      chapterNo: s.chapterNo,
      startPara: s.startPara,
      endPara: s.endPara,
    }));
}

// Repeat validation of a pending tool call must reproduce the exact preview.
// A distinct call advances only its own scene cursor.
const selections = new WeakMap<
  Row,
  { owner: Owner; key: string; ids: string[] }
>();
const cursors = new WeakMap<
  object,
  { version: string; next: Map<string, number> }
>();
function pick(
  owner: Owner,
  args: Row,
  source: Source,
  version: string,
  scenes: string[],
  limit: number,
) {
  const { samples } = source.profile;
  const key = JSON.stringify([version, scenes, limit]);
  const old = selections.get(args);
  if (old && old.owner === owner && old.key === key)
    return old.ids.map((id) => samples.find((s) => s.id === id) ?? bad());
  let state = cursors.get(source.identity);
  if (state?.version !== version) {
    state = { version, next: new Map() };
    cursors.set(source.identity, state);
  }
  const pools = scenes.map((scene) => ({
    scene,
    pool: scene ? samples.filter((s) => s.scene === scene) : samples,
  }));
  const selected: Sample[] = [];
  for (let i = 0; i < limit; i++) {
    for (const { scene, pool } of pools) {
      if (selected.length === limit) break;
      if (i >= pool.length) continue;
      const at = (state.next.get(scene) ?? 0) % pool.length;
      selected.push(pool[at]);
      state.next.set(scene, (at + 1) % pool.length);
    }
  }
  if (!selected.length) bad();
  selections.set(args, { owner, key, ids: selected.map((s) => s.id) });
  return selected;
}
function guidance(raw: Row, chapter?: number) {
  const related = (value: unknown) =>
    chapter === undefined || rows(value).some((e) => e.chapterNo === chapter);
  const cards = rows(raw.cards)
    .filter((c) => related(c.evidence))
    .slice(0, 12)
    .map((c) => {
      const evidence = rows(c.evidence)
        .filter(
          (e) => positive(e.chapterNo) && (!chapter || e.chapterNo === chapter),
        )
        .slice(0, 3)
        .map((e) => "第" + e.chapterNo + "章「" + short(e.quote, 100) + "」")
        .join("、");
      return [
        "【" + short(c.dimension, 60) + "】" + short(c.observation),
        evidence,
        short(c.use),
        short(c.boundary),
      ]
        .filter(Boolean)
        .join("。");
    });
  const taboos = rows(raw.taboos)
    .filter((t) => related(t.examples))
    .slice(0, 12)
    .map(
      (t) =>
        short(t.name, 100) +
        (t.seen ? " · 样本中出现过" : " · 样本中未见，不能据此断定禁用") +
        (t.contexts ? " · " + short(t.contexts) : ""),
    );
  const { chapterNos, changed, dropped } = row(raw.calibration);
  const count = (n: unknown): n is number => n === 0 || positive(n);
  const calibration =
    Array.isArray(chapterNos) &&
    chapterNos.length &&
    chapterNos.length <= 100 &&
    chapterNos.every(positive) &&
    count(changed) &&
    count(dropped)
      ? "第 " +
        chapterNos.join("、") +
        " 章校准，改 " +
        changed +
        " 条、删 " +
        dropped +
        " 条"
      : undefined;
  return { cards, taboos, calibration };
}
export function readStyleExamples(
  owner: Owner,
  catalog: WritingResourceRecord[],
  args: Row,
  hash?: Hash,
): string {
  const {
    skill,
    query,
    sampleId,
    version: expected,
    kinds,
    scene,
    includeGuidance,
    limit,
  } = validateStyleExample(args);
  const source = sourceFor(owner, catalog, skill, hash);
  const version = versionOf(source, hash);
  if (expected !== undefined && version !== expected)
    throw Error("样本库版本已变化，请重新查询后选择。未返回替代样本");
  const { samples, modern, raw, structure } = source.profile;
  const base = { skill, version, source: source.source };
  if (query && !sampleId)
    return JSON.stringify({
      ...base,
      mode: "candidates",
      candidates: candidates(samples, query),
      note: "以上仅为摘要。请核对场景，再用 sampleId 与 version 读取。",
    });
  const selected = sampleId
    ? samples.find((s) => s.id === sampleId)
    : undefined;
  if (sampleId && !selected)
    throw Error("所选样本不存在，请重新查询。未自动换用其他样本");
  const actual = [...new Set(samples.map((s) => s.scene))];
  const available = [
    ...new Set([
      ...strings(modern ? raw.sceneKinds : raw.kinds).filter((k) =>
        actual.includes(k),
      ),
      ...actual,
    ]),
  ];
  if (modern) {
    const wanted = scene ?? kinds[0];
    const resolved = wanted && available.includes(wanted) ? wanted : "";
    const sample =
      selected ?? pick(owner, args, source, version, [resolved], 1)[0];
    const { cards, taboos, calibration } = includeGuidance
      ? guidance(raw, selected?.chapterNo)
      : { cards: [], taboos: [], calibration: undefined };
    return JSON.stringify({
      ...base,
      scene: sample.scene,
      ...(wanted && !resolved ? { unknownScene: wanted } : {}),
      availableScenes: available,
      sample,
      cards: includeGuidance && source.guidance ? source.guidance : cards,
      taboos,
      calibration,
      note,
    });
  }
  const wanted = kinds.length ? kinds : scene ? [scene] : [];
  const known = wanted.filter((k) => available.includes(k)),
    unknown = wanted.filter((k) => !available.includes(k));
  const order = known.length
    ? known
    : [
        ...new Set([
          ...defaults.filter((k) => available.includes(k)),
          ...available,
        ]),
      ];
  const chosen = selected
    ? [selected]
    : pick(owner, args, source, version, order, limit);
  const notes = includeGuidance
    ? rows(raw.notes)
        .filter((n) =>
          strings(n.exampleIds).some((id) => chosen.some((s) => s.id === id)),
        )
        .slice(0, 16)
        .map(
          (n) =>
            short(n.text) ||
            [
              short(n.kind),
              short(n.when),
              strings(n.how).join("；"),
              short(n.avoid),
            ]
              .filter(Boolean)
              .join("。"),
        )
    : [];
  const book = row(structure.book),
    average = row(structure.averages);
  return JSON.stringify({
    ...base,
    kinds: [...new Set(chosen.map((s) => s.scene))],
    ...(unknown.length
      ? { unknownKinds: unknown, availableKinds: available }
      : {}),
    examples: chosen.map((s) => ({
      id: s.id,
      kind: s.scene,
      from: s.from,
      text: s.text,
      ...(includeGuidance ? { why: s.why } : {}),
    })),
    notes,
    reminders:
      includeGuidance && !selected
        ? [short(book.hooks), short(book.pacing), short(book.reveals)].filter(
            Boolean,
          )
        : [],
    ...(includeGuidance && !selected && positive(average.chars)
      ? { chapterChars: average.chars }
      : {}),
    note,
  });
}
