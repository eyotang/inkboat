import { signal } from "nsh";
import { volumeOrder } from "../core/library";
import { reorder, toVolume } from "../core/order";
import type { Session } from "./session";
export function createOrder({ b, repo, ready, edit }: Session) {
  const message = signal("");
  const expanded = signal(false);
  function payload(kind: "volume" | "chapter", i: number) {
    return [kind, repo.current(), i].join("/");
  }
  function drop(kind: "volume" | "chapter", target: number, value: unknown) {
    if (!ready() || typeof value !== "string") return;
    const parts = value.split("/");
    const from = Number(parts[2]);
    if (kind === "volume" && value === payload("chapter", from)) {
      edit(() =>
        message.set(
          toVolume(b(), from, target) ? "已移至目标卷末尾" : "卷章未变",
        ),
      );
      return;
    }
    if (value !== payload(kind, from) || from === target) return;
    edit(() => {
      message.set(
        reorder(b(), kind, from, target)
          ? "顺序已调整"
          : "请在同一卷内调整章节",
      );
    });
  }
  return { message, expanded, payload, drop, volumes: () => volumeOrder(b()) };
}
