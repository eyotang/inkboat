// Adapted from the reference implementation 2.1.3 style-cards.ts, style-taboos.ts and style-fingerprint.ts (AGPL-3.0).
import {
  row,
  list,
  num,
  label,
  dialogue,
  type Chapter,
  type Row,
  type Sample,
} from "./distillationSource.ts";

type Evidence = { chapterNo: number; para: number; quote: string };
const clean = (v: string) => v.replace(/\s+/g, "");
export const leaks = (text: string, names: string[]) =>
  names.some((name) => text.includes(name));
// Only match text shown to the model, never an unselected chapter. Keep the
// source spelling and paragraph number, including when punctuation spans lines.
function locate(
  samples: Sample[],
  text: string,
  no?: number,
): Evidence | undefined {
  const needle = clean(text);
  if (needle.length < 4) return;
  for (const sample of samples) {
    if (no !== undefined && sample.chapterNo !== no) continue;
    const lines = sample.text.split("\n");
    for (let i = 0; i < lines.length; i++) {
      const line = lines.slice(i, i + 2).join("\n");
      const first = clean(line).indexOf(needle);
      if (first < 0 || first >= clean(lines[i]).length) continue;
      const offsets: number[] = [];
      for (let j = 0; j < line.length; j++)
        if (!/\s/.test(line[j])) offsets.push(j);
      return {
        chapterNo: sample.chapterNo,
        para: sample.startPara + i,
        quote: line.slice(
          offsets[first],
          offsets[first + needle.length - 1] + 1,
        ),
      };
    }
  }
}
export function verifiedCards(
  data: Row,
  samples: Sample[],
  names: string[],
  dimensions: string[],
  chapterCount: number,
  previous: { evidence: Evidence[] }[] = [],
) {
  if (!Array.isArray(data.cards)) throw Error("讲法卡格式无效");
  // Later batches see the accepted quotes, not the rest of earlier passages.
  // Retain their original paragraph locations and exact source spelling.
  const prior = previous.flatMap((c) => c.evidence);
  const kept = [];
  for (const c of list(data.cards, 32)) {
    const dimension = label(c.dimension, 40).replace(/^【|】$/g, ""),
      observation = label(c.observation, 120),
      use = label(c.use, 100),
      boundary = label(c.boundary, 80);
    if (
      !observation ||
      !use ||
      !dimensions.includes(dimension) ||
      leaks([observation, use, boundary].join("\n"), names)
    )
      continue;
    if (!Array.isArray(c.evidence) || c.evidence.length > 12) continue;
    const quotes = c.evidence.map((item) => {
      const raw = row(item).quote;
      if (typeof raw !== "string") return;
      const quote = raw.trim().replace(/\s+/g, " ");
      if (!quote || quote.length > 120) return;
      const no = num(row(item).chapter ?? row(item).chapterNo);
      return (
        prior.find(
          (e) => e.chapterNo === no && clean(e.quote) === clean(quote),
        ) ?? locate(samples, quote, no)
      );
    });
    const evidence = quotes.filter((e): e is Evidence => !!e);
    if (
      evidence.length !== quotes.length ||
      new Set(evidence.map((e) => e.chapterNo)).size < Math.min(2, chapterCount)
    )
      continue;
    kept.push({
      id: "k" + (kept.length + 1),
      dimension,
      observation,
      use,
      boundary,
      evidence,
    });
    if (kept.length === 8) break;
  }
  return kept;
}
export type StyleCard = ReturnType<typeof verifiedCards>[number];
export function styleCardLine(card: StyleCard) {
  const quotes = card.evidence
    .map((e) => "第" + e.chapterNo + "章「" + e.quote + "」")
    .join("、");
  return (
    "【" +
    card.dimension +
    "】" +
    card.observation +
    "。证据：" +
    quotes +
    "。用法：" +
    card.use +
    "。" +
    (card.boundary ? "边界：" + card.boundary + "。" : "")
  );
}
export function reviseCards(data: Row, cards: StyleCard[], names: string[]) {
  const items = judgments(data);
  const verdicts: { id: string; verdict: string; reason: string }[] = [];
  const after = cards.flatMap((c) => {
    const item = items.get(c.id);
    if (!item || !["keep", "revise", "drop"].includes(String(item.verdict)))
      return [c];
    let next = c;
    if (item.verdict === "revise") {
      const edit = row(item.card);
      const observation = label(edit.observation, 120) || c.observation,
        use = label(edit.use, 100) || c.use;
      const boundary =
        typeof edit.boundary === "string"
          ? label(edit.boundary, 80)
          : c.boundary;
      if (leaks([observation, use, boundary].join("\n"), names)) return [c];
      next = { ...c, observation, use, boundary };
    }
    verdicts.push({
      id: c.id,
      verdict: String(item.verdict),
      reason: label(item.reason),
    });
    return item.verdict === "drop" ? [] : [next];
  });
  return { cardsBefore: cards, cardsAfter: after, verdicts };
}
export function judgments(data: Row) {
  if (!Array.isArray(data.items)) throw Error("请核对蒸馏判读列表");
  return new Map(
    list(data.items, 100).map((item) => [label(item.id, 20), item]),
  );
}

type Taboo = {
  id: string;
  name: string;
  method: "program" | "read";
  note: string;
  patterns: RegExp[];
  tail: boolean;
};
type Count = {
  id: string;
  name: string;
  note: string;
  method: string;
  hits: number;
  chapters: number;
  per1k: number;
  seen: boolean;
  contexts: string;
  examples: Evidence[];
};
const cells = (value: string) =>
  value
    .split("\n")
    .map((s) => s.trim())
    .filter((s) => s && !s.startsWith("#"))
    .map((s) => s.split("｜").map((x) => x.trim()));
export function tabooRules(text: string, defaults: string) {
  // The editable catalog supplies literal words. Only the bundled regular
  // expressions are accepted, so edits cannot stall the writing thread.
  const builtin = new Set(cells(defaults).map((x) => x[1]));
  const rules: Taboo[] = [];
  for (const [name, form, kind, note = ""] of cells(text)) {
    if (!name || !kind) continue;
    const method = kind.startsWith("读") ? "read" : "program";
    const sources: string[] = [];
    if (method === "program") {
      if (form.startsWith("re:")) {
        if (!builtin.has(form))
          throw Error("禁忌表中的自定义正则不受支持，请使用顿号分隔的词语");
        sources.push(...form.split(/[;；]\s*(?=re:)/).map((s) => s.slice(3)));
      } else
        sources.push(
          ...form
            .split("、")
            .map((s) => s.trim())
            .filter(Boolean)
            .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
        );
      if (!sources.length) continue;
    }
    if (rules.length >= 80 || sources.length > 80 || form.length > 1000)
      throw Error("禁忌表条目或单项检索内容过多");
    rules.push({
      id: "t" + (rules.length + 1),
      name: label(name, 60),
      note: label(note),
      method,
      patterns: sources.map((s) => new RegExp(s, "gu")),
      tail: kind.includes("章尾"),
    });
  }
  return rules;
}
export function countTaboos(chapters: Chapter[], rules: Taboo[]): Count[] {
  let chars = 0;
  for (const c of chapters)
    for (const line of c.lines) chars += clean(line).length;
  return rules
    .filter((r) => r.method === "program")
    .map(({ id, name, note, method, patterns, tail }) => {
      const examples: Evidence[] = [];
      let hits = 0,
        spread = 0;
      for (const c of chapters) {
        const start = hits;
        for (
          let i = tail ? Math.max(0, c.lines.length - 3) : 0;
          i < c.lines.length;
          i++
        ) {
          const line = c.lines[i];
          for (const pattern of patterns) {
            pattern.lastIndex = 0;
            let match;
            while ((match = pattern.exec(line))) {
              hits++;
              if (examples.length < 5)
                examples.push({
                  chapterNo: c.no,
                  para: i + 1,
                  quote: line
                    .slice(
                      Math.max(match.index - 20, 0),
                      match.index + match[0].length + 20,
                    )
                    .replace(/^[\udc00-\udfff]|[\ud800-\udbff]$/g, ""),
                });
            }
          }
        }
        if (hits > start) spread++;
      }
      return {
        id,
        name,
        note,
        method,
        hits,
        chapters: spread,
        per1k: chars ? Math.round((hits * 100000) / chars) / 100 : 0,
        seen: hits > 0,
        contexts: "",
        examples,
      };
    });
}
export function readTaboos(
  rules: Taboo[],
  items: Map<string, Row>,
  samples: Sample[],
): Count[] {
  return rules
    .filter((r) => r.method === "read")
    .map(({ id, name, note, method }) => {
      const item = items.get(id);
      const quote =
        item?.seen === true
          ? locate(samples, label(item.quote, 80))
          : undefined;
      const hits = quote ? 1 : 0;
      return {
        id,
        name,
        note,
        method,
        seen: !!quote,
        hits,
        chapters: hits,
        per1k: 0,
        examples: quote ? [quote] : [],
        contexts: quote
          ? "已核对样本原句"
          : item?.seen === false
            ? "样本未见"
            : "未获可核对的判断",
      };
    });
}
export function compareTaboos(counts: Count[], reserve: Count[]) {
  return counts.flatMap((entry) => {
    const other = reserve.find((x) => x.id === entry.id);
    if (!other?.seen) return [];
    const note = !entry.seen
      ? "提炼范围内未见，校准集出现 " + other.hits + " 处"
      : other.per1k > entry.per1k * 3 || entry.per1k > other.per1k * 3
        ? "校准集频率与提炼范围相差三倍以上"
        : "";
    if (!note) return [];
    return [
      {
        id: entry.id,
        name: entry.name,
        rangePer1k: entry.per1k,
        calibrationPer1k: other.per1k,
        note,
      },
    ];
  });
}
export type TabooCount = Count;
const ratio = (part: number, total: number) =>
  total ? Math.round((100 * part) / total) : 0;
export function fingerprint(chapters: Chapter[]) {
  let chars = 0,
    paragraphs = 0,
    sentences = 0,
    short = 0,
    long = 0,
    single = 0,
    shortEnd = 0,
    spoken = 0,
    sum = 0,
    squares = 0;
  const markers = {
    commaPer1k: /，/g,
    exclamationPer1k: /[！!]/g,
    questionPer1k: /[？?]/g,
    ellipsisPer1k: /……?/g,
    dashPer1k: /——?/g,
    metaphorPer1k: /像|仿佛|如同|宛如|犹如|好似|似的|一般|般的/g,
    dePer100: /的/g,
  };
  const counts: Record<string, number> = {};
  for (const c of chapters)
    for (const line of c.lines) {
      const text = clean(line);
      chars += text.length;
      paragraphs++;
      if (dialogue(line)) spoken += text.length;
      const lengths = line
        .split(/(?<=[。！？!?；;…])\s*/)
        .map((x) => x.trim().length)
        .filter(Boolean);
      if (lengths.length === 1) single++;
      if ((lengths.at(-1) ?? 0) <= 8) shortEnd++;
      for (const n of lengths) {
        sentences++;
        sum += n;
        squares += n * n;
        if (n <= 8) short++;
        if (n >= 30) long++;
      }
      for (const [key, re] of Object.entries(markers))
        counts[key] = (counts[key] ?? 0) + (line.match(re)?.length ?? 0);
    }
  const mean = sum / sentences;
  return {
    sentenceMean: Math.round(mean * 10) / 10,
    sentenceCv:
      Math.round(
        (Math.sqrt(Math.max(0, squares / sentences - mean * mean)) / mean) *
          100,
      ) / 100,
    shortSentenceRatio: ratio(short, sentences),
    longSentenceRatio: ratio(long, sentences),
    paragraphMean: Math.round((chars * 10) / paragraphs) / 10,
    singleSentenceParagraphRatio: ratio(single, paragraphs),
    paragraphEndShortRatio: ratio(shortEnd, paragraphs),
    dialogueRatio: ratio(spoken, chars),
    ...Object.fromEntries(
      Object.entries(counts).map(([k, n]) => [
        k,
        Math.round((n * (k === "dePer100" ? 1000 : 10000)) / chars) / 10,
      ]),
    ),
  };
}
