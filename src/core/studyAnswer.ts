// Workbench model replies only. Imports and stored history never run JSON repair.
import { parseAiJson } from "./studyJson.ts";
import { parseChapter } from "./analysis.ts";

type Row = Record<string, unknown>;
function row(value: unknown): Row {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Row)
    : {};
}
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown) => String(value ?? "").trim();
export function studyReply(source: string, chapter: boolean): unknown {
  try {
    return parseAiJson(
      source,
      chapter ? ["summary", "outline"] : ["editorNotes", "outlineRecovery"],
    );
  } catch {
    throw Error("模型未返回有效的 JSON");
  }
}

export function workbenchCard(raw: unknown, lines: number) {
  const v = row(raw);
  const summary = text(v.summary);
  if (!summary && !Array.isArray(v.outline))
    throw Error("拆解结果无法解析，请重试");
  const bound = (value: unknown, min: number) =>
    Math.max(min, Math.min(lines, Math.round(Number(value)) || min));
  const outline = list(v.outline).flatMap((entry, index) => {
    const o = row(entry),
      title = text(o.title);
    if (!title) return [];
    const startPara = bound(o.startPara, 1);
    const tags = list(o.tags)
      .map(row)
      .map((t) => ({ text: text(t.text), tone: text(t.tone) }))
      .filter((t) => t.text);
    return [
      {
        id: index + 1,
        title,
        startPara,
        endPara: bound(o.endPara, startPara),
        text: text(o.text),
        tags,
      },
    ];
  });
  function dimensions(input: unknown, keys: string[]) {
    return list(input)
      .map(row)
      .map((o) =>
        Object.fromEntries(
          keys.map((key) => [
            key,
            key === "tags"
              ? list(o[key]).map(text).filter(Boolean)
              : text(o[key]),
          ]),
        ),
      )
      .filter((o) => Object.values(o).some((x) => x.length));
  }
  const g = row(v.golden);
  return parseChapter(
    {
      summary,
      outline,
      score: v.score,
      rhythm: dimensions(v.rhythm, ["label", "value", "desc"]),
      setting: dimensions(v.setting, ["name", "type", "desc", "tags"]),
      relations: dimensions(v.relations, ["from", "to", "relation", "desc"]),
      golden:
        v.golden && typeof v.golden === "object"
          ? {
              hook300: text(g.hook300),
              characterEstablish: text(g.characterEstablish),
              coreDilemma: text(g.coreDilemma),
              anchors: list(g.anchors)
                .map(row)
                .map((a) => ({
                  quote: text(a.quote),
                  comment: text(a.comment),
                }))
                .filter((a) => a.quote),
            }
          : undefined,
    },
    lines,
  );
}
