import { signal } from "nsh";
import { createVolume, volumeOrder } from "../core/library";
import { nextVolumeTitle } from "../core/chapterNumber";
import {
  checkSection,
  renameSection,
  sectionTitle,
  type Section,
} from "../core/sections";
import { setVolumeSummary, volumeSummary } from "../core/materialVolumes";
import { moveInDirectory } from "../core/directoryOrder";
import { validPlanMeta } from "../core/queue";
import { DeclinedRequest } from "../core/providers";
import { sectionPrompt, type SectionIntent } from "../core/prompts/writing";
import type { Session } from "./session";
import type { Services } from "./ports";

export function createSectionInfo(
  session: Session,
  composing: () => boolean,
  run?: Services["runLocal"],
) {
  const { b, repo, edit } = session;
  const open = signal(false),
    target = signal<Section | null>(null),
    title = signal(""),
    summary = signal(""),
    volume = signal(""),
    beats = signal(""),
    characters = signal("");
  const busy = signal(false),
    error = signal(""),
    preview = signal(""),
    intent = signal<SectionIntent>("summary");
  const chapter = () =>
    target()?.kind === "chapter" ? target()!.rows[0].chapter : undefined;
  const name = () =>
    target() ? sectionTitle(target()!) : nextVolumeTitle(volumeOrder(b()));
  const titleLimit = () =>
    Math.max(chapter() ? 50 : 20, target() ? name().length : 0);
  const summaryLimit = () =>
    Math.max(chapter() ? 500 : 140, originalSummary.length);
  let owner: ReturnType<typeof b>,
    revision = 0,
    originalSummary = "",
    abort: AbortController | undefined;
  function close() {
    if (composing()) return;
    abort?.abort();
    abort = undefined;
    busy.set(false);
    open.set(false);
    target.set(null);
    preview.set("");
    error.set("");
  }
  function show(item: Section | null = null, outline = false) {
    if (composing() || session.access.structureLocked()) return;
    close();
    owner = b();
    revision = repo.current();
    target.set(item);
    const c = chapter();
    title.set(item ? sectionTitle(item) : "");
    volume.set(item?.volume ?? "");
    originalSummary =
      c?.prosePlan?.summary ??
      (item?.kind === "volume" ? volumeSummary(owner, item.volume) : "");
    summary.set(originalSummary);
    beats.set(c?.prosePlan?.planMeta?.beats.join("\n") ?? "");
    characters.set(c?.prosePlan?.planMeta?.characters.join("\n") ?? "");
    intent.set(outline ? "outline" : "summary");
    open.set(true);
  }
  function valid() {
    if (!open() || busy()) return false;
    if (composing()) error.set("请先完成输入法组词");
    else if (!session.ready() || session.failed())
      error.set("请先重试保存，再操作目录");
    else if (session.access.structureLocked(owner))
      error.set("请先暂停生成，再修改目录");
    else if (owner !== b() || revision !== repo.current())
      error.set("目录已变化，请关闭并重新打开");
    else if (target()?.rows.some((r) => r.chapter.step))
      error.set("请先完成或跳过相关章节的逐章队列");
    else {
      error.set("");
      return true;
    }
    return false;
  }
  function save() {
    if (!valid()) return;
    const item = target(),
      c = chapter();
    const value = title().trim() || (c ? "" : name());
    const reason = item
      ? checkSection(owner, item, value)
      : volumeOrder(owner).includes(value)
        ? "请输入未使用的卷名"
        : "";
    if (reason) {
      error.set(reason);
      return;
    }
    if (
      !value ||
      /[\r\n\0]/.test(value) ||
      value.length > titleLimit() ||
      summary().length > summaryLimit() ||
      summary().includes("\0")
    ) {
      error.set("请检查名称或简介的长度和内容");
      return;
    }
    const at = volumeOrder(owner).indexOf(volume());
    if (
      c &&
      (at < 0 || (c.volume !== volume() && b().chapters.some((x) => x.step)))
    ) {
      error.set("分卷已变化或逐章队列尚未完成");
      return;
    }
    const plan = c?.prosePlan;
    const lines = (text: string, initial: string[]) =>
      text === initial.join("\n")
        ? initial
        : text
            .split(/\r?\n/)
            .map((v) => v.trim())
            .filter(Boolean);
    const meta = plan?.planMeta
      ? {
          ...plan.planMeta,
          beats: lines(beats(), plan.planMeta.beats),
          characters: lines(characters(), plan.planMeta.characters),
        }
      : undefined;
    if (meta && !validPlanMeta(meta)) {
      error.set("拍子最多 8 条，人物最多 12 位，每条最多 160 字");
      return;
    }
    if (!c && summary().length > 150000) {
      error.set("分卷简介过长");
      return;
    }
    const destination = c ? volume() : value;
    edit(() => {
      if (!item) createVolume(owner, value);
      else renameSection(owner, item, value);
      if (c) {
        if (
          summary() !== originalSummary ||
          (meta && JSON.stringify(meta) !== JSON.stringify(plan?.planMeta))
        )
          c.prosePlan = {
            detail: "",
            expanded: false,
            ...plan,
            summary: summary(),
            ...(meta ? { planMeta: meta } : {}),
          };
        if (c.volume !== volume())
          moveInDirectory(owner, owner.chapters.indexOf(c), "volume", at, true);
      } else if (summary() !== originalSummary)
        setVolumeSummary(owner, value, summary());
    });
    close();
    return destination;
  }
  async function suggest(next: SectionIntent, model: string) {
    if (!valid()) return;
    const c = chapter();
    if (!run || !model.trim()) {
      error.set("请先选择文本模型");
      return;
    }
    if (next === "expand" && (!c || !(summary().trim() || title().trim()))) {
      error.set("请先输入章节名称或剧情方向");
      return;
    }
    if (next === "outline" && !c?.body.trim()) {
      error.set("本章暂无正文");
      return;
    }
    const kind = c ? "章节" : "分卷";
    const instruction =
      next === "title"
        ? "根据简介拟一个" +
          kind +
          "名称，限" +
          titleLimit() +
          "字，仅返回名称。"
        : (next === "outline"
            ? "从以下正文提取章纲。"
            : "润色以下" + kind + "简介。") +
          "保留事实，不续写。仅返回简介，限" +
          summaryLimit() +
          "字。";
    const custom = sectionPrompt(session.data().promptEdits, !!c, next);
    const prompt = [
      custom?.instruction
        ? "【指令】" +
          custom.instruction +
          "\n" +
          (next === "title"
            ? "仅返回名称，限" + titleLimit() + "字。"
            : next === "expand"
              ? "保留已有事实，仅返回细纲，限 500 字。"
              : "保留事实，不续写。仅返回简介，限" + summaryLimit() + "字。")
        : instruction,
      "名称：" + title(),
      "简介：" + summary(),
      ...(next === "outline" ? ["正文：" + c!.body] : []),
    ].join("\n");
    const task = (abort = new AbortController());
    intent.set(next);
    preview.set("");
    busy.set(true);
    try {
      const result = await run(model, prompt, "自定义", {
        ...(custom
          ? { system: custom.system, workflowScene: "目录·" + kind }
          : {}),
        signal: task.signal,
      });
      if (task === abort && !session.access.structureLocked(owner)) {
        preview.set(result.output.trim());
        if (!preview()) error.set("模型没有返回有效内容");
      }
    } catch (e) {
      if (task === abort)
        error.set(
          e instanceof DeclinedRequest
            ? "已取消云端请求"
            : "生成失败，请检查文本模型和连接",
        );
    } finally {
      if (task === abort) {
        busy.set(false);
        abort = undefined;
      }
    }
  }
  function useSuggestion() {
    if (!valid() || !preview()) return;
    const isTitle = intent() === "title";
    if (
      preview().length > (isTitle ? titleLimit() : summaryLimit()) ||
      (isTitle && /[\r\n]/.test(preview()))
    ) {
      error.set("建议过长或名称包含换行，请先修改建议");
      return;
    }
    (isTitle ? title : summary).set(preview());
    preview.set("");
  }
  return {
    open,
    show,
    target,
    chapter,
    close,
    name,
    title,
    titleLimit,
    summary,
    summaryLimit,
    volume,
    beats,
    characters,
    busy,
    error,
    save,
    intent,
    suggest,
    preview,
    useSuggestion,
  };
}
