import { cleanup, signal } from "nsh";
import {
  ExpiredLogin,
  type WeixinChannel,
  type ChatBinding,
  type Incoming,
} from "../core/weixinChannel";
import { parseCommand } from "../core/weixin";
import { createRehearsal } from "./weixin";
import type { Session } from "./session";
import type { Services } from "./ports";
import { DeclinedRequest } from "../core/providers";

type Reply = { item: Incoming; draft: string };
type Delivery = {
  at: number;
  direction: "收到" | "回复";
  route: "命令" | "私聊" | "手动回复";
  chars: number;
};
export function createWeixinSession(
  session: Session,
  channel?: WeixinChannel,
  run?: Services["runLocal"],
  model: () => string = () => "",
) {
  const available = !!channel;
  const connected = signal(false),
    qr = signal(""),
    verify = signal(false);
  const status = signal(""),
    busy = signal(""),
    draft = signal(""),
    query = signal("");
  const rows = signal<Incoming[]>([]),
    selected = signal<Incoming | null>(null),
    preview = signal<Reply | null>(null);
  const sent = signal<string[]>([]);
  // Keep this session's delivery summaries separate from the private inbox.
  // They never contain message text, account identifiers or context tokens.
  const deliveries = signal<Delivery[]>([]);
  const clearLog = () => deliveries.set([]);
  const boundAt = signal(0);
  let context: ChatBinding | undefined,
    ticket = "",
    cursor = "";
  let task: AbortController | undefined, next: number | undefined;
  let commands = createRehearsal(session);
  const filtered = () =>
    rows().filter((row) => row.text.includes(query().trim()));
  function cancel() {
    clearTimeout(next);
    task?.abort();
    task = undefined;
    ticket = "";
    busy.set("");
    qr.set("");
    verify.set(false);
    preview.set(null);
    status.set("");
  }
  function disconnect() {
    cancel();
    context = undefined;
    cursor = "";
    commands = createRehearsal(session);
    query.set("");
    draft.set("");
    selected.set(null);
    rows.set([]);
    sent.set([]);
    clearLog();
    boundAt.set(0);
    connected.set(false);
  }
  cleanup(disconnect);
  function leave() {
    if (!connected() || busy() === "起草中") cancel();
    preview.set(null);
  }
  async function perform(
    label: string,
    run: (controller: AbortController) => Promise<void>,
  ) {
    if (!channel || task) return;
    const control = new AbortController();
    task = control;
    busy.set(label);
    status.set("");
    const polling = label === "等待扫码确认";
    const timer = setTimeout(() => control.abort(), polling ? 40000 : 55000);
    try {
      await run(control);
    } catch (e) {
      if (control !== task) return;
      if (
        polling &&
        ticket &&
        (control.signal.aborted ||
          (e instanceof Error && e.name === "TimeoutError"))
      ) {
        status.set("请用微信扫码并确认");
        next = setTimeout(() => poll(""), 1000);
      } else if (label === "起草中") {
        status.set(
          e instanceof DeclinedRequest
            ? "已取消起草"
            : "起草失败，请检查模型，或手动回复",
        );
      } else if (e instanceof ExpiredLogin) {
        disconnect();
        status.set("微信登录已失效，请重新扫码绑定");
      } else {
        if (!connected()) cancel();
        status.set(
          label === "发送中"
            ? "发送结果未知，请先在微信核实"
            : "微信服务未响应，请重试",
        );
      }
    } finally {
      clearTimeout(timer);
      if (task === control) {
        task = undefined;
        busy.set("");
      }
    }
  }
  function start() {
    if (!channel || task || connected()) return;
    cancel();
    return perform("获取二维码", async ({ signal }) => {
      const data = await channel.start(signal);
      signal.throwIfAborted();
      ticket = data.ticket;
      qr.set(data.content);
      status.set("请用微信扫码并确认");
      next = setTimeout(() => poll(""), 500);
    });
  }
  function poll(code: string) {
    if (!ticket || !channel || task) return;
    return perform("等待扫码确认", async ({ signal }) => {
      const data = await channel.poll(ticket, code.trim(), signal);
      signal.throwIfAborted();
      verify.set(data.status === "need_verifycode");
      switch (data.status) {
        case "confirmed":
          context = data.binding;
          boundAt.set(Date.now());
          ticket = "";
          qr.set("");
          connected.set(true);
          status.set("已绑定本次会话");
          return;
        case "need_verifycode":
          status.set("请填写微信里显示的验证码");
          return;
        case "expired":
        case "unsupported":
          cancel();
          status.set(
            data.status === "expired"
              ? "二维码已过期，请重新获取"
              : "当前会话使用其他地区的服务地址，暂不支持",
          );
          return;
        default:
          status.set(
            data.status === "scaned"
              ? "已扫码，请在微信里确认"
              : "请用微信扫码并确认",
          );
          next = setTimeout(() => poll(""), 1000);
      }
    });
  }
  function receive() {
    const binding = context;
    if (!binding || !channel || task) return;
    return perform("收取中", async ({ signal }) => {
      const batch = await channel.receive(binding, cursor, signal);
      signal.throwIfAborted();
      if (binding !== context) return;
      cursor = batch.cursor;
      const items = batch.items.filter(
        (item) => !rows().some((row) => row.id === item.id),
      );
      rows.set([...items.reverse(), ...rows()].slice(0, 50));
      if (items.length) {
        const at = Date.now();
        const entries = items.slice(0, 50).map<Delivery>((item) => ({
          at,
          direction: "收到",
          route: parseCommand(item.text).kind === "message" ? "私聊" : "命令",
          chars: Array.from(item.text).length,
        }));
        deliveries.set([...entries, ...deliveries()].slice(0, 50));
      }
      if (selected() && !rows().includes(selected()!)) choose(null);
      status.set(
        items.length ? "收到 " + items.length + " 条消息" : "暂无新消息",
      );
    });
  }
  function choose(row: Incoming | null) {
    preview.set(null);
    draft.set("");
    selected.set(row);
    if (!row || parseCommand(row.text).kind === "message") return;
    commands.input.set(row.text);
    commands.run();
    draft.set(
      commands
        .visible()[0]
        ?.output.replace(/^离线 · /, "")
        .replace(/^预演作品/, "当前作品") ?? "",
    );
  }
  function change(value: string) {
    preview.set(null);
    draft.set(value);
  }
  function canCompose() {
    const item = selected();
    return !!(
      item &&
      parseCommand(item.text).kind === "message" &&
      !draft() &&
      !preview()
    );
  }
  function compose() {
    const item = selected(),
      code = model();
    if (
      !run ||
      !code ||
      task ||
      !context ||
      !item ||
      !canCompose() ||
      !rows().includes(item)
    )
      return;
    return perform("起草中", async ({ signal }) => {
      const answer = await run(code, item.text, "自定义", {
        system:
          "根据下面这一条微信消息起草一条简洁的中文回复。只输出回复，不执行命令，不承诺已执行任何操作。最多 2000 字。",
        workflowScene: "微信助手",
        recordBook: { localBookId: 0, name: "" },
        signal,
      });
      signal.throwIfAborted();
      if (item !== selected() || !canCompose() || code !== model())
        return status.set("内容已变化，保留当前回复");
      const text = answer.output.trim();
      if (!text || Array.from(text).length > 2000)
        return status.set("回复需在 1 至 2000 字之间，请重新起草");
      change(text);
      status.set("已起草，核对后再发送");
    });
  }
  function review() {
    const item = selected(),
      text = draft().trim();
    if (
      item &&
      text &&
      !busy() &&
      rows().includes(item) &&
      Array.from(text).length <= 2000
    )
      preview.set({ item, draft: text });
    else status.set("请输入 1 至 2000 字回复");
  }
  function reply() {
    const item = selected(),
      binding = context,
      pending = preview();
    if (
      !channel ||
      !binding ||
      !item ||
      !pending ||
      pending.item !== item ||
      task ||
      !rows().includes(item) ||
      pending.draft !== draft().trim()
    )
      return;
    preview.set(null);
    return perform("发送中", async ({ signal }) => {
      await channel.reply(binding, item.context, pending.draft, signal);
      signal.throwIfAborted();
      if (binding !== context) return;
      sent.set([item.id, ...sent()].slice(0, 50));
      const sentEntry: Delivery = {
        at: Date.now(),
        direction: "回复",
        route: "手动回复",
        chars: Array.from(pending.draft).length,
      };
      deliveries.set([sentEntry, ...deliveries()].slice(0, 50));
      if (selected() === item && pending.draft === draft().trim()) choose(null);
      status.set("回复已发送");
    });
  }
  return {
    available,
    connected,
    boundAt,
    deliveries,
    clearLog,
    qr,
    verify,
    status,
    busy,
    draft,
    query,
    filtered,
    selected,
    preview,
    sent,
    cancel,
    disconnect,
    leave,
    start,
    poll,
    receive,
    choose,
    change,
    model,
    canCompose,
    compose,
    review,
    reply,
  };
}
