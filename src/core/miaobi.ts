import type { PromptEdits } from "./prompts/catalog.ts";
import { resolvePrompt } from "./prompts/resolve.ts";
export type MiaobiMessage = {
  id: number;
  role: "user" | "ai";
  content: string;
  createTime: string;
  steps?: {
    id: string;
    label: string;
    status: "running" | "done" | "error";
    detail?: string;
  }[];
  sources?: { kind: string; id: string; label: string }[];
};
export type MiaobiSession = {
  id: number;
  bookId: string;
  title: string;
  createTime: string;
  updateTime: string;
  messages: MiaobiMessage[];
};
export const advisors = {
  剧情顾问: "plotAdvisor",
  人物顾问: "characterAdvisor",
  设定顾问: "settingAdvisor",
  文案顾问: "copyAdvisor",
};
export type Advisor = keyof typeof advisors;
// Only a persisted local identity can authorize a local history. Imported
// records use the archive's own (possibly negative) book number instead.
export function validateMiaobi(
  list: MiaobiSession[] | undefined,
  localBookId: number,
) {
  const owner =
    Number.isSafeInteger(localBookId) && localBookId > 0
      ? String(localBookId)
      : "";
  validateMiaobiRecords(list, owner);
}
export function validateMiaobiRecords(
  list: MiaobiSession[] | undefined,
  owner: string,
) {
  if (list === undefined) return;
  const check = (v: unknown) => typeof v === "string";
  const ids = new Set<number>();
  if (!Array.isArray(list)) throw Error("妙笔会话异常");
  for (const s of list) {
    if (
      !s ||
      !Number.isSafeInteger(s.id) ||
      ids.has(s.id) ||
      !check(s.bookId) ||
      !s.bookId.trim() ||
      ![s.title, s.createTime, s.updateTime].every(check) ||
      !Array.isArray(s.messages)
    )
      throw Error("妙笔会话异常");
    if (s.bookId !== owner) throw Error("妙笔会话与所属作品不符");
    ids.add(s.id);
    const messages = new Set<number>();
    for (const m of s.messages) {
      if (
        !m ||
        !Number.isSafeInteger(m.id) ||
        messages.has(m.id) ||
        !["user", "ai"].includes(m.role) ||
        !check(m.content) ||
        !check(m.createTime)
      )
        throw Error("妙笔消息异常");
      messages.add(m.id);
      if (
        m.steps !== undefined &&
        (!Array.isArray(m.steps) ||
          m.steps.some(
            (t) =>
              !t ||
              !check(t.id) ||
              !check(t.label) ||
              !["running", "done", "error"].includes(t.status) ||
              (t.detail !== undefined && !check(t.detail)),
          ))
      )
        throw Error("妙笔步骤异常");
      if (
        m.sources !== undefined &&
        (!Array.isArray(m.sources) ||
          m.sources.some((t) => !t || ![t.id, t.label, t.kind].every(check)))
      )
        throw Error("妙笔引用异常");
    }
  }
}
export function selectionLabel(
  title: string,
  body: string,
  start: number,
  end: number,
  full: boolean,
) {
  let range = "全文";
  if (!full) {
    let first = 1,
      last = 1;
    for (let i = 0; i < end; i++) {
      if (body[i] !== "\n") continue;
      if (i < start) first++;
      last++;
    }
    range = first === last ? "第" + first + "段" : first + "-" + last + "段";
  }
  return (title || "当前章节") + " · " + range;
}
export function miaobiPrompt(
  edits: PromptEdits,
  advisor: Advisor,
  history: MiaobiMessage[],
  question: string,
  chapters: { title: string; body: string }[],
  selections: { label: string; content: string }[],
  characters: string[],
) {
  const persona = resolvePrompt(edits, "miaobi", "system");
  const mode = resolvePrompt(edits, "miaobi", advisors[advisor]);
  const separate = persona.custom || mode.custom;
  const instruction = persona.text + "\n\n" + mode.text;
  const context = chapters.map(
    (ch) => "【引用章节：" + ch.title + "】\n" + ch.body,
  );
  for (const { label, content } of selections)
    context.push("【引用选区：" + label + "】\n" + content);
  if (characters.length) context.push("【相关人物】\n" + characters.join("\n"));
  return {
    text: [
      ...(separate ? [] : [instruction]),
      ...context,
      JSON.stringify({
        最近对话: history
          .slice(-20)
          .map(({ role, content }) => ({ role, content })),
        本轮问题: question,
      }),
    ].join("\n\n"),
    ...(separate ? { system: instruction } : {}),
    temperature: persona.temperature,
  };
}
