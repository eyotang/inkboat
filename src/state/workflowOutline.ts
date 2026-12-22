import { computed, effect, signal } from "nsh";
import { volumeOrder } from "../core/library";
import { volumeSummary, setVolumeSummary } from "../core/materialVolumes";
import {
  renameSection,
  sectionAt,
  sectionTitle,
  checkSection,
  type Section,
} from "../core/sections";
import type { Session } from "./session";

type Book = ReturnType<Session["b"]>;
type Chapter = Book["chapters"][number];
type Edit = {
  owner: Book;
  item: Section;
  kind: "chapter" | "volume" | "beats";
  original: string;
};
function outlineLines(c: Chapter) {
  const p = c.prosePlan;
  const source = p?.detail.trim();
  const rows = source
    ? source
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter(Boolean)
    : (p?.planMeta?.beats.slice() ?? []);
  const last = rows.at(-1);
  const endHook =
    last && /^章末钩子[：:]/.test(last) ? rows.pop()!.slice(5).trim() : "";
  const beats = rows.map((s) => s.replace(/^\d+[.、]\s*/, ""));
  while (beats.length < 3) beats.push("");
  return { beats, endHook };
}
export function createWorkflowOutline(session: Session) {
  const { b, edit, ready, failed } = session;
  const titlesLocked = session.access.structureLocked;
  const draft = signal<Edit | null>(null),
    error = signal("");
  const title = signal(""),
    summary = signal(""),
    beats = signal<string[]>([]),
    hook = signal("");
  const rows = computed(() => beats().length);
  const editing = () => draft()?.kind;
  const chapter = () => draft()?.item.rows[0]?.chapter;
  const unchanged = (item: Section) =>
    JSON.stringify([
      item.volume,
      item.kind === "chapter"
        ? [item.rows[0].chapter.title, item.rows[0].chapter.prosePlan]
        : volumeSummary(b(), item.volume),
    ]);
  const locked = (c: Chapter) => !!c.step || session.access.contentLocked(c);
  const volumes = () =>
    volumeOrder(b()).map((name, i) => ({
      name,
      i,
      summary: volumeSummary(b(), name),
      target: b().prosePlan?.volumes.find((v) => v.title === name),
      chapters: b().chapters.flatMap((c, n) =>
        c.volume === name ? [{ c, n }] : [],
      ),
    }));
  function cancel() {
    draft.set(null);
    beats.set([]);
    error.set("");
  }
  effect(() => {
    const d = draft();
    if (d && d.owner !== b()) cancel();
  });
  function begin(kind: Edit["kind"], index: number) {
    if (draft()) return error.set("请先保存或取消当前修改");
    const owner = b(),
      item = sectionAt(owner, kind === "volume" ? "volume" : "chapter", index);
    if (!item) return;
    error.set("");
    if (item.kind === "volume") {
      title.set(item.volume);
      summary.set(volumeSummary(owner, item.volume));
    } else {
      const c = item.rows[0].chapter;
      title.set(c.title);
      summary.set(c.prosePlan?.summary ?? "");
      if (kind === "beats") {
        const data = outlineLines(c);
        beats.set(data.beats);
        hook.set(data.endHook);
      }
    }
    draft.set({ owner, item, kind, original: unchanged(item) });
  }
  function save() {
    const d = draft();
    if (!d || !ready() || failed()) return;
    const { owner, kind, item } = d;
    if (b() !== owner || d.original !== unchanged(item))
      return error.set("大纲已经变化，请取消后重新编辑");
    if (item.rows.some((r) => locked(r.chapter)))
      return error.set("正在写入本章，请稍后再编辑");
    // Non-writing chapters may still receive author outlines. Keep their
    // exact titles (including whitespace) while the directory is reserved.
    const rename = kind !== "beats" && !titlesLocked(owner);
    if (kind !== "beats" && !rename && title() !== sectionTitle(item))
      return error.set("请先暂停生成，再修改章名或卷名");
    const name = rename ? title().trim() : sectionTitle(item),
      synopsis = summary().trim();
    const conflict = checkSection(owner, item, rename ? name : undefined);
    if (conflict) return error.set(conflict);
    if ([name, synopsis, hook(), ...beats()].some((s) => s.includes("\0")))
      return error.set("请移除无效字符");
    if (synopsis.length > 150000) return error.set("内容过长，请精简大纲");
    const lines = beats()
      .map((s) => s.trim())
      .filter(Boolean);
    if (kind === "beats") {
      if (lines.length < 3 || lines.length > 10)
        return error.set("细纲需要 3 至 10 拍");
      if ([...lines, hook()].some((s) => s.length > 80 || /[\r\n]/.test(s)))
        return error.set("每拍和章末钩子限一行 80 字");
    }
    edit(() => {
      if (rename) renameSection(owner, item, name);
      if (kind === "volume") setVolumeSummary(owner, name, synopsis);
      else {
        const c = item.rows[0].chapter;
        const plan = (c.prosePlan ??= {
          summary: "",
          detail: "",
          expanded: false,
        });
        if (kind === "chapter") {
          plan.summary = synopsis;
          if (
            rename &&
            c.workflowId &&
            owner.workflow?.currentChapterId === c.workflowId
          )
            owner.workflow.currentChapterTitle = name;
        } else {
          plan.detail = [
            ...lines.map((s, i) => i + 1 + ". " + s),
            ...(hook().trim() ? ["章末钩子：" + hook().trim()] : []),
          ].join("\n");
          plan.expanded = true;
          // Hand-picked beats supersede any agent beats but keep the cast.
          if (plan.planMeta) plan.planMeta = { ...plan.planMeta, beats: [] };
        }
        plan.outlineSource = "user";
      }
    });
    cancel();
  }
  return {
    volumes,
    titlesLocked,
    locked,
    draft,
    editing,
    chapter,
    begin,
    title,
    summary,
    beats,
    hook,
    rows,
    error,
    save,
    cancel,
  };
}
