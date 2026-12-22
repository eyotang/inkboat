import { signal, computed, effect, cleanup, untracked } from "nsh";
import {
  miaobiPrompt,
  selectionLabel,
  type MiaobiMessage,
  type MiaobiSession,
  type Advisor,
} from "../core/miaobi";
import { validModel } from "../core/modelProfiles";
import { cardDetails } from "../core/cards";
import { DeclinedRequest } from "../core/providers";
import type { Session } from "./session";
import type { Selection } from "./selection";
import type { Services } from "./ports";

export function createMiaobi(
  session: Session,
  selection: Selection,
  stream: Services["streamLocal"],
  defaultModel: () => string,
  enabled: (name: string) => boolean,
) {
  const { b, c, data, ready, failed, edit, provenance } = session;
  type Chapter = ReturnType<typeof c>;
  // Keep the order shown when the panel opened. Editing an older title
  // moves it up on the next open, never under the pointer during a rename.
  const order = signal(new Map<number, number>());
  const sessions = computed(() => {
    const rows = b().miaobi ?? [],
      ranks = order();
    return [...rows].sort(
      (a, b) => (ranks.get(a.id) ?? -1) - (ranks.get(b.id) ?? -1),
    );
  });
  const historyOpen = signal(false);
  type Removal =
    | { kind: "current" | "session"; session: MiaobiSession }
    | { kind: "message"; session: MiaobiSession; message: MiaobiMessage };
  const removal = signal<Removal | null>(null);
  const picked = signal<MiaobiSession | null | undefined>(undefined);
  const active = computed(() =>
    picked() === undefined
      ? sessions()[0]
      : sessions().find((s) => s === picked()),
  );
  const title = () => {
    data();
    return active()?.title || (picked() === null ? "新对话" : "妙笔");
  };
  function openPanel() {
    const rows = [...(b().miaobi ?? [])].sort((a, b) =>
      b.updateTime.localeCompare(a.updateTime),
    );
    order.set(new Map(rows.map((row, i) => [row.id, i])));
    if (!busy()) picked.set(undefined);
  }
  function dismiss() {
    override.set("");
    historyOpen.set(false);
    removal.set(null);
  }
  const messages = computed(() => {
    data();
    return active()?.messages ?? [];
  });
  const text = signal(""),
    advisor = signal<Advisor>("剧情顾问"),
    override = signal(""),
    notice = signal("");
  const busy = signal(false),
    partial = signal("");
  const feedback = signal("");
  let feedbackTimer: ReturnType<typeof setTimeout> | undefined;
  function flash(message: string) {
    clearTimeout(feedbackTimer);
    feedback.set(message);
    feedbackTimer = setTimeout(() => feedback.set(""), 1800);
  }
  cleanup(() => clearTimeout(feedbackTimer));
  const model = () => override() || defaultModel();
  type Reference = NonNullable<ReturnType<Selection["current"]>> & {
    whole?: boolean;
    fullText?: boolean;
    label: string;
    content: string;
    title: string;
  };
  const references = signal<Reference[]>([]);
  const length = () =>
    text().trim().length +
    references().reduce((n, r) => n + r.content.length, 0);
  const owner = computed(b);
  let savePartial: (() => void) | undefined;
  let job: AbortController | undefined,
    serial = 0;
  function next() {
    const seen = new Set<number>();
    for (const book of [...data().books, ...data().trash.map((t) => t.book)])
      for (const entry of book.miaobi ?? []) seen.add(entry.id);
    do {
      serial = Math.max(serial, Date.now() * 1000) + 1;
    } while (seen.has(-serial));
    return -serial;
  }
  function stop() {
    const save = savePartial;
    savePartial = undefined;
    save?.();
    job?.abort();
    job = undefined;
    busy.set(false);
    partial.set("");
  }
  function reset() {
    text.set("");
    clearRefs();
    notice.set("");
  }
  effect(() => {
    owner();
    untracked(() => {
      stop();
      dismiss();
      openPanel();
      reset();
      feedback.set("");
    });
  });
  cleanup(stop);
  const canEdit = () => ready() && !failed() && !busy();
  function choose(s: MiaobiSession | null) {
    if (!ready() || failed() || (s && !sessions().includes(s))) return;
    if (s !== active()) {
      stop();
      picked.set(s);
      notice.set("");
    }
    historyOpen.set(false);
  }
  function rename(s: MiaobiSession, value: string) {
    if (!ready() || failed() || !sessions().includes(s)) return false;
    const nextTitle = Array.from(value.trim()).slice(0, 30).join("");
    if (!nextTitle) {
      flash("标题不能为空");
      return false;
    }
    edit(() => {
      s.title = nextTitle;
      s.updateTime = new Date().toISOString();
    });
    flash("重命名成功");
    return true;
  }
  function confirmRemoval() {
    const target = removal();
    removal.set(null);
    if (!target || !ready() || failed() || !sessions().includes(target.session))
      return;
    const current = active() === target.session;
    if (target.kind !== "session" && !current) return;
    if (
      target.kind === "message" &&
      !target.session.messages.includes(target.message)
    )
      return;
    stop();
    if (target.kind === "message") {
      edit(() => {
        target.session.messages = target.session.messages.filter(
          (m) => m !== target.message,
        );
      });
      return;
    }
    edit(() => {
      b().miaobi = b().miaobi!.filter((s) => s !== target.session);
    });
    if (current) {
      picked.set(null);
      notice.set("");
    }
    flash(target.kind === "current" ? "已删除当前会话" : "删除成功");
  }
  function whole(chapter: Chapter): Reference {
    return {
      chapter,
      body: chapter.body,
      start: 0,
      end: chapter.body.length,
      whole: true,
      label: chapter.title,
      title: chapter.title,
      content: chapter.body || "（该章节暂无正文）",
    };
  }
  function drop(ref: Reference) {
    references.update((list) => list.filter((r) => r !== ref));
    notice.set("");
  }
  function availableChapters(search: string) {
    const term = search.trim().toLowerCase();
    const used = new Set(
      references()
        .filter((ref) => ref.whole)
        .map((ref) => ref.chapter),
    );
    return b().chapters.filter(
      (ch) => !used.has(ch) && ch.title.toLowerCase().includes(term),
    );
  }
  function include(ch: Chapter) {
    if (!canEdit() || !b().chapters.includes(ch)) return;
    if (references().some((r) => r.whole && r.chapter === ch)) return;
    references.update((list) => [...list, whole(ch)]);
    notice.set("");
  }
  function reference(wholeIfEmpty = false) {
    if (!canEdit() || session.access.actionLocked()) return false;
    const range = selection.current();
    const { chapter, body, start, end } = range ?? whole(c());
    const content = body.slice(start, end).trim();
    if ((!range && !wholeIfEmpty) || !content) {
      flash("未检测到可添加的内容");
      return false;
    }
    const title = chapter.title;
    const label = selectionLabel(title, body, start, end, !range);
    notice.set("");
    // A shortcut always adds a selection, even when it quotes the entire chapter.
    // Keep repeated picks independent, replacing only stale snapshots of the same span.
    references.update((list) => [
      ...list.filter(
        (r) =>
          r.whole ||
          r.chapter !== chapter ||
          (r.body === body && r.title === title) ||
          !((r.fullText && !range) || (r.start === start && r.end === end)),
      ),
      { chapter, body, start, end, title, label, content, fullText: !range },
    ]);
    flash("选区已添加到妙笔对话");
    return true;
  }
  function clearRefs() {
    references.set([]);
    notice.set("");
  }
  async function send(retry?: MiaobiMessage) {
    if (!canEdit()) return;
    const original = active(),
      history = original?.messages ?? [];
    const index = retry ? history.indexOf(retry) : history.length;
    if (index < 0) return;
    const question = retry
      ? history
          .slice(0, index + 1)
          .reverse()
          .find((m) => m.role === "user")?.content
      : text().trim();
    if (!question) return notice.set("请先输入问题");
    const code = model().trim();
    if (!validModel(code) || !enabled(code))
      return notice.set("请先在模型管理中选择可用的文本模型");
    const source = b(),
      // Regeneration repeats a question. References prepared for an unsent
      // draft belong to that draft alone.
      pickedRefs = retry ? [] : references();
    if (
      pickedRefs.some(
        (r) =>
          !source.chapters.includes(r.chapter) ||
          r.chapter.body !== r.body ||
          r.chapter.title !== r.title,
      )
    )
      return notice.set("引用正文已变化，请重新选择");
    const ranges = pickedRefs.filter((r) => !r.whole);
    const cited = pickedRefs
      .filter((r) => r.whole)
      .map((r) => ({ title: r.title, body: r.content }));
    const recent = history.slice(-20);
    const context = [
      question,
      ...ranges.map((r) => r.content),
      ...cited.map((ch) => ch.body),
      ...recent.map((r) => r.content),
    ].join("\n");
    const characters = source.cards
      .filter(
        (card) =>
          card.kind === "角色" &&
          !card.removed &&
          provenance.allowed(source, card) &&
          [card.title, ...(card.character?.aliases ?? [])].some(
            (name) => name && context.includes(name),
          ),
      )
      .slice(0, 12)
      .map((card) => card.title + "：" + cardDetails(card).slice(0, 1600));
    const input = miaobiPrompt(
      data().promptEdits,
      advisor(),
      recent,
      question,
      cited,
      ranges,
      characters,
    );
    if (input.text.length + (input.system?.length ?? 0) > 60000)
      return notice.set("引用内容超过 60000 字符，请减少关联章节");
    const now = new Date().toISOString();
    const current = original ?? {
      id: next(),
      bookId: String(source.localBookId),
      title: Array.from(question).slice(0, 20).join(""),
      createTime: now,
      updateTime: now,
      messages: [],
    };
    const refs = [
      ...cited.map((ch) => ch.title),
      ...ranges.map((r) => r.label),
    ];
    const entry: MiaobiMessage = {
      id: next(),
      role: "user",
      content: question,
      createTime: now,
      ...(refs.length
        ? {
            sources: refs.map((label, i) => ({
              kind: "writing",
              id: String(i + 1),
              label,
            })),
          }
        : {}),
    };
    const previousTime = current.updateTime,
      previousPick = picked();
    const controller = new AbortController();
    job = controller;
    busy.set(true);
    edit(() => {
      if (!original) (source.miaobi ??= []).unshift(current);
      current.messages = [...current.messages, entry];
      current.updateTime = now;
    });
    picked.set(current);
    notice.set("");
    partial.set("");
    if (!retry) {
      text.set("");
      clearRefs();
    }
    const valid = () =>
      job === controller &&
      ready() &&
      b() === source &&
      source.miaobi?.includes(current) &&
      active() === current;
    // Save only deltas received by this session before cancellation.
    // A late completion must not touch either this or the next session.
    function appendAnswer(content: string) {
      if (!valid() || !content.trim()) return;
      const answer: MiaobiMessage = {
        id: next(),
        role: "ai",
        content,
        createTime: new Date().toISOString(),
      };
      edit(() => {
        current.messages = [...current.messages, answer];
        current.updateTime = answer.createTime;
      });
    }
    savePartial = () => appendAnswer(partial());
    const timeout = setTimeout(() => controller.abort(), 120000);
    try {
      const result = await stream(
        code,
        input.text,
        (chunk) => {
          if (valid()) partial.set(chunk);
        },
        controller.signal,
        {
          temperature: input.temperature,
          workflowScene: "妙笔对话",
          ...(input.system ? { system: input.system } : {}),
        },
      );
      if (!valid() || controller.signal.aborted) return;
      savePartial = undefined;
      appendAnswer(result.output);
    } catch (error) {
      if (!valid()) return;
      if (error instanceof DeclinedRequest) {
        savePartial = undefined;
        edit(() => {
          current.messages = history;
          current.updateTime = previousTime;
          if (!original)
            source.miaobi = source.miaobi!.filter((s) => s !== current);
        });
        picked.set(previousPick);
        if (!retry && !text()) {
          text.set(question);
          references.set(pickedRefs);
        }
      }
      notice.set(
        error instanceof DeclinedRequest
          ? "已取消云端请求"
          : controller.signal.aborted
            ? "已停止生成"
            : "生成失败，请核对模型和连接",
      );
    } finally {
      clearTimeout(timeout);
      if (job === controller) stop();
    }
  }
  return {
    sessions,
    active,
    messages,
    notice,
    busy,
    partial,
    model,
    feedback,
    warning: () =>
      ["标题不能为空", "未检测到可添加的内容"].includes(feedback()),
    text,
    advisor,
    override,
    length,
    references,
    availableChapters,
    drop,
    reference,
    clearRefs,
    include,
    choose,
    rename,
    title,
    openPanel,
    dismiss,
    historyOpen,
    removal,
    confirmRemoval,
    stop,
    send,
  };
}
