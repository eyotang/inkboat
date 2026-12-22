import { signal } from "nsh";
import { volumeOrder } from "../core/library";
import { reorder, toVolume } from "../core/order";
import {
  moveInDirectory,
  sortDirectory,
  type SortMode,
} from "../core/directoryOrder";
import type { Session } from "./session";
import type { StoragePort } from "../persistence/ports";
import { createSectionInfo } from "./sectionInfo";
import type { Services } from "./ports";
export function createOrder(
  session: Session,
  composing: () => boolean = () => false,
  storage?: StoragePort,
  run?: Services["runLocal"],
) {
  const { b, repo, ready, failed, edit } = session;
  const { structureLocked } = session.access;
  const info = createSectionInfo(session, composing, run);
  const message = signal("");
  const expanded = signal(false);
  const width = signal(280);
  const widthKey = "writing.directory.width";
  const clamp = (value: number) =>
    Math.max(280, Math.min(600, Math.round(value)));
  let resized = false;
  void Promise.resolve()
    .then(() => storage?.getItem(widthKey))
    .then((value) => {
      if (!resized && value && Number.isFinite(Number(value)))
        width.set(clamp(Number(value)));
    })
    .catch(() => {});
  function resize(value: number, save = false) {
    resized = true;
    width.set(clamp(value));
    if (save) void storage?.setItem(widthKey, String(width())).catch(() => {});
  }
  function payload(kind: "volume" | "chapter", i: number) {
    if (structureLocked()) return;
    return [kind, repo.current(), i, b().localBookId].join("/");
  }
  function blocked() {
    if (!ready() || failed()) message.set("请先重试保存，再操作目录");
    else if (composing()) message.set("请先完成输入法组词");
    else if (structureLocked()) message.set("请先暂停生成，再调整目录");
    else if (b().chapters.some((c) => c.step))
      message.set("请先完成或跳过逐章队列");
    else return false;
    return true;
  }
  function sort(mode: SortMode, volume?: string) {
    if (blocked()) return false;
    let error = "";
    edit(() => (error = sortDirectory(b(), mode, volume)));
    message.set(error || "排序成功");
    return !error;
  }
  function drop(
    kind: "volume" | "chapter",
    target: number,
    value: unknown,
    sidebar = false,
  ) {
    if (blocked() || typeof value !== "string") return false;
    const parts = value.split("/");
    const from = Number(parts[2]);
    if (sidebar) {
      const source = parts[0];
      if (
        (source !== "chapter" && source !== "volume") ||
        value !== payload(source, from)
      ) {
        message.set("目录已变化，请重新拖动");
        return false;
      }
      if (
        (source === kind && target === from) ||
        (source === "volume" && kind !== "volume")
      )
        return false;
      let changed = false;
      edit(() => {
        changed =
          source === "volume"
            ? reorder(b(), "volume", from, target)
            : moveInDirectory(b(), from, kind, target);
      });
      message.set(changed ? "顺序已调整" : "卷章未变");
      return changed;
    }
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
  return {
    info,
    message,
    expanded,
    payload,
    drop,
    sort,
    width,
    resize,
    volumes: () => volumeOrder(b()),
  };
}
