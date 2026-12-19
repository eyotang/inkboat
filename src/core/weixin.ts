const names = {
  help: ["帮助", "help", "?", "？"],
  books: ["作品列表", "书单"],
  book: ["作品", "切换作品", "书", "book"],
  status: ["状态", "status"],
  stop: ["停止", "stop"],
  clear: ["新对话", "新会话", "清空", "重置", "new", "clear", "reset"],
  confirm: ["确认", "confirm"],
  cancel: ["取消", "cancel"],
};
export function parseCommand(raw: string) {
  const text = raw.trim();
  if (
    [
      "确认",
      "确定",
      "是",
      "好",
      "好的",
      "保存",
      "存",
      "ok",
      "OK",
      "yes",
      "y",
    ].includes(text)
  )
    return { kind: "confirm", arg: "" };
  if (
    ["取消", "算了", "不", "不用", "丢弃", "不要了", "no", "n"].includes(text)
  )
    return { kind: "cancel", arg: "" };
  if (!/^[／/]/.test(text)) return { kind: "message", arg: "" };
  const [head, ...tail] = text.slice(1).trim().split(/\s+/);
  const kind =
    Object.keys(names).find((k) =>
      names[k as keyof typeof names].includes(head),
    ) ?? "help";
  return {
    kind: kind === "book" && !tail.length ? "books" : kind,
    arg: tail.join(" "),
  };
}
export const help =
  "可用命令 /作品、/作品 2、/状态、/新对话、/停止、/确认、/取消、/帮助";
