import { signal, computed, cleanup, effect, untracked } from "nsh";
import {
  matches,
  storyKey,
  type Binding,
  type StoryNode,
} from "../core/stories";
import { DeclinedRequest } from "../core/providers";
import type { Card } from "../core/cards";
import {
  bindEvent,
  checkEvent,
  eventForm,
  moveEvent,
  saveEvent,
  timelineAnswer,
  timelineBindings,
  timelineChapter,
  timelineChapterLabel,
  timelinePrompt,
  timelineRows,
  type EventForm,
  type TimelineIdea,
  type TimelineOperation,
} from "../core/timeline";
import type { Session } from "./session";
import type { Services } from "./ports";
import type { Selection } from "./selection";

export function createTimeline(
  session: Session,
  selection: Selection,
  run: Services["runLocal"],
  model: () => string,
) {
  const { ready, b, c, data, edit, failed, provenance } = session;
  const rows = computed(() =>
    timelineRows(b()).filter((card) => provenance.allowed(b(), card)),
  );
  const view = signal("时间轴"),
    filter = signal("全部"),
    message = signal("");
  const selected = signal<Card | null>(null),
    draft = signal<EventForm | null>(null),
    removing = signal<Card | null>(null);
  const bindings = (card: Card) => timelineBindings(b(), card);
  const visible = computed(() =>
    rows().filter((card) => {
      const f = filter();
      if (f === "全部") return true;
      if (f === "已绑定" || f === "未绑定")
        return !!bindings(card).length === (f === "已绑定");
      return (
        (card.material?.lineType ?? "main") ===
        (f === "主线" ? "main" : "branch")
      );
    }),
  );
  const active = computed(
    () => visible().find((card) => selected() === card) ?? visible()[0],
  );
  const writable = () => ready() && !failed();
  let base = "",
    deleteBase = "",
    idea: TimelineIdea | undefined;
  const conflict = signal(""),
    touched = signal(false);
  const stamp = (card?: Card) =>
    JSON.stringify([
      card,
      card
        ? b().stories?.timelineLinks.filter((l) =>
            matches(l.eventId, storyKey(card)),
          )
        : null,
    ]);
  function open(card?: Card, source?: TimelineIdea) {
    if (!writable() || draft() || (card && !rows().includes(card))) return;
    idea = source;
    base = stamp(card);
    removing.set(null);
    conflict.set("");
    touched.set(false);
    draft.set(eventForm(b(), card, source));
    message.set("");
  }
  function cancel() {
    draft.set(null);
    conflict.set("");
    message.set("");
    touched.set(false);
    idea = undefined;
  }
  function touch() {
    touched.set(true);
    message.set("");
  }
  function change(patch: Partial<EventForm>) {
    if (draft()) draft.set({ ...draft()!, ...patch });
    touch();
  }
  function asNew() {
    const d = draft();
    if (!conflict() || !d || !writable()) return;
    idea = undefined;
    base = stamp();
    draft.set({ ...d, card: undefined, retainedChapterId: undefined });
    conflict.set("");
    touched.set(true);
    message.set("已转为手动新增，请核对关联章节和资料后再保存");
  }
  function save() {
    const d = draft();
    if (!writable() || !d || conflict()) return;
    if (base !== stamp(d.card) || (d.card && !rows().includes(d.card)))
      return conflict.set("时间节点已在其他窗口修改或移除，未覆盖原节点。");
    if (idea && !valid()) {
      message.set("");
      return conflict.set("建议来源已变化，已保留本次编辑。");
    }
    const error = checkEvent(b(), d);
    if (error) return message.set(error);
    if (
      [...d.characters, ...d.settings, ...d.related].some(
        (c) => !provenance.allowed(b(), c),
      )
    )
      return message.set("关联资料需要核对来源");
    edit(() => {
      selected.set(saveEvent(b(), d));
    });
    if (idea) consume(idea);
    cancel();
    filter.set("全部");
    message.set("已保存时间节点");
  }
  function askRemove(card: Card) {
    if (!writable() || !rows().includes(card)) return;
    deleteBase = stamp(card);
    removing.set(card);
  }
  function remove() {
    const card = removing();
    if (!card || !writable() || !rows().includes(card)) return;
    if (deleteBase !== stamp(card)) {
      removing.set(null);
      return message.set("时间节点已变更，请重新确认删除");
    }
    edit(() => {
      card.removed = true;
    });
    removing.set(null);
    message.set("时间节点已移入素材回收站");
  }
  const token = (card: Card) =>
    [
      "event",
      b().localBookId,
      session.repo.current(),
      b().cards.indexOf(card),
    ].join("/");
  function drop(card: Card, value: unknown) {
    const from = visible().find((r) => token(r) === value);
    if (from && from !== card && writable() && visible().includes(card))
      edit(() => moveEvent(b(), from, card));
  }
  function bind(story?: StoryNode) {
    const card = active();
    if (!card || !writable()) return;
    const range = story ? null : selection.current();
    if (!story && !range) return message.set("请先在正文选中一段文字");
    edit(() =>
      message.set(
        bindEvent(b(), card, story, range)
          ? "已关联"
          : "无法关联或已有相同绑定",
      ),
    );
  }
  function unbind(link: Binding) {
    const card = active(),
      g = b().stories;
    if (!card || !writable() || !g || !bindings(card).includes(link)) return;
    edit(() => {
      g.plotBindings = g.plotBindings.filter((b) => b !== link);
    });
  }
  const chapter = (id?: string | number | null) => timelineChapter(b(), id);
  const chapterLabel = (id?: string | number | null) =>
    timelineChapterLabel(b(), id);
  const answer = signal<ReturnType<typeof timelineAnswer> | null>(null);
  const preview = signal<{
    mode: TimelineOperation;
    input: string;
    code: string;
    owner: ReturnType<typeof b>;
    chapter: ReturnType<typeof c>;
  } | null>(null);
  const busy = signal(false);
  let request: AbortController | undefined;
  function clear() {
    request?.abort();
    request = undefined;
    busy.set(false);
    answer.set(null);
    preview.set(null);
    message.set("");
  }
  const prompt = (mode: TimelineOperation) =>
    timelinePrompt(data().promptEdits, mode, c(), rows());
  function prepare(mode: TimelineOperation) {
    if (!writable() || busy()) return;
    clear();
    if (!model().trim()) return message.set("请先在模型管理中选择文本模型");
    if (mode === "AI提取" ? !c().body.trim() : !rows().length)
      return message.set(
        mode === "AI提取" ? "当前章节暂无正文" : "请先新建时间节点",
      );
    const input = prompt(mode);
    if (input.length > 60000)
      return message.set("本次输入超过 60000 字符，请精简资料");
    preview.set({ mode, input, code: model(), owner: b(), chapter: c() });
  }
  function valid() {
    const source = preview();
    if (
      writable() &&
      source &&
      source.owner === b() &&
      source.code === model() &&
      source.chapter === c() &&
      source.input === prompt(source.mode)
    )
      return true;
    clear();
    message.set("章节、资料或模型已变化，请重新生成");
    return false;
  }
  async function generate() {
    const p = preview();
    if (!p || busy() || !valid()) return;
    const job = new AbortController();
    request = job;
    busy.set(true);
    try {
      const result = await run(p.code, p.input, "自定义", {
        signal: job.signal,
      });
      if (job !== request || !valid()) return;
      const parsed = timelineAnswer(p.mode, result.output);
      answer.set(parsed);
      edit(() => b().runs.unshift(result));
      if (!parsed.ideas.length && !parsed.issues.length)
        message.set("没有新的建议");
    } catch (error) {
      if (job === request)
        message.set(
          error instanceof DeclinedRequest
            ? "已取消云端请求"
            : "生成失败或建议格式异常，时间线未改动",
        );
    } finally {
      if (job === request) {
        request = undefined;
        busy.set(false);
      }
    }
  }
  function consume(item: TimelineIdea) {
    const items = answer(),
      p = preview();
    if (!items || !p) return;
    const ideas = items.ideas.filter((r) => r !== item);
    answer.set({ ...items, ideas });
    preview.set({ ...p, input: prompt(p.mode) });
    if (!ideas.length) clear();
  }
  function adopt(item: TimelineIdea) {
    if (!answer()?.ideas.includes(item) || !valid()) return;
    open(undefined, item);
  }
  // A separate timeline window can have a pending editor when the author
  // switches books in the main window. Retain only that book's form, never
  // the old model authorization or a callback from the former window.
  const owner = computed(b);
  const pending = new WeakMap<
    ReturnType<typeof b>,
    { form: EventForm; base: string; warning: string }
  >();
  let previous: ReturnType<typeof b> | undefined;
  effect(() => {
    const next = owner();
    untracked(() => {
      const form = draft();
      if (previous && form && touched())
        pending.set(previous, {
          form,
          base,
          warning:
            conflict() || (idea ? "建议来源已变化，已保留本次编辑。" : ""),
        });
      previous = next;
      cancel();
      selected.set(null);
      removing.set(null);
      filter.set("全部");
      view.set("时间轴");
      clear();
      const saved = pending.get(next);
      if (saved) {
        pending.delete(next);
        base = saved.base;
        conflict.set(saved.warning);
        touched.set(true);
        draft.set(saved.form);
      }
    });
  });
  cleanup(clear);
  return {
    view,
    filter,
    message,
    active,
    selected,
    visible,
    bindings,
    open,
    draft,
    change,
    cancel,
    touch,
    touched,
    conflict,
    asNew,
    save,
    removing,
    askRemove,
    remove,
    token,
    drop,
    chapter,
    chapterLabel,
    bind,
    unbind,
    busy,
    prepare,
    generate,
    preview,
    answer,
    adopt,
    clear,
  };
}
