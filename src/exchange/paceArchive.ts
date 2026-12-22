import { resultDetails } from "../core/studyResults.ts";
import { readRecipes } from "./recipeArchive.ts";
import { paceFromCard } from "../core/indexCard.ts";
import { digest } from "./digest.ts";
import { paragraphs } from "../core/analysis.ts";
import { projectId } from "../core/studyCheckpoint.ts";
import type { book, chapter } from "../core/library.ts";

type Row = Record<string, any>;
const hash = (v: unknown) =>
  digest(new TextEncoder().encode(JSON.stringify(v)));
const list = (v: unknown): Row[] => (Array.isArray(v) ? v : []);
// Project fields used by the chart and results reader. Raw agent records remain in the archive.
export function paceArchive(files: Record<string, Uint8Array>) {
  function table(name: string) {
    const raw = files["idb/agent-" + name + ".json"];
    if (!raw) return [];
    const data = JSON.parse(new TextDecoder().decode(raw));
    return data?.db === "ew-agent-" + name && data.store === "records"
      ? list(data.records)
      : [];
  }
  const cards = new Map<string, Row>(),
    threads = new Map<number, [number, number][]>();
  const author = table("author");
  const recipes = readRecipes(author);
  const overrides = new Map(
    author
      .filter((r) => r?.key?.startsWith?.("thread-override:breakdown:"))
      .map((r) => [r.key, r.value?.status]),
  );
  for (const row of table("canon")) {
    const v = row?.value,
      k = row?.key;
    if (!v || typeof k !== "string") continue;
    if (
      k.startsWith("card:") &&
      v.status === "active" &&
      typeof v.chapterId === "string" &&
      (!v.bookId || k === "card:" + v.bookId + ":" + v.chapterId)
    )
      cards.set(k, v);
    if (!k.startsWith("thread:breakdown:") || typeof v.threadId !== "string")
      continue;
    const pid = Number(k.split(":")[2]),
      bid = "breakdown:" + pid;
    if (
      !projectId(pid) ||
      k !== "thread:" + bid + ":" + v.threadId ||
      (v.bookId && v.bookId !== bid)
    )
      continue;
    const key = "thread-override:" + bid + ":" + v.threadId;
    if ((overrides.has(key) ? overrides.get(key) : v.status) !== "paid")
      continue;
    const a = Number(v.plantedChapter),
      b = Number(v.paidChapter);
    if (
      !projectId(a) ||
      !projectId(b) ||
      String(a) !== v.plantedChapter ||
      String(b) !== v.paidChapter
    )
      continue;
    if (!threads.has(pid)) threads.set(pid, []);
    threads.get(pid)!.push([a, b]);
  }
  function attach(
    bid: string,
    id: string,
    c: ReturnType<typeof chapter>,
    draft?: Row,
  ) {
    const value = cards.get("card:" + bid + ":" + id);
    if (!value || value.chapterId !== id) return;
    if (
      value.sourceRevision != null &&
      value.sourceRevision !==
        hash(
          draft
            ? [draft.localVersion, draft.title, draft.textContent]
            : [c.title, paragraphs(c.body).join("\n")],
        )
    )
      return;
    const key = hash({ 章题: c.title, 正文: c.body });
    if (!draft) c.studyIndexKey = key;
    const data = value.card;
    if (!data || typeof data !== "object" || Array.isArray(data)) return;
    if (c.agentPace?.document && c.agentPace.key === key) return;
    c.agentPace = paceFromCard(data, key);
    if (!draft) c.agentPace.details = resultDetails(data);
  }
  return {
    manuscript(
      bid: unknown,
      id: unknown,
      draft: Row | undefined,
      c: ReturnType<typeof chapter>,
    ) {
      if (draft) attach(String(bid), String(id), c, draft);
    },
    study(projects: ReturnType<typeof book>[]) {
      for (const p of projects) {
        const meta = p.studyProject!;
        const saved = recipes.get(meta.id);
        if (saved) meta.recipes = saved;
        const paid = threads.get(meta.id);
        if (paid) meta.paidThreads = paid;
        for (const c of p.chapters)
          attach("breakdown:" + meta.id, String(c.studyChapterId), c);
      }
    },
  };
}
