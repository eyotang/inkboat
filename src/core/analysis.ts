// These fields mirror the reference implementation's chapter analysis and book report.
// Model output and backup files go through the same parser before display.
type ObjectRow = Record<string, unknown>;
function check(value: unknown, field: string): asserts value {
  if (!value) throw Error("拆解字段无效 · " + field);
}
function object(x: unknown): ObjectRow {
  check(x && typeof x === "object" && !Array.isArray(x), "对象");
  return x as ObjectRow;
}
function text(x: unknown, required = false) {
  if (x == null && !required) return "";
  check(typeof x === "string" && (!required || x.trim()), "文字");
  return x.trim();
}
function list(value: unknown): unknown[] {
  if (value == null) return [];
  check(Array.isArray(value), "列表");
  return value;
}
function integer(x: unknown, limit: number, name: string) {
  check(
    typeof x === "number" && Number.isSafeInteger(x) && x >= 1 && x <= limit,
    name,
  );
  return x;
}
function strings(x: unknown) {
  return list(x).map((v) => text(v, true));
}
export function paragraphs(body: string) {
  return body
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}
export function parseChapter(value: unknown, lines: number, links?: unknown) {
  const v = object(value);
  const ids = new Set<number>();
  const references = new Map<number, number[]>();
  if (links !== undefined) {
    const map = list(links);
    check(map.length === lines, "段落数");
    map.forEach((id, i) => {
      if (id == null) return;
      const n = integer(id, Number.MAX_SAFE_INTEGER, "段落节点");
      const refs = references.get(n) ?? [];
      refs.push(i + 1);
      references.set(n, refs);
    });
  }
  const outline = list(v.outline).map((entry, i) => {
    const o = object(entry),
      id = integer(o.id ?? i + 1, Number.MAX_SAFE_INTEGER, "节点编号");
    check(!ids.has(id), "节点重复");
    ids.add(id);
    const refs = references.get(id);
    const range =
      typeof o.range === "string" ? /^(\d+)-(\d+)段$/.exec(o.range) : null;
    const start = o.startPara ?? (range ? Number(range[1]) : refs?.[0]),
      end =
        o.endPara ??
        (range ? Number(range[2]) : refs?.[refs.length - 1]) ??
        start;
    if (start != null || end != null) {
      integer(start, lines, "起段");
      integer(end, lines, "止段");
      check(Number(start) <= Number(end), "段落顺序");
      if (refs)
        check(
          refs.every((n) => n >= Number(start) && n <= Number(end)),
          "节点与段落不匹配",
        );
    }
    const startPara = Number(start) || undefined,
      endPara = Number(end) || undefined;
    return {
      id,
      title: text(o.title, true),
      text: text(o.text),
      startPara,
      endPara,
      range: startPara
        ? "第" + startPara + (endPara !== startPara ? "–" + endPara : "") + "段"
        : text(o.range),
      tags: list(o.tags).map((t) => {
        const a = object(t);
        return { text: text(a.text, true), tone: text(a.tone) };
      }),
    };
  });
  for (const id of references.keys()) check(ids.has(id), "无对应节点");
  const rhythm = list(v.rhythm).map((entry) => {
    const o = object(entry);
    const item = {
      label: text(o.label),
      value: text(o.value),
      desc: text(o.desc),
    };
    check(
      Object.values(item).some((value) => value.length),
      "空白分析项",
    );
    return item;
  });
  const setting = list(v.setting).map((entry) => {
    const o = object(entry);
    const item = {
      name: text(o.name),
      type: text(o.type),
      desc: text(o.desc),
      tags: strings(o.tags),
    };
    check(
      Object.values(item).some((value) => value.length),
      "空白分析项",
    );
    return item;
  });
  const relations = list(v.relations).map((entry) => {
    const o = object(entry);
    const item = {
      from: text(o.from),
      to: text(o.to),
      relation: text(o.relation),
      desc: text(o.desc),
    };
    check(
      Object.values(item).some((value) => value.length),
      "空白分析项",
    );
    return item;
  });
  const g = v.golden == null ? null : object(v.golden);
  const golden = g
    ? {
        hook300: text(g.hook300),
        characterEstablish: text(g.characterEstablish),
        coreDilemma: text(g.coreDilemma),
        anchors: list(g.anchors).map((a) => {
          const e = object(a);
          return { quote: text(e.quote, true), comment: text(e.comment) };
        }),
      }
    : undefined;
  const score = v.score == null ? undefined : integer(v.score, 5, "强度");
  const summary = text(v.summary);
  check(
    summary ||
      outline.length ||
      rhythm.length ||
      setting.length ||
      relations.length,
    "章节卡为空",
  );
  return { summary, outline, rhythm, setting, relations, golden, score };
}
export type Analysis = ReturnType<typeof parseChapter>;
export function parseReport(value: unknown, chapterNumbers: number[]) {
  const v = object(value),
    valid = new Set(chapterNumbers);
  function chapter(x: unknown) {
    const n = integer(x, Number.MAX_SAFE_INTEGER, "章号");
    check(valid.has(n), "引用了不存在的章节");
    return n;
  }
  const editorNotes = text(v.editorNotes);
  const outlineRecovery = list(v.outlineRecovery).map((row) => {
    const o = object(row);
    return {
      stage: text(o.stage, true),
      chapters: text(o.chapters),
      goal: text(o.goal, true),
      payoff: text(o.payoff),
    };
  });
  const characterArcs = list(v.characterArcs).map((row) => {
    const o = object(row);
    return {
      name: text(o.name, true),
      arc: text(o.arc, true),
      keyChapters: list(o.keyChapters).map(chapter),
    };
  });
  const foreshadowLedger = list(v.foreshadowLedger).map((row) => {
    const o = object(row),
      status = text(o.status, true);
    check(status === "recovered" || status === "pending", "回收状态");
    const plantChapter = chapter(o.plantChapter);
    const payoffChapter = status === "recovered" ? chapter(o.payoffChapter) : 0;
    check(
      status === "recovered" ? payoffChapter >= plantChapter : !o.payoffChapter,
      "回收章",
    );
    return { item: text(o.item, true), plantChapter, payoffChapter, status };
  });
  const seen = new Set<number>();
  const pacingCurve = list(v.pacingCurve)
    .map((row) => {
      const o = object(row),
        chapterNo = chapter(o.chapterNo);
      check(!seen.has(chapterNo), "重复评分");
      seen.add(chapterNo);
      return {
        chapterNo,
        score: integer(o.score, 5, "强度"),
        label: text(o.label),
      };
    })
    .sort((a, b) => a.chapterNo - b.chapterNo);
  const reusableTechniques = strings(v.reusableTechniques);
  check(
    editorNotes ||
      outlineRecovery.length ||
      characterArcs.length ||
      foreshadowLedger.length ||
      pacingCurve.length ||
      reusableTechniques.length,
    "全书报告为空",
  );
  return {
    editorNotes,
    outlineRecovery,
    characterArcs,
    foreshadowLedger,
    pacingCurve,
    reusableTechniques,
  };
}
export type Review = ReturnType<typeof parseReport>;
export function readJSON(raw: string): unknown {
  const source = raw.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1");
  try {
    return JSON.parse(source);
  } catch {
    throw Error("模型未返回有效的 JSON");
  }
}
export function chapterResult(output: string | undefined, body: string) {
  if (!output || !/^\s*(?:\{|```)/.test(output)) return;
  try {
    return parseChapter(readJSON(output), paragraphs(body).length);
  } catch {
    return;
  }
}
export function reportResult(output: string | undefined, numbers: number[]) {
  if (!output || !/^\s*(?:\{|```)/.test(output)) return;
  try {
    return parseReport(readJSON(output), numbers);
  } catch {
    return;
  }
}
// History belongs to the chapter order at generation time. Never resolve
// historical citations against the current manuscript.
export function historyText(run: {
  study?: string;
  task: string;
  output: string;
}) {
  if (!run.study || !/^\s*(?:\{|```)/.test(run.output)) return run.output;
  try {
    const raw = object(readJSON(run.output));
    if (run.task === "拆解")
      return chapterText(parseChapter(raw, Number.MAX_SAFE_INTEGER));
    if (run.task === "全书报告") {
      // Sparse reports may cite chapters without a corresponding curve point.
      const numbers = [
        ...list(raw.pacingCurve).map((p) => object(p).chapterNo),
        ...list(raw.characterArcs).flatMap((a) => list(object(a).keyChapters)),
        ...list(raw.foreshadowLedger).flatMap((f) => [
          object(f).plantChapter,
          object(f).payoffChapter,
        ]),
      ].filter((n): n is number => typeof n === "number");
      return reportText(parseReport(raw, numbers));
    }
  } catch {
    /* Keep unstructured history verbatim. */
  }
  return run.output;
}
const group = (label: string, values: (string | undefined)[]) =>
  values.some(Boolean) ? ["### " + label, ...values.filter(Boolean)] : [];
export function chapterText(a: Analysis) {
  const g = a.golden;
  return [
    ...group("剧情细纲", [a.summary]),
    ...group(
      "关键节点拆解",
      a.outline.map((o) =>
        [o.title, o.range, o.text, ...o.tags.map((t) => "#" + t.text)]
          .filter(Boolean)
          .join(" · "),
      ),
    ),
    ...group("爽点节奏", [
      a.score ? "强度 " + a.score + "/5" : "",
      ...a.rhythm.map((r) =>
        [r.label, r.value, r.desc].filter(Boolean).join(" · "),
      ),
    ]),
    ...group(
      "世界观设定",
      a.setting.map((s) =>
        [s.name, s.type, s.desc, ...s.tags].filter(Boolean).join(" · "),
      ),
    ),
    ...group(
      "人物关系",
      a.relations.map((r) =>
        [[r.from, r.to].filter(Boolean).join(" → "), r.relation, r.desc]
          .filter(Boolean)
          .join(" · "),
      ),
    ),
    ...(g
      ? group("黄金三章", [
          g.hook300,
          g.characterEstablish,
          g.coreDilemma,
          ...g.anchors.map((q) => "「" + q.quote + "」 " + q.comment),
        ])
      : []),
  ].join("\n\n");
}
export function reportText(r: Review) {
  return [
    ...group("编辑手记", [r.editorNotes]),
    ...group(
      "大纲反推",
      r.outlineRecovery.map((o) =>
        [o.stage, o.chapters, o.goal, o.payoff].filter(Boolean).join(" · "),
      ),
    ),
    ...group(
      "人物弧线",
      r.characterArcs.map((c) =>
        [c.name, c.arc, ...c.keyChapters.map((n) => "第" + n + "章")].join(
          " · ",
        ),
      ),
    ),
    ...group(
      "伏笔账本",
      r.foreshadowLedger.map(
        (f) =>
          f.item +
          " · 第" +
          f.plantChapter +
          "章埋设 · " +
          (f.status === "pending"
            ? "待回收"
            : "第" + f.payoffChapter + "章回收"),
      ),
    ),
    ...group(
      "爽点强度曲线",
      r.pacingCurve.map(
        (p) =>
          "- 第" +
          p.chapterNo +
          "章 · " +
          "●".repeat(p.score) +
          " " +
          p.score +
          "/5 " +
          p.label,
      ),
    ),
    ...group("可复用技巧", r.reusableTechniques),
  ].join("\n\n");
}
