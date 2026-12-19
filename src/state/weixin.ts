import { signal } from "nsh";
import { parseCommand, help } from "../core/weixin";
import type { Session } from "./session";
export function createRehearsal({ data, b }: Session) {
  const input = signal(""),
    book = signal<ReturnType<Session["b"]> | null>(null),
    turn = signal(1);
  const logs = signal<{ number: number; label: string; output: string }[]>([]);
  const confirm = signal(false),
    query = signal("");
  const title = (item: ReturnType<Session["b"]>) =>
    (item.name || "未命名作品") + " #" + item.localBookId;
  const active = () => book() ?? b();
  function run() {
    const raw = input().trim();
    if (!raw) return;
    const { kind, arg } = parseCommand(raw);
    const books = data().books;
    let output = help;
    switch (kind) {
      case "books":
        output = books.map((item, i) => i + 1 + " · " + title(item)).join("\n");
        break;
      case "book": {
        const item = /^[1-9]\d*$/.test(arg)
          ? books[Number(arg) - 1]
          : undefined;
        if (item) {
          book.set(item);
          output = "预演作品 · " + title(item);
        } else output = "请输入作品列表中的序号";
        break;
      }
      case "status":
        output = books.includes(active())
          ? "离线 · " +
            title(active()) +
            " · " +
            active().chapters.length +
            " 章"
          : "作品已移出，请重新选择";
        break;
      case "clear":
        turn.set(turn() + 1);
        output = "已开始新的预演对话";
        break;
      case "stop":
        output = "没有正在运行的任务";
        break;
      case "confirm":
      case "cancel":
        output = "无待确认操作，未改动作品";
        break;
      case "message":
        output = "自然语言需要微信连接和模型，未发送或保存消息";
        break;
    }
    logs.set(
      [
        {
          number: turn(),
          label: kind === "message" ? "普通消息" : raw.slice(0, 48),
          output,
        },
        ...logs(),
      ].slice(0, 50),
    );
    input.set("");
    query.set("");
    confirm.set(false);
  }
  function clear() {
    if (!confirm()) {
      confirm.set(true);
      return;
    }
    logs.set([]);
    query.set("");
    confirm.set(false);
  }
  const visible = () =>
    logs().filter((row) =>
      (row.label + " " + row.output).includes(query().trim()),
    );
  return { input, query, confirm, visible, run, clear };
}
