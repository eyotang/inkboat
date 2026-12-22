import { cleanup, computed, signal } from "nsh";
import {
  factText,
  storyFactSettings,
  type FactSettings,
} from "../core/storyFacts";
import { tasks } from "../core/writing";
import {
  blankLedger,
  checkLedger,
  corrected,
  ledgerContext,
  ledgerIndex,
  ledgerPrompt,
  ledgerView,
  pendingRanges,
  readLedgerResult,
  type LedgerCache,
  type LedgerField,
  type LedgerRow,
  type LedgerText,
} from "../core/storyLedger";
import { digest } from "../exchange/archive";
import type { Services } from "./ports";
import type { Session } from "./session";

const hash = (s: string) => digest(new TextEncoder().encode(s));
type Book = ReturnType<Session["b"]>;
type Plan = {
  owner: Book;
  model: string;
  rows: LedgerRow[];
  revision: number;
  characters: number;
  settings: FactSettings;
  prompt: (row: LedgerRow) => string;
};
type Review = { source: LedgerRow };

export function createStoryLedger(
  session: Session,
  run: Services["runLocal"],
  model: () => string,
) {
  const { b, edit, ready, failed, repo } = session;
  const owner = signal<Book | null>(null),
    anchor = signal<LedgerRow["chapter"] | null>(null);
  const review = signal<Review | null>(null),
    note = signal(""),
    message = signal("");
  const draft = signal<LedgerText>(blankLedger());
  const preview = signal<Plan | null>(null),
    busy = signal(false),
    progress = signal("");
  const paused = signal<Book | null>(null);
  const cache: LedgerCache = new WeakMap();
  let expected = 0;
  let abort: AbortController | undefined;
  const writable = () => owner() === b() && ready() && !failed();
  const index = computed<LedgerRow[]>(() =>
    owner() === b() ? ledgerIndex(b(), hash, cache) : [],
  );
  const selected = () => index().find((r) => r.chapter === anchor());
  const through = () => selected()?.no ?? 0;
  const view = computed(() => ledgerView(b(), index(), through()));
  const available = () => writable() && !busy() && !preview();
  const correction = () =>
    anchor() ? anchor()!.storyCorrection : b().storyOpening;
  const dirty = () => note() !== (correction()?.text ?? "");
  function select(no: number) {
    if (!available() || review() || dirty()) return;
    const next = index().find((r) => r.no === no);
    if (no && !next) return;
    anchor.set(next?.chapter ?? null);
    loadNote();
    message.set("");
  }
  function loadNote() {
    expected = correction()?.editedAt ?? 0;
    note.set(correction()?.text ?? "");
  }
  function pause() {
    if (!abort) return;
    paused.set(owner());
    abort.abort();
    abort = undefined;
    busy.set(false);
    progress.set("");
    message.set("整理已暂停，已生成的记录仍需核对。");
  }
  function close() {
    pause();
    preview.set(null);
    review.set(null);
    draft.set(blankLedger());
    note.set("");
    anchor.set(null);
    owner.set(null);
  }
  cleanup(close);
  function open() {
    close();
    owner.set(b());
    anchor.set(index().at(-1)?.chapter ?? null);
    loadNote();
    message.set("");
  }
  function saveCorrection() {
    if (!available() || review() || (anchor() && !selected())) return;
    try {
      const next = corrected(correction(), expected, note());
      const row = anchor();
      edit(() => {
        if (row) row.storyCorrection = next;
        else b().storyOpening = next;
      });
      loadNote();
      message.set(next.text ? "更正已保存" : "更正已清除");
    } catch (e) {
      message.set(e instanceof Error ? e.message : "更正未保存");
    }
  }
  function begin() {
    const source = selected();
    if (!available() || review() || dirty() || !source) return;
    const c = source.chapter;
    const page =
      source.proposed ?? source.current ?? c.proposedPage ?? c.storyPage;
    draft.set({ ...(page?.text ?? blankLedger()) });
    review.set({ source });
    message.set("");
  }
  function update(k: LedgerField, value: string) {
    const r = review();
    if (!r) return;
    draft.set({ ...draft(), [k]: value });
  }
  function finish(accept: boolean) {
    const r = review();
    if (!available() || !r) return;
    const c = r.source.chapter,
      next = selected();
    if (
      next?.chapter !== c ||
      next.stamp !== r.source.stamp ||
      next.current !== r.source.current ||
      next.proposed !== r.source.proposed
    ) {
      message.set("章节或记录已变化，请重新核对。");
      return;
    }
    if (!accept && !c.proposedPage) return;
    try {
      const text = accept ? checkLedger(draft(), c.body) : undefined;
      edit(() => {
        if (text)
          c.storyPage = { stamp: next.stamp, editedAt: Date.now(), text };
        delete c.proposedPage;
      });
      review.set(null);
      message.set(accept ? "本章故事状态已核对" : "已放弃本章补记");
    } catch (e) {
      message.set(e instanceof Error ? e.message : "本章记录未保存");
    }
  }
  function prepare() {
    if (!available() || review() || dirty()) return;
    const rows = index().filter((r) => !r.current && !r.proposed);
    if (!rows.length)
      return message.set(
        index().some((r) => r.proposed)
          ? "请先核对补记结果。"
          : "现有正文均已整理",
      );
    const code = model().trim();
    if (!code) return message.set("请先在写作对话中选择模型。");
    const settings = storyFactSettings(session.data().promptEdits);
    const prompt = (row: LedgerRow) =>
      (settings.template ? "" : tasks.自定义 + "\n") +
      ledgerPrompt(row, settings);
    preview.set({
      owner: b(),
      model: code,
      rows,
      revision: repo.current(),
      settings,
      prompt,
      characters: rows.reduce(
        (n, r) =>
          n +
          (settings.template
            ? factText(r.chapter.body).replace(/\s/g, "").length
            : r.words),
        0,
      ),
    });
    message.set("");
  }
  async function start() {
    const plan = preview();
    if (!plan || busy()) return;
    preview.set(null);
    const controller = new AbortController();
    abort = controller;
    busy.set(true);
    let revision = plan.revision;
    const current = () =>
      abort === controller &&
      !controller.signal.aborted &&
      b() === plan.owner &&
      writable() &&
      revision === repo.current() &&
      model().trim() === plan.model;
    try {
      for (const [i, row] of plan.rows.entries()) {
        if (!current()) throw Error();
        progress.set(
          "正在整理 " +
            (i + 1) +
            " / " +
            plan.rows.length +
            " · " +
            row.chapter.title,
        );
        const { temperature } = plan.settings;
        const response = await run(plan.model, plan.prompt(row), "自定义", {
          signal: controller.signal,
          workflowScene: plan.settings.template ? "故事状态整理" : "自定义",
          ...(temperature === undefined ? {} : { temperature }),
        });
        if (!current()) throw Error();
        const text = readLedgerResult(
          response.output,
          row.chapter.body,
          plan.settings,
        );
        edit(() => {
          // A proposal is durable but excluded from every active snapshot.
          row.chapter.proposedPage = {
            stamp: row.stamp,
            editedAt: Date.now(),
            model: plan.model,
            text,
          };
        });
        revision = repo.current();
      }
      paused.set(null);
      anchor.set(plan.rows[0].chapter);
      loadNote();
      message.set("补记已完成，请逐章核对后使用。");
    } catch {
      if (abort === controller) {
        paused.set(plan.owner);
        message.set(
          current()
            ? "整理暂停。请检查模型连接、返回格式和原文依据，可继续整理或手动补记。"
            : "作品或模型已变化，已停止整理。请重新核对范围。",
        );
      }
    } finally {
      if (abort === controller) {
        abort = undefined;
        busy.set(false);
        progress.set("");
      }
    }
  }
  return {
    open,
    close,
    view,
    index,
    selected,
    through,
    available,
    select,
    note,
    dirty,
    loadNote,
    saveCorrection,
    review,
    draft,
    begin,
    update,
    finish,
    prepare,
    preview,
    start,
    pause,
    busy,
    message,
    progress,
    paused: () => paused() === b(),
    pending: () => pendingRanges(index()),
    context: () => ledgerContext(view(), through()),
    style: (name: string) => {
      if (
        available() &&
        (!name || b().skills.some((s) => s.enabled && s.name === name))
      )
        edit(() => {
          b().storyStyle = name || undefined;
        });
    },
  };
}
