import { chapter, type book } from "./library.ts";
import { paragraphs } from "./analysis.ts";
import { nextStudyId } from "./studyCheckpoint.ts";
import {
  currentFingerprint,
  studyRevision,
  type StudyDigest,
} from "./studyFingerprint.ts";
import { parseSections } from "./referenceText.ts";

type Book = ReturnType<typeof book>;
type Chapter = Book["chapters"][number];
export const repairNote =
  "已修复分章。未改变章节的拆书结果继续复用，受影响的旧章节卡和原目录保留在修复历史中。请按新目录补拆缺少的章节。";

// Prepare a detached replacement. Repeated identical chapters consume distinct
// old entries in catalog order, as in reference_import.rs reference_append.
export function* prepareRepair(
  owner: Book,
  hash: StudyDigest,
  reserved: Set<number>,
) {
  const meta = owner.studyProject;
  if (!owner.studySource || !meta?.legacyParser)
    throw Error("此项目无需修复分章");
  const buckets = new Map<string, { items: Chapter[]; next: number }>();
  const key = (title: string, body: string) =>
    hash(JSON.stringify([title, body]));
  const text: string[] = [];
  for (const [i, c] of owner.chapters.entries()) {
    if (c.step) throw Error("请先完成或跳过逐章队列");
    const body = paragraphs(c.body).join("\n"),
      id = key(c.title, body);
    let bucket = buckets.get(id);
    if (!bucket) {
      bucket = { items: [], next: 0 };
      buckets.set(id, bucket);
    }
    bucket.items.push(c);
    if (c.studyChapterId) reserved.add(c.studyChapterId);
    text.push(c.title + "\n" + body + "\n");
    if ((i + 1) % 8 === 0)
      yield "核对旧书 · " + (i + 1) + "/" + owner.chapters.length;
  }
  yield "识别章节";
  const importNotes: string[] = [];
  const items = yield* parseSections(text.join("\n"), importNotes);
  if (!items.length || items.length > 20000)
    throw Error("章节数量无效，原目录未修改");
  const chapters: Chapter[] = [];
  let reused = 0;
  for (const [i, part] of items.entries()) {
    if (part.text.length > 120000 && Array.from(part.text).length > 120000)
      throw Error("章节过长，请重新分章");
    const body = paragraphs(part.text).join("\n");
    const bucket = buckets.get(key(part.title, body));
    const old = bucket?.items[bucket.next++];
    if (old) {
      chapters.push(old);
      reused++;
    } else {
      let id = nextStudyId();
      while (reserved.has(id)) id = nextStudyId();
      reserved.add(id);
      chapters.push({
        ...chapter(i + 1),
        title: part.title,
        body,
        volume: part.volume,
        studyChapterId: id,
      });
    }
    if ((i + 1) % 8 === 0) yield "保存章节 · " + (i + 1) + "/" + items.length;
  }
  const changed =
    chapters.length !== owner.chapters.length ||
    chapters.some((c, i) => owner.chapters[i] !== c);
  const at = chapters.indexOf(owner.chapters[owner.index]);
  const index = at < 0 ? Math.min(owner.index, chapters.length - 1) : at;
  const sourceHash = currentFingerprint(owner, hash)?.sourceHash;
  const normalizedHashV2 = hash(
    items.map((p) => (p.title + p.text).replace(/\s/g, "")).join(""),
  );
  const revision = studyRevision({ ...owner, chapters }, hash);
  const updated = new Date().toISOString();
  const retained = new Set(chapters);
  const history = JSON.stringify({
    time: updated,
    title: owner.name,
    catalog: owner.chapters.map((c) => ({
      title: c.title,
      id: c.studyChapterId,
    })),
    removed: owner.chapters.filter((c) => !retained.has(c)),
    runs: owner.runs.filter((r) => r.study),
  });
  const studyProject = {
    ...meta,
    legacyParser: undefined,
    repairNote,
    importNotes,
    repairHistory: history,
    updated,
    fingerprint: { revision, normalizedHashV2, sourceHash },
  };
  return { chapters, index, studyProject, reused, changed };
}
