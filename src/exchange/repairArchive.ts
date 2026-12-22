import type { book } from "../core/library.ts";
type Entry = { key: string; value: any };

// Only affect the matching public project's former catalog. Unrelated canon
// records and opaque source content stay intact on subsequent backup exports.
export function preserveRepairs(
  files: Record<string, Uint8Array>,
  old: Entry[],
  books: ReturnType<typeof book>[],
) {
  const retained = new Set<string>();
  const snapshots: Entry[] = [];
  const removed = new Map<string, Set<string>>();
  const prior = new Map(old.map((r) => [r.key, r.value]));
  const current = new Map(
    books.flatMap((b) =>
      b.studyProject
        ? [
            [
              b.studyProject.id,
              new Set(b.chapters.map((c) => c.studyChapterId)),
            ] as const,
          ]
        : [],
    ),
  );
  function retain(p: Entry["value"], writing = false) {
    const ids = current.get(p?.id);
    if (!ids || !Array.isArray(p?.chapters)) return;
    for (const c of p.chapters) {
      if (!Number.isSafeInteger(c?.id) || ids.has(c.id)) continue;
      const key = "content:" + c.id;
      if (prior.get(key)?.projectId !== p.id) continue;
      retained.add(key);
      if (writing) {
        const bid = "breakdown:" + p.id;
        if (!removed.has(bid)) removed.set(bid, new Set());
        removed.get(bid)!.add(String(c.id));
      }
    }
  }
  for (const r of old)
    if (String(r.key).startsWith("repair:" + r.value?.id + ":"))
      retain(r.value);
  for (const b of books) {
    const m = b.studyProject;
    if (!m?.repairHistory || m.legacyParser) continue;
    const p = prior.get("project:" + m.id);
    if (
      !p ||
      p.id !== m.id ||
      p.parserVersion === 2 ||
      p.visibility === "conversation"
    )
      continue;
    let stamp = Date.parse(m.updated) || Date.now();
    while (prior.has("repair:" + m.id + ":" + stamp)) stamp++;
    snapshots.push({ key: "repair:" + m.id + ":" + stamp, value: p });
    retain(p, true);
  }
  const path = "idb/agent-canon.json";
  if (removed.size && files[path]) {
    const table = JSON.parse(new TextDecoder().decode(files[path]));
    if (
      table?.db === "ew-agent-canon" &&
      table.store === "records" &&
      Array.isArray(table.records)
    ) {
      let changed = false;
      for (const r of table.records) {
        const match =
          typeof r?.key === "string" &&
          /^(card|fact):(breakdown:-?\d+):(.+)$/.exec(r.key);
        const v = r?.value;
        if (
          !match ||
          !v ||
          typeof v !== "object" ||
          (v.bookId && v.bookId !== match[2])
        )
          continue;
        const card = match[1] === "card";
        if (card && v.chapterId !== match[3]) continue;
        if (!removed.get(match[2])?.has(card ? v.chapterId : v.firstChapter))
          continue;
        v.status = "removed";
        if (card) v.deletedAt ??= Date.now();
        changed = true;
      }
      if (changed)
        files[path] = new TextEncoder().encode(JSON.stringify(table));
    }
  }
  return { retained, snapshots };
}
