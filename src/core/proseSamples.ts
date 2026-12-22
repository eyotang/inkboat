import type { Run } from "./writing.ts";
import { canRecommendResource, type WritingResource } from "./piResources.ts";

export type EditPair = {
  before: string;
  after: string;
  time: number;
  updatedAt: number;
};
export type SampleBook = {
  sampleKey?: string;
  sampleChoice?: string;
  learnEdits?: boolean;
};
export type SampleChapter = {
  authorPassage?: { text: string; stamp: string };
  editOrigin?: { time: number; stamp: string };
  editPairs?: EditPair[];
};
type Chapter = SampleChapter & { body: string; title: string };
type Book = SampleBook & {
  name: string;
  chapters: Chapter[];
  runs: Run[];
  studySource?: boolean;
  profile?: { category: string };
};
type Stamp = (text: string) => string;
const length = (s: string) => Array.from(s).length;
const validText = (s: string, min: number, max: number) =>
  typeof s === "string" &&
  s.trim() === s &&
  length(s) >= min &&
  length(s) <= max;
const stampOk = (s: string) =>
  typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
export function validateSampleBook(b: SampleBook) {
  if (
    (b.sampleKey !== undefined &&
      (typeof b.sampleKey !== "string" ||
        !b.sampleKey ||
        b.sampleKey.length > 120)) ||
    (b.learnEdits !== undefined && typeof b.learnEdits !== "boolean") ||
    (b.sampleChoice !== undefined &&
      (typeof b.sampleChoice !== "string" ||
        !/^(direct|(?:book|resource)\/.{1,160})$/.test(b.sampleChoice)))
  )
    throw Error("文风设置异常");
}
export function validateSampleChapter(c: SampleChapter) {
  const p = c.authorPassage,
    o = c.editOrigin;
  if (
    (p !== undefined &&
      (!p || !stampOk(p.stamp) || !validText(p.text, 1, 1200))) ||
    (o !== undefined &&
      (!o || !stampOk(o.stamp) || !Number.isFinite(o.time))) ||
    (c.editPairs !== undefined &&
      (!Array.isArray(c.editPairs) ||
        c.editPairs.length > 50 ||
        c.editPairs.some(
          (x) =>
            !x ||
            !validText(x.before, 4, 600) ||
            !validText(x.after, 2, 600) ||
            x.before === x.after ||
            !Number.isFinite(x.time) ||
            !Number.isFinite(x.updatedAt),
        )))
  )
    throw Error("文风样本记录异常");
}
export function clearLearning(b: Book, recycled: Chapter[]) {
  b.learnEdits = false;
  for (const c of [...b.chapters, ...recycled]) {
    recent.delete(c);
    delete c.editOrigin;
    delete c.editPairs;
  }
  for (const r of b.runs) sourceLines.delete(r);
}
export function markAdoption(b: Book, c: Chapter, r: Run, stamp: Stamp) {
  delete c.editOrigin;
  const draft = r.revision ?? r.turn?.newChapter;
  if (
    !b.learnEdits ||
    !r.applied ||
    draft?.verbatim !== false ||
    r.turn?.draftEdit?.manual ||
    r.turn?.removed ||
    !b.runs.includes(r) ||
    r.output !== c.body
  )
    return;
  c.editOrigin = { time: r.time, stamp: stamp(c.body) };
}
const lines = (s: string) =>
  s
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
function counts(rows: string[]) {
  const n = new Map<string, number>();
  for (const row of rows) n.set(row, (n.get(row) ?? 0) + 1);
  return n;
}
const sourceLines = new WeakMap<
  Run,
  { body: string; count: Map<string, number> }
>();
const recent = new WeakMap<Chapter, { text: string; stamp: string }>();
// A keyboard change has a single contiguous affected range. Never align
// inserted/deleted, reordered or ambiguous paragraphs by their position.
export function replacements(before: string, after: string) {
  const a = lines(before),
    b = lines(after);
  if (a.length !== b.length) return [];
  const ac = counts(a),
    bc = counts(b);
  const changed = [];
  for (let i = 0; i < a.length; i++) {
    const from = a[i],
      to = b[i];
    if (from === to) continue;
    if (ac.has(to) || bc.has(from)) return [];
    if (
      ac.get(from) === 1 &&
      bc.get(to) === 1 &&
      validText(from, 4, 600) &&
      validText(to, 2, 600)
    )
      changed.push({ from, to });
  }
  return changed;
}
export function recordHandEdit(
  b: Book,
  c: Chapter,
  value: string,
  input: "key" | "paste" | undefined,
  stamp: Stamp,
) {
  const o = c.editOrigin;
  if (!o || value === c.body) return;
  const seen = recent.get(c);
  if (
    !b.learnEdits ||
    input !== "key" ||
    (seen?.text === c.body ? seen.stamp : stamp(c.body)) !== o.stamp
  ) {
    delete c.editOrigin;
    return;
  }
  const sources = b.runs.filter(
    (r) =>
      r.time === o.time &&
      r.applied &&
      !r.turn?.removed &&
      (r.revision ?? r.turn?.newChapter)?.verbatim === false &&
      !r.turn?.draftEdit?.manual,
  );
  if (sources.length !== 1) {
    delete c.editOrigin;
    return;
  }
  const source = sources[0];
  let cached = sourceLines.get(source);
  if (!cached || cached.body !== source.output) {
    cached = { body: source.output, count: counts(lines(source.output)) };
    sourceLines.set(source, cached);
  }
  const original = cached.count;
  const changes = replacements(c.body, value);
  const prior = c.editPairs ?? [];
  let result = prior;
  for (const { from, to } of changes) {
    const last = prior.filter((p) => p.time === o.time && p.after === from);
    const before =
      original.get(from) === 1
        ? from
        : last.length === 1
          ? last[0].before
          : undefined;
    if (!before || !validText(before, 4, 600)) continue;
    result = result.filter((p) => p.time !== o.time || p.before !== before);
    if (before !== to)
      result.unshift({
        before,
        after: to,
        time: o.time,
        updatedAt: Date.now(),
      });
  }
  if (result !== prior) c.editPairs = result.slice(0, 50);
  o.stamp = stamp(value);
  recent.set(c, { text: value, stamp: o.stamp });
}
function grams(s: string) {
  const a = Array.from(s.replace(/\s/g, ""));
  return new Set(a.slice(1).map((c, i) => a[i] + c));
}
export function rankPairs(rows: EditPair[], query: string) {
  const ref = grams(query),
    seen = new Set<string>();
  return rows
    .filter((p) => {
      const key = JSON.stringify([p.before, p.after]);
      if (seen.has(key) || p.before === query || p.after === query)
        return false;
      seen.add(key);
      return true;
    })
    .map((p) => {
      const before = grams(p.before),
        after = grams(p.after);
      let matching = 0,
        changed = 0,
        edited = 0;
      for (const word of before) {
        if (!after.has(word)) edited++;
        if (ref.has(word)) {
          matching++;
          if (!after.has(word)) changed++;
        }
      }
      const score =
        (matching / Math.sqrt(Math.max(1, before.size)) +
          (2 * changed) / Math.sqrt(Math.max(1, edited))) /
        Math.sqrt(Math.max(1, ref.size));
      return { p, score };
    })
    .sort((a, b) => b.score - a.score || b.p.updatedAt - a.p.updatedAt)
    .map((x) => x.p);
}
export function sampleOptions(
  owner: Book,
  books: Book[],
  resources: WritingResource[],
) {
  const options: {
    value: string;
    title: string;
    book?: Book;
    material?: WritingResource;
  }[] = [];
  const keys = counts(books.map((b) => b.sampleKey ?? ""));
  for (const b of books)
    if (
      b !== owner &&
      !b.studySource &&
      b.sampleKey &&
      keys.get(b.sampleKey) === 1 &&
      b.chapters.some(
        (c) => c.authorPassage || (b.learnEdits && c.editPairs?.length),
      )
    )
      options.push({
        value: "book/" + b.sampleKey,
        title: "我的《" + b.name + "》",
        book: b,
      });
  const category = owner.profile?.category;
  for (const m of resources)
    if (
      category &&
      m.kind === "style" &&
      m.enabled &&
      m.status === "recommended" &&
      m.scope === "public" &&
      m.source.rights !== "link_only" &&
      m.content &&
      m.tags.includes(category) &&
      canRecommendResource(m)
    )
      options.push({
        value: "resource/" + m.id,
        title: "同类范文《" + m.title + "》",
        material: m,
      });
  return options;
}
export function personalPassages(owner: Book, stamp: Stamp) {
  const result: string[] = [];
  for (const c of owner.chapters) {
    const passage = c.authorPassage;
    if (
      passage &&
      c.body.includes(passage.text) &&
      stamp(c.body) === passage.stamp
    )
      result.push(passage.text);
    if (result.length === 3) break;
  }
  return result;
}
