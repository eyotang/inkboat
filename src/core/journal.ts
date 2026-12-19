export const chapterFields = [
  "剧情细纲",
  "关键节点拆解",
  "爽点节奏",
  "世界观设定",
  "人物关系",
] as const;
export const bookFields = [
  "编辑手记",
  "大纲反推",
  "人物弧线",
  "伏笔账本",
  "可复用技巧",
] as const;
export type Notes = Partial<
  Record<(typeof chapterFields)[number] | (typeof bookFields)[number], string>
>;
export function verifyNotes(
  notes: Notes | undefined,
  fields: readonly string[],
  score?: number,
) {
  if (
    notes !== undefined &&
    (!notes ||
      typeof notes !== "object" ||
      Array.isArray(notes) ||
      Object.entries(notes).some(
        ([k, v]) => !fields.includes(k) || typeof v !== "string",
      ))
  )
    throw Error("拆书笔记异常");
  if (
    score !== undefined &&
    (!Number.isInteger(score) || score < 1 || score > 5)
  )
    throw Error("节奏分值异常");
}
export function journalMarkdown(book: {
  name: string;
  studyNotes?: Notes;
  chapters: {
    volume: string;
    title: string;
    studyNotes?: Notes;
    pace?: number;
  }[];
}) {
  const sections = (
    notes: Notes | undefined,
    fields: readonly (keyof Notes)[],
  ) =>
    fields.flatMap((k) => (notes?.[k]?.trim() ? ["### " + k, notes[k]] : []));
  const body = sections(book.studyNotes, bookFields);
  const curve = book.chapters.flatMap((c, i) =>
    c.pace
      ? [
          "- 第" +
            (i + 1) +
            "章 · " +
            "●".repeat(c.pace) +
            " " +
            c.pace +
            "/5 · " +
            c.volume +
            " · " +
            c.title,
        ]
      : [],
  );
  if (curve.length) body.push("## 爽点强度曲线", curve.join("\n"));
  book.chapters.forEach((c, i) => {
    const notes = sections(c.studyNotes, chapterFields);
    if (notes.length)
      body.push("## " + (i + 1) + ". " + c.volume + " · " + c.title, ...notes);
  });
  return body.length
    ? ["# " + book.name + " · 离线拆书笔记", ...body].join("\n\n") + "\n"
    : "";
}
