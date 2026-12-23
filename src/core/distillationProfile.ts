// The reference implementation 2.1.3 compileProfile and normalizeBook (AGPL-3.0).
import {
  label,
  list,
  num,
  row,
  type Card,
  type Row,
  type Sample,
  type Source,
} from "./distillationSource.ts";
import {
  fingerprint,
  leaks,
  type StyleCard,
  type TabooCount,
  type compareTaboos,
  type reviseCards,
} from "./distillationReview.ts";
import { styleProfile } from "./styleExamples.ts";
import { validSkill, type Skill } from "./skills.ts";

export function namesIn(cards: Card[]) {
  return [
    ...new Set(
      cards.flatMap((c) =>
        c.characters
          .filter(
            (x) =>
              x.name.length >= 2 &&
              !/[与和及、，,/／]/.test(x.name) &&
              !(x.role && (x.role.includes(x.name) || x.name.includes(x.role))),
          )
          .map((x) => x.name),
      ),
    ),
  ];
}
export function normalizeBook(
  data: Row,
  names: string[],
  chapters: Set<number>,
) {
  const pitch = label(data.pitch, 200),
    protagonist = label(data.protagonist, 300);
  if (!pitch && !protagonist) throw Error("书级归纳缺少核心梗或主角描述");
  const raw = row(data.rules);
  const methods = [
    "appeal",
    "protagonist",
    "power",
    "humor",
    "unit",
    "foreshadow",
    "hooks",
    "pacing",
    "reveals",
  ];
  const rule = (value: unknown) => {
    const text = label(value);
    return leaks(text, names) ? "" : text;
  };
  const rules = {
    ...Object.fromEntries(methods.map((key) => [key, rule(raw[key])])),
    opening: Array.isArray(raw.opening)
      ? raw.opening.slice(0, 3).map(rule).filter(Boolean)
      : [],
  };
  const chapter = (v: unknown) => (chapters.has(num(v)) ? num(v) : 0);
  return {
    title: label(data.title, 80),
    style: label(rule(data.style), 40),
    pitch,
    protagonist,
    promise: label(data.promise, 300),
    power: label(data.power, 300),
    cast: list(data.cast, 12)
      .map((x) => ({
        role: label(x.role, 40),
        name: label(x.name, 40),
        note: label(x.note, 80),
      }))
      .filter((x) => x.role || x.name),
    openingPlan: list(data.openingPlan, 3)
      .map((x) => ({ chapter: chapter(x.chapter), job: label(x.job, 90) }))
      .filter((x) => x.chapter && x.job),
    units: list(data.units, 12)
      .map((x) => ({
        chapters: label(x.chapters, 40),
        event: label(x.event, 100),
        note: label(x.note, 120),
      }))
      .filter((x) => x.event),
    foreshadow: list(data.foreshadow, 15)
      .map((x) => ({
        item: label(x.item, 100),
        plant: chapter(x.plant),
        payoff: chapter(x.payoff),
        how: label(x.how, 100),
      }))
      .filter((x) => x.item && x.plant),
    hooks: label(data.hooks, 300),
    pacing: label(data.pacing, 300),
    reveals: label(data.reveals, 300),
    rules,
    narrative: Array.isArray(data.narrative)
      ? data.narrative
          .slice(0, 8)
          .map((x) => label(x))
          .filter(Boolean)
      : [],
  };
}
export type Book = ReturnType<typeof normalizeBook>;
export type Calibration = ReturnType<typeof reviseCards> & {
  chapterNos: number[];
  tabooDiff: ReturnType<typeof compareTaboos>;
};
export function compileProfile(
  source: Source,
  book: Book,
  cards: Card[],
  samples: (Sample & { id: string })[],
  styleCards: StyleCard[],
  counts: TabooCount[],
  calibration: Calibration | null,
): Skill {
  const { scope, skillName, title, projectId } = source;
  const origin = {
    type: "reference",
    projectId,
    title,
    scope,
    chapters: source.chapters.map((c) => ({
      chapterId: c.id,
      no: c.no,
      title: c.title,
    })),
    calibration: source.reserve.map((c) => c.no),
  };
  const styles = styleCards.map(
    (c) =>
      "【" +
      c.dimension +
      "】" +
      [c.observation, c.use, c.boundary].filter(Boolean).join("。"),
  );
  const taboos = counts
    .filter((c) => c.seen || c.contexts)
    .concat(counts.filter((c) => !c.seen && !c.contexts))
    .slice(0, 10)
    .map((t) => ({ ...t, examples: t.examples.slice(0, 3) }));
  const profile = {
    version: 5,
    source: origin,
    samples,
    sceneKinds: [...new Set(samples.map((s) => s.scene))],
    cards: styleCards,
    taboos,
    calibration: calibration
      ? {
          chapterNos: calibration.chapterNos,
          changed: calibration.verdicts.filter((v) => v.verdict === "revise")
            .length,
          dropped: calibration.verdicts.filter((v) => v.verdict === "drop")
            .length,
        }
      : null,
    sourceNames: namesIn(cards),
    examples: [],
  };
  const evidence = {
    version: 1,
    source: origin,
    cards: styleCards.map(({ id, dimension, evidence }) => ({
      id,
      dimension,
      evidence,
    })),
    taboos: counts,
    calibration,
    fingerprint: fingerprint(source.chapters),
  };
  const avg = (key: "chars" | "dialogueRatio") =>
    Math.round(cards.reduce((n, c) => n + c.stats[key], 0) / cards.length);
  const hooks = new Map<string, number>();
  for (const c of cards)
    hooks.set(c.ending.kind, (hooks.get(c.ending.kind) ?? 0) + 1);
  const structure = {
    version: 3,
    source: origin,
    book,
    cards,
    hooks: Object.fromEntries(hooks),
    beats: cards.map((c) => ({
      chapter: c.chapterNo,
      strength: Math.max(0, ...c.beats.map((b) => b.strength)),
      kinds: [...new Set(c.beats.map((b) => b.kind))],
    })),
    averages: { chars: avg("chars"), dialogueRatio: avg("dialogueRatio") },
    samples: samples.map((s) => s.id),
  };
  const citation = "《" + title + "》" + scope;
  const docs = {
    "examples.json": JSON.stringify(profile),
    "evidence.json": JSON.stringify(evidence),
    "structure.json": JSON.stringify(structure),
    "samples.md": [
      "# " + citation + " 样本",
      ...samples.map(
        (s) =>
          "## " +
          s.id +
          " " +
          s.scene +
          " · 第" +
          s.chapterNo +
          "章《" +
          s.chapterTitle +
          "》第 " +
          s.startPara +
          "–" +
          s.endPara +
          " 段\n" +
          s.text,
      ),
    ].join("\n\n"),
    "avoid.md": [
      "# 写作注意事项",
      "统计只反映所选章节。未出现的写法也可能出现在其他章节。",
      ...counts.map(
        (t) =>
          "- " +
          t.name +
          " · " +
          (t.method === "program"
            ? "共 " +
              t.hits +
              " 处，每千字 " +
              t.per1k +
              " 处，分布在 " +
              t.chapters +
              " 章"
            : "样本判读") +
          (t.contexts ? " · " + t.contexts : ""),
      ),
    ].join("\n"),
    "book-analysis.md": [
      "# " + citation + " 分析",
      book.pitch,
      book.promise,
      book.protagonist,
      book.power,
      book.hooks,
      book.pacing,
      book.reveals,
      "## 章卡",
      ...cards.map(
        (c) =>
          "- 第" +
          c.chapterNo +
          "章《" +
          c.chapterTitle +
          "》 " +
          c.summary +
          " · " +
          c.ending.kind,
      ),
    ]
      .filter(Boolean)
      .join("\n"),
  };
  const methods = Object.values(book.rules).flat().filter(Boolean);
  const result: Skill = {
    name: skillName,
    enabled: true,
    summary: label(
      "参考" +
        citation +
        "的" +
        (book.style || "叙述方式") +
        "，用于续写、改稿与开篇规划。",
      300,
    ),
    body: [
      "## 怎么用",
      "参考" +
        citation +
        "，只借鉴写法。优先遵从作者要求及当前作品事实，避免照搬人物、事件和原句。",
      "写新章或改稿时用 read_style_examples 按技能名和场景取样，结合原文段落核对讲法。",
      "## 写法与证据",
      ...styles,
      styles.length
        ? "逐字引文和段号见 references/evidence.json。"
        : "没有通过引文核验的讲法卡，请直接阅读样本。",
      "## 结构与节奏",
      ...methods,
      "样本章均 " +
        avg("chars") +
        " 字。开篇和排纲可参考 references/structure.json。",
      "references/samples.md 内有 " +
        samples.length +
        " 段连续原文，写作注意事项见 references/avoid.md。",
      calibration
        ? "另留第 " +
          calibration.chapterNos.join("、") +
          " 章核对，得到 " +
          calibration.verdicts.length +
          " 条讲法结论。"
        : "未另留校准章节。",
    ].join("\n"),
    files: Object.entries(docs).map(([path, content]) => ({
      path: "references/" + path,
      content,
    })),
  };
  if (!validSkill(result))
    throw Error("技能文件超过大小限制或格式无效，请缩小章节范围");
  styleProfile(result.files!);
  return result;
}
