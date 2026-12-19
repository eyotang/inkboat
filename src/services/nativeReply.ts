import { IncompleteReply } from "../core/writing.ts";
type NativeReply = {
  response: string;
  done: boolean;
  done_reason?: string;
  error?: unknown;
  prompt_eval_count?: number;
  eval_count?: number;
};
export function nativeReply(value: unknown, streaming = false) {
  const msg = value as NativeReply;
  if (
    !msg ||
    typeof msg.response !== "string" ||
    msg.error != null ||
    !(
      msg.done === true ||
      (streaming && (msg.done === false || msg.done === undefined))
    ) ||
    (msg.done_reason != null &&
      (msg.done_reason !== "stop" || msg.done !== true))
  )
    throw new IncompleteReply();
  return msg;
}
