// Only messages in the direct conversation with the scanned account are eligible.
export type ChatBinding = { user: string; token: string };
export type Incoming = { id: string; text: string; context: string };
export type LoginResult =
  | { status: "confirmed"; binding: ChatBinding }
  | {
      status: "wait" | "scaned" | "need_verifycode" | "expired" | "unsupported";
    };
export interface WeixinChannel {
  start(signal: AbortSignal): Promise<{ ticket: string; content: string }>;
  poll(ticket: string, code: string, signal: AbortSignal): Promise<LoginResult>;
  receive(
    binding: ChatBinding,
    cursor: string,
    signal: AbortSignal,
  ): Promise<{ cursor: string; items: Incoming[] }>;
  reply(
    binding: ChatBinding,
    context: string,
    text: string,
    signal: AbortSignal,
  ): Promise<void>;
}

export class ExpiredLogin extends Error {}
const value = (s: unknown) => (typeof s === "string" ? s.trim() : "");
export function directMessages(input: unknown, user: string): Incoming[] {
  if (!user || !Array.isArray(input)) return [];
  const rows: Incoming[] = [];
  for (const item of input) {
    if (
      item?.message_type !== 1 ||
      item.group_id ||
      item.from_user_id !== user ||
      !Array.isArray(item.item_list)
    )
      continue;
    const id =
      typeof item.message_id === "number" &&
      Number.isSafeInteger(item.message_id)
        ? String(item.message_id)
        : value(item.message_id);
    const context = value(item.context_token);
    if (!id || !context) continue;
    const text: string[] = [],
      speech: string[] = [];
    for (const part of item.item_list) {
      if (part?.type === 1) text.push(value(part.text_item?.text));
      if (part?.type === 3) speech.push(value(part.voice_item?.text));
    }
    const body =
      text.filter(Boolean).join("\n") || speech.filter(Boolean).join("\n");
    if (body && !rows.some((row) => row.id === id))
      rows.push({ id, text: body, context });
  }
  return rows;
}
