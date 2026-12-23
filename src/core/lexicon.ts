// Word list and categories from the reference implementation 819f83e, src/storage/local-sensitive-words.ts.
import type { Library } from "./library.ts";

export const SENSITIVE_TYPE_LABELS: Record<number, string> = {
  1: "涉政敏感",
  2: "色情低俗",
  3: "暴力血腥",
  4: "赌毒违禁",
  5: "辱骂脏话",
};

export const builtinWords: { word: string; type: number }[] = [
  // 色情低俗：露骨性描写用词（网文平台机审红线）
  { word: "做爱", type: 2 },
  { word: "性交", type: 2 },
  { word: "交媾", type: 2 },
  { word: "轮奸", type: 2 },
  { word: "强奸", type: 2 },
  { word: "奸淫", type: 2 },
  { word: "嫖娼", type: 2 },
  { word: "卖淫", type: 2 },
  { word: "援交", type: 2 },
  { word: "一夜情", type: 2 },
  { word: "自慰", type: 2 },
  { word: "手淫", type: 2 },
  { word: "春药", type: 2 },
  { word: "催情药", type: 2 },
  { word: "迷奸", type: 2 },
  { word: "兽交", type: 2 },
  { word: "乱伦", type: 2 },
  { word: "幼女", type: 2 },
  { word: "恋童", type: 2 },
  { word: "裸聊", type: 2 },
  { word: "色情片", type: 2 },
  { word: "黄片", type: 2 },
  { word: "AV女优", type: 2 },
  { word: "援助交际", type: 2 },
  // 暴力血腥：极端细节描写词（过度血腥是平台重点整治项）
  { word: "碎尸", type: 3 },
  { word: "分尸", type: 3 },
  { word: "肢解", type: 3 },
  { word: "开膛破肚", type: 3 },
  { word: "虐杀", type: 3 },
  { word: "虐尸", type: 3 },
  { word: "奸杀", type: 3 },
  { word: "轮暴", type: 3 },
  { word: "灭门惨案", type: 3 },
  { word: "自杀教程", type: 3 },
  { word: "教你自杀", type: 3 },
  // 赌毒违禁：现实毒品/赌博引流/枪爆（虚构剧情一般不用这些现实词）
  { word: "海洛因", type: 4 },
  { word: "冰毒", type: 4 },
  { word: "摇头丸", type: 4 },
  { word: "大麻", type: 4 },
  { word: "可卡因", type: 4 },
  { word: "吗啡", type: 4 },
  { word: "K粉", type: 4 },
  { word: "氯胺酮", type: 4 },
  { word: "罂粟壳", type: 4 },
  { word: "制毒", type: 4 },
  { word: "贩毒", type: 4 },
  { word: "吸毒", type: 4 },
  { word: "毒品交易", type: 4 },
  { word: "开设赌场", type: 4 },
  { word: "网络赌博", type: 4 },
  { word: "赌博网站", type: 4 },
  { word: "线上投注", type: 4 },
  { word: "博彩平台", type: 4 },
  { word: "六合彩", type: 4 },
  { word: "时时彩", type: 4 },
  { word: "私彩", type: 4 },
  { word: "洗码", type: 4 },
  { word: "军火交易", type: 4 },
  { word: "买卖枪支", type: 4 },
  { word: "自制炸药", type: 4 },
  { word: "炸弹制作", type: 4 },
  { word: "雷管", type: 4 },
  // 辱骂脏话：常见极端辱骂（对话里偶发脏话平台通常也会拦）
  { word: "操你妈", type: 5 },
  { word: "草你妈", type: 5 },
  { word: "日你妈", type: 5 },
  { word: "你妈死了", type: 5 },
  { word: "狗杂种", type: 5 },
  { word: "贱货", type: 5 },
  { word: "婊子", type: 5 },
  { word: "妓女", type: 5 },
  { word: "傻逼", type: 5 },
  { word: "煞笔", type: 5 },
  { word: "沙比", type: 5 },
  { word: "妈了个逼", type: 5 },
  { word: "狗娘养的", type: 5 },
];

export type Lexicon = Pick<
  Library["preferences"],
  "terms" | "termTypes" | "disabledTerms"
> & { quotedTerms?: boolean };

// The old bulk input treats whitespace, commas and 、 as delimiters. Only
// opt into quoting after the user adds a literal phrase. Existing quotes
// in older libraries remain ordinary characters until then.
const separator = /[\s,，、]/u;
export function customWords(text: string, quoted = false) {
  if (!quoted) return [...new Set(text.split(/[\s,，、]+/u).filter(Boolean))];
  const words = new Set<string>();
  const tokens = /"(?:[^"\\]|\\.)*"(?=$|[\s,，、])|[^\s,，、]+/gu;
  for (const [token] of text.matchAll(tokens)) {
    let word = token;
    if (token.startsWith('"') && token.endsWith('"')) {
      try {
        word = JSON.parse(token);
      } catch {
        /* Preserve literal bulk input. */
      }
    }
    if (word.trim() && !/[\r\n]/.test(word)) words.add(word);
  }
  return [...words];
}
export const lexiconWords = (p: Lexicon) => customWords(p.terms, p.quotedTerms);
function writeWords(p: Lexicon, words: string[]) {
  p.quotedTerms = words.some((word) => separator.test(word));
  p.terms = words
    .map((word) =>
      p.quotedTerms && (separator.test(word) || word.startsWith('"'))
        ? JSON.stringify(word)
        : word,
    )
    .join(" ");
}
export function removeTerm(p: Lexicon, word: string) {
  const words = lexiconWords(p);
  if (!words.includes(word)) return;
  writeWords(
    p,
    words.filter((entry) => entry !== word),
  );
  p.termTypes = Object.fromEntries(
    Object.entries(p.termTypes).filter(([key]) => key !== word),
  );
}
export function effectiveTerms(p: Lexicon) {
  return [...effectiveEntries(p).keys()];
}
export function toggleBuiltin(p: Lexicon, word: string) {
  if (!builtinWords.some((entry) => entry.word === word)) return;
  p.disabledTerms = p.disabledTerms.includes(word)
    ? p.disabledTerms.filter((w) => w !== word)
    : [...p.disabledTerms, word];
}
export function addTerm(p: Lexicon, raw: string, type: number) {
  const word = raw.trim();
  if (word.length < 2 || word.length > 20 || /[\r\n]/.test(word))
    return "请输入 2 至 20 字的单个词条";
  if (!Number.isInteger(type) || type < 1 || type > 5) return "请选择词条分类";
  if (builtinWords.some((x) => x.word === word)) {
    if (!p.disabledTerms.includes(word)) return "该词已在内置词库";
    toggleBuiltin(p, word);
    return "已恢复内置词";
  }
  const current = lexiconWords(p);
  if (current.includes(word)) return "该词已在自定义词库";
  writeWords(p, [...current, word]);
  p.termTypes = { ...p.termTypes, [word]: type };
  return "已添加自定义词";
}
export function updateTerms(p: Lexicon, value: string) {
  const keep = new Set(customWords(value, p.quotedTerms));
  p.terms = value;
  p.termTypes = Object.fromEntries(
    Object.entries(p.termTypes).filter(([word]) => keep.has(word)),
  );
}

function effectiveEntries(p: Lexicon) {
  const entries = new Map(builtinWords.map(({ word, type }) => [word, type]));
  for (const word of lexiconWords(p)) {
    const own = Object.hasOwn(p.termTypes, word);
    entries.set(word, own ? p.termTypes[word] : (entries.get(word) ?? 0));
  }
  for (const word of p.disabledTerms) entries.delete(word);
  return entries;
}

export type SensitiveRange = { start: number; end: number; word: string };
export type SensitiveMatch = {
  word: string;
  type: number;
  typeLabel: string;
  count: number;
  first: number;
  line: number;
};
function ordered(a: SensitiveRange, b: SensitiveRange) {
  return a.start - b.start || b.end - a.end;
}

// The source extension decorates every substring, including overlapping ones.
// The status report below counts non-overlapping uses of each individual term.
// Coordinates refer to the original body in UTF-16, before rich node mapping.
export function sensitiveRanges(
  text: string,
  prefs: Lexicon,
  limit = Infinity,
): SensitiveRange[] {
  if (!text || !(limit >= 1)) return [];
  const pending: SensitiveRange[] = [],
    found: SensitiveRange[] = [];
  function add(word: string, from: number) {
    const start = text.indexOf(word, from);
    if (start < 0) return;
    const next = { start, end: start + word.length, word };
    // One head per matching term, smallest offset last. A render limit
    // therefore bounds memory even for chapters with repeated characters.
    let lo = 0,
      hi = pending.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (ordered(pending[mid], next) < 0) hi = mid;
      else lo = mid + 1;
    }
    pending.splice(lo, 0, next);
  }
  for (const word of effectiveEntries(prefs).keys()) add(word, 0);
  while (pending.length && found.length < Math.floor(limit)) {
    const range = pending.pop()!;
    found.push(range);
    add(range.word, range.start + 1);
  }
  return found;
}

export function scanSensitiveText(text: string, prefs: Lexicon) {
  const matches: SensitiveMatch[] = [];
  let total = 0;
  if (text) {
    for (const [word, type] of effectiveEntries(prefs)) {
      const first = text.indexOf(word);
      if (first < 0) continue;
      let count = 0;
      for (let at = first; at !== -1; at = text.indexOf(word, at + word.length))
        count++;
      total += count;
      matches.push({
        word,
        type,
        typeLabel: SENSITIVE_TYPE_LABELS[type] || "其他",
        count,
        first,
        line: 1,
      });
    }
    let line = 1,
      newline = text.indexOf("\n");
    for (const item of matches.sort((a, b) => a.first - b.first)) {
      while (newline !== -1 && newline < item.first) {
        line++;
        newline = text.indexOf("\n", newline + 1);
      }
      item.line = line;
    }
    matches.sort((a, b) => b.count - a.count || a.word.localeCompare(b.word));
  }
  return {
    hasSensitive: total > 0,
    total,
    matches,
    words: matches.map((m) => m.word),
  };
}

// Locate one counted occurrence without storing every hit in a large chapter.
// Simultaneous matches visit the longest term first, then wrap at either end.
export function adjacentSensitive(
  text: string,
  matches: SensitiveMatch[],
  from: SensitiveRange | null,
  direction: 1 | -1,
): SensitiveRange | null {
  let next: SensitiveRange | null = null,
    wrap: SensitiveRange | null = null;
  for (const { word, first } of matches) {
    if (!word || first < 0 || !text.startsWith(word, first)) continue;
    for (
      let start = first;
      start !== -1;
      start = text.indexOf(word, start + word.length)
    ) {
      const hit = { word, start, end: start + word.length };
      if (!wrap || direction * ordered(hit, wrap) < 0) wrap = hit;
      if (!from || direction * ordered(hit, from) > 0) {
        if (!next || direction * ordered(hit, next) < 0) next = hit;
        if (direction === 1) break;
      }
    }
  }
  return next ?? wrap;
}

// Paint the union of overlapping matches in one text leaf. A long run like
// 潮潮潮... stays one underline without allocating a decoration for each pair.
export function sensitiveSpans(text: string, words: readonly string[]) {
  let ends: Uint32Array | undefined;
  for (const word of words) {
    if (!word) continue;
    for (
      let at = text.indexOf(word);
      at !== -1;
      at = text.indexOf(word, at + 1)
    ) {
      ends ??= new Uint32Array(text.length);
      ends[at] = Math.max(ends[at], at + word.length);
    }
  }
  const spans: { start: number; end: number }[] = [];
  if (ends)
    for (let start = 0; start < ends.length; ) {
      let end = ends[start];
      if (!end) {
        start++;
        continue;
      }
      for (let at = start + 1; at <= end && at < ends.length; at++)
        end = Math.max(end, ends[at]);
      spans.push({ start, end });
      start = end;
    }
  return spans;
}
