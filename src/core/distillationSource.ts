// Adapted from the reference implementation 2.1.3 distillation-tasks.ts and style-cards.ts (AGPL-3.0).
import { paragraphs } from "./analysis.ts";
import type { PromptEdits } from "./prompts/catalog.ts";

export type DistillationInput = {
  title: string;
  skillName: string;
  calibration?: number;
  projectId?: number;
  promptEdits?: PromptEdits;
  chapters: { id?: number; number: number; title: string; body: string }[];
};
export type Row = Record<string, unknown>;
export const row = (value: unknown): Row =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Row)
    : {};
export const list = (value: unknown, limit = 16): Row[] =>
  Array.isArray(value) ? value.slice(0, limit).map(row) : [];
export const num = (value: unknown) =>
  Number.isSafeInteger(value) ? (value as number) : 0;
export function clip(text: string, length: number) {
  if (text.length <= length) return text;
  return text.slice(
    0,
    length - Number(/[\ud800-\udbff]/.test(text[length - 1])),
  );
}
export const label = (value: unknown, n = 160) =>
  typeof value === "string"
    ? clip(value.replace(/[\s\x00-\x1f]+/g, " ").trim(), n)
    : "";
export function stripTrailer(lines: string[]) {
  const at = lines.findIndex(
    (p, i) =>
      i >= Math.floor(lines.length * 0.6) &&
      /^[\s\-—=*~_【[（(「]*(?:作者有话说|作者的话|作者有话要说|作家的话|[pP][sS]：)/.test(
        p,
      ),
  );
  if (at < 0) return lines;
  let end = at;
  while (end && /^[\s\-—=*~_·.。]+$/.test(lines[end - 1])) end--;
  return lines.slice(0, end);
}
export function prepareSource(input: DistillationInput) {
  const { calibration = 2, skillName } = input;
  if (
    !label(input.title) ||
    !Array.isArray(input.chapters) ||
    !input.chapters.length
  )
    throw Error("请选择有正文的蒸馏范围");
  if (
    !skillName ||
    typeof skillName !== "string" ||
    skillName.length > 60 ||
    /[\s/\\\x00-\x1f]/.test(skillName)
  )
    throw Error("请使用不含空格和斜线的技能名，最多 60 字");
  if (!Number.isInteger(calibration) || calibration < 0 || calibration > 5)
    throw Error("校准章数应在 0 至 5 之间");
  const used = new Set<number>();
  const chapters = input.chapters
    .map((c) => {
      if (
        !c ||
        num(c.number) < 1 ||
        used.has(c.number) ||
        typeof c.title !== "string" ||
        typeof c.body !== "string" ||
        c.body.includes("\0")
      )
        throw Error("章节编号重复或原文无效");
      used.add(c.number);
      const lines = stripTrailer(paragraphs(c.body));
      if (!lines.length) throw Error("第" + c.number + "章没有可用正文");
      return {
        id: num(c.id) || c.number,
        no: c.number,
        title: label(c.title, 160),
        lines,
      };
    })
    .sort((a, b) => a.no - b.no);
  const held = chapters.length >= 10 ? calibration : 0;
  const reserve = chapters.splice(chapters.length - held);
  // Preserve disjoint selections. A chapter outside the selection never enters a prompt.
  const ranges: { start: number; end: number }[] = [];
  for (const c of chapters) {
    const last = ranges.at(-1);
    if (last && c.no === last.end + 1) last.end = c.no;
    else ranges.push({ start: c.no, end: c.no });
  }
  const scope = ranges
    .map(
      ({ start, end }) =>
        "第 " + start + (start === end ? "" : "—" + end) + " 章",
    )
    .join("、");
  return {
    chapters,
    reserve,
    scope: scope.length <= 120 ? scope : "所选 " + chapters.length + " 章",
    title: label(input.title, 160),
    skillName,
    projectId: num(input.projectId) || undefined,
  };
}
export type Source = ReturnType<typeof prepareSource>;
export type Chapter = Source["chapters"][number];
export type Sample = {
  scene: string;
  chapterNo: number;
  chapterTitle: string;
  startPara: number;
  endPara: number;
  text: string;
};
export type Window = {
  first: number;
  last: number;
  text: string;
  continuation: boolean;
};
// Long unbroken paragraphs keep their original paragraph number in each window.
export function splitWindows(lines: string[]): Window[] {
  const windows: Window[] = [];
  let current: Window | undefined,
    size = 0;
  lines.forEach((line, index) => {
    const no = index + 1;
    for (let offset = 0; offset < line.length; ) {
      const part = clip(line.slice(offset, offset + 12001), 12000);
      if (
        !current ||
        size + part.length > 12000 ||
        current.text.length + part.length > 42000
      ) {
        current = { first: no, last: no, text: "", continuation: offset > 0 };
        windows.push(current);
        size = 0;
      }
      current.text += (size ? "\n" : "") + "[" + no + "] " + part;
      size += part.length;
      current.last = no;
      offset += part.length;
    }
  });
  return windows;
}
export function passage(
  lines: string[],
  start: number,
  end: number,
  max = 1200,
) {
  const parts: string[] = [];
  let used = 0;
  for (let i = start - 1; i < end; i++) {
    const part = lines[i];
    if (used + part.length > max) {
      if (!parts.length) parts.push(clip(part, max));
      break;
    }
    parts.push(part);
    used += part.length + 1;
  }
  return parts.join("\n");
}
function excerpt(
  c: Chapter,
  scene: string,
  startPara: number,
  to: number,
): Sample {
  const text = passage(c.lines, startPara, to);
  return {
    scene,
    chapterNo: c.no,
    chapterTitle: c.title,
    startPara,
    endPara: startPara + text.split("\n").length - 1,
    text,
  };
}
export type Catalog = {
  scenes: string[];
  beats: string[];
  hooks: string[];
  dimensions: string[];
};
export function chapterCard(data: Row, c: Chapter, w: Window, kinds: Catalog) {
  const valid = (x: number) => x >= w.first && x <= w.last;
  const para = (x: unknown) => (valid(num(x)) ? num(x) : 0);
  const picks: Sample[] = [];
  for (const item of list(data.samples ?? data.picks, 50)) {
    const scene = label(item.scene ?? item.kind, 40),
      from = para(item.from),
      to = para(item.to);
    // A continuation cannot identify a new sample by paragraph number alone.
    if (w.continuation && from === w.first) continue;
    if (
      !from ||
      to < from ||
      !kinds.scenes.includes(scene) ||
      picks.filter((s) => s.scene === scene).length >= 2
    )
      continue;
    const sample = excerpt(c, scene, from, to);
    if (sample.text.replace(/\s/g, "").length >= 500) picks.push(sample);
  }
  const notes = (raw: unknown) =>
    list(raw, 8)
      .map((i) => ({
        item: label(i.item, 120),
        para: para(i.para),
        how: label(i.how, 100),
        carrier: label(i.carrier, 40),
      }))
      .filter((i) => i.item && i.para);
  const beats = list(data.beats, 8).flatMap((b) => {
    const from = para(b.from),
      to = para(b.to) || from,
      kind = label(b.kind, 40);
    if (!from || to < from || !kinds.beats.includes(kind)) return [];
    return [
      {
        from,
        to,
        kind,
        note: label(b.note, 120),
        strength: Math.max(1, Math.min(5, num(b.strength) || 3)),
      },
    ];
  });
  const summary = label(data.summary, 300),
    ending = row(data.ending),
    hook = label(ending.kind, 40);
  if (!summary && !beats.length && !picks.length)
    throw Error("章卡缺少摘要或可核对的段落");
  return {
    summary,
    opening: label(data.opening),
    ending: {
      kind: kinds.hooks.includes(hook) ? hook : "无钩子",
      para: para(ending.para) || w.last,
      note: label(ending.note),
    },
    beats,
    setups: notes(data.setups),
    payoffs: notes(data.payoffs),
    reveals: notes(data.reveals),
    characters: list(data.characters)
      .map((i) => ({
        name: label(i.name, 40),
        role: label(i.role, 40),
        isNew: i.isNew === true,
      }))
      .filter((i) => i.name),
    picks,
  };
}
export const dialogue = (line: string) => /["“「『]/.test(line.slice(0, 3));
export function mergeChapter(
  c: Chapter,
  parts: ReturnType<typeof chapterCard>[],
) {
  const chars = c.lines.reduce((n, l) => n + l.length, 0);
  const people = parts.flatMap((p) => p.characters);
  return {
    chapterId: c.id,
    chapterNo: c.no,
    chapterTitle: c.title,
    summary: clip(
      parts
        .map((p) => p.summary)
        .filter(Boolean)
        .join("。"),
      400,
    ),
    opening: parts[0].opening,
    ending: {
      ...parts.at(-1)!.ending,
      text: c.lines
        .at(-1)!
        .slice(-240)
        .replace(/^[\udc00-\udfff]/, ""),
    },
    beats: parts.flatMap((p) => p.beats).slice(0, 16),
    setups: parts.flatMap((p) => p.setups).slice(0, 16),
    payoffs: parts.flatMap((p) => p.payoffs).slice(0, 16),
    reveals: parts.flatMap((p) => p.reveals).slice(0, 16),
    characters: [...new Map(people.map((x) => [x.name, x])).values()].slice(
      0,
      32,
    ),
    stats: {
      chars,
      paragraphs: c.lines.length,
      dialogueRatio: Math.round(
        (100 * c.lines.reduce((n, l) => n + (dialogue(l) ? l.length : 0), 0)) /
          chars,
      ),
      shortParagraphRatio: Math.round(
        (100 * c.lines.filter((l) => l.length <= 15).length) / c.lines.length,
      ),
    },
  };
}
export type Card = ReturnType<typeof mergeChapter>;
export function sourceSamples(
  picks: Sample[],
  scenes: string[],
  chapters: Chapter[],
) {
  const chosen: Sample[] = [];
  const used = (no: number, start: number, end: number) =>
    chosen.some(
      (s) => s.chapterNo === no && s.startPara <= end && s.endPara >= start,
    );
  const available = (p: Sample) =>
    !used(p.chapterNo, p.startPara, p.endPara) &&
    !chosen.some((s) => s.text === p.text);
  for (let i = 0; i < 5 && chosen.length < 5; i++) {
    const before = chosen.length;
    for (const scene of scenes) {
      const pool = picks.filter((p) => p.scene === scene && available(p));
      const next =
        pool.find((p) => !chosen.some((s) => s.chapterNo === p.chapterNo)) ??
        pool[0];
      if (next) chosen.push(next);
      if (chosen.length === 5) break;
    }
    if (chosen.length === before) break;
  }
  for (const c of chapters) {
    if (chosen.length >= 3) break;
    for (let from = 1; from <= c.lines.length && chosen.length < 3; ) {
      if (used(c.no, from, from)) {
        from++;
        continue;
      }
      let to = from - 1,
        size = 0;
      while (size < 500 && to < c.lines.length && !used(c.no, to + 1, to + 1))
        size += c.lines[to++].length;
      const sample = excerpt(c, "原文", from, to);
      if (
        (size >= 500 ||
          (!chosen.length && from === 1 && to === c.lines.length)) &&
        available(sample)
      )
        chosen.push(sample);
      from = sample.endPara + 1;
    }
  }
  return chosen
    .sort((a, b) => a.chapterNo - b.chapterNo || a.startPara - b.startPara)
    .map((p, i) => ({ ...p, id: "s" + (i + 1) }));
}
