import {chapterCounts} from "../core/wordCount.ts";
import {validPlanMeta} from "../core/queue.ts";
import { restoreWorkflow, workflowChapter, workflowInstruction } from "../core/workflowImport.ts";
import { versionInRow } from "./versionOwner.ts";
import { databasePayload, blankDraft } from "./databaseRows.ts";
import { importedHistory } from "./chapterVersions.ts";

import { recycledChapters } from "../core/recycle.ts";
import { book, chapter, decode, volumeOrder } from "../core/library.ts";
import { audiences, platforms, profileDefaults, type BookProfile } from "../core/bookProfile.ts";
import { readBookTags } from "../core/writingTags.ts";
import { updatedAt } from "../core/catalog.ts";
import { referenceCards, writeReferences } from "./portableReferences.ts";
import { mergePortableWords } from "./wordLibrary.ts";
import { mergeActorPositions } from "./characters.ts";
import { storyTargets } from "./stories.ts";
import { materialTargets } from "./materials.ts";
type Row = Record<string, any>;
function chapterInfo(row:Row){
  const created=typeof row.createTime==="number"||typeof row.createTime==="string"?new Date(row.createTime).getTime():NaN;
  const meta=validPlanMeta(row.planMeta)?row.planMeta:undefined;
  const summary=typeof row.summary==="string"?row.summary:"";
  return {
    ...(created>=0?{created}:{}),
    ...(summary||meta?{prosePlan:{summary,detail:"",expanded:false,...(meta?{planMeta:meta}:{})}}:{})
  };
}
function profileFrom(row: Row): BookProfile | undefined {
  if (!["category", "voice", "platform", "audience", "tags", "perspective", "intro", "createTime", "updateTime"].some(k => row[k] != null))
    return undefined;
  const info:BookProfile = profileDefaults();
  const time = (value: unknown) => {
    if (!value || (typeof value !== "string" && typeof value !== "number")) return 0;
    const t = new Date(value).getTime();
    return t > 0 ? t : 0;
  };
  const raw = String(row.platform ?? "").trim();
  if (raw) info.platform = platforms.find(([name, short]) => raw === name || raw.includes(short))?.[0] ?? "其他";
  if (row.perspective === "first" || String(row.perspective).includes("第一")) info.perspective = "第一人称";
  if (typeof row.audience === "string" && Object.hasOwn(audiences, row.audience))
    info.audience = row.audience as BookProfile["audience"];
  else if (typeof row.audience==="string"&&row.audience.trim()){
    info.audienceText=row.audience;
    info.audience=row.audience==="男频"?"male":row.audience==="女频"?"female":"pub";
  }
  if (typeof row.voice==="string"&&row.voice) info.voice=row.voice;
  info.category = typeof row.category === "string" ? row.category : "";
  info.tags = readBookTags(row.tags);
  info.intro = row.intro ?? row.summary ?? "";
  info.created = time(row.createTime);
  info.updated = time(row.updateTime) || info.created;
  return info;
}

// Only write edited fields. An imported row may use legacy enum names or carry fields we don't interpret.
function profileChanges(item: ReturnType<typeof book>, row: Row) {
  const profile = item.profile;
  if (!profile) return { intro: item.notes };
  const base = profileFrom(row);
  const result: Row = {};
  for (const key of [
    "platform",
    "audience",
    "perspective",
    "category",
    "tags",
    "intro",
  ] as const) {
    if (!base || JSON.stringify(base[key]) !== JSON.stringify(profile[key]))
      result[key] = profile[key];
  }
  if (profile.voice !== undefined && profile.voice !== base?.voice)
    result.voice = profile.voice;
  if (
    profile.audienceText !== undefined &&
    profile.audienceText !== base?.audienceText
  )
    result.audience = profile.audienceText;
  if (base?.audienceText && profile.audienceText === undefined)
    result.audience = profile.audience;
  if (!row.createTime && profile.created)
    result.createTime = new Date(profile.created).toISOString();
  const edited = updatedAt(item);
  if (
    edited > (base?.updated ?? 0) &&
    Number.isFinite(new Date(edited).getTime())
  )
    result.updateTime = new Date(edited).toISOString();
  return result;
}
export async function legacy(
  query: (sql: string) => Promise<Row[]>,
  source: string,
) {
  const check = await query("PRAGMA quick_check");
  if (check.length !== 1 || check[0].quick_check !== "ok")
    throw Error("数据库异常");
  const rows = async (table: string, order: string) => {
    const result: Row[] = [];
    for (;;) {
      const part = await query(
        "SELECT * FROM " +
          table +
          " ORDER BY " +
          order +
          " LIMIT 20 OFFSET " +
          result.length,
      );
      result.push(...part);
      if (part.length < 20) return result;
    }
  };
  const books = await rows("local_books", "id");
  const groups = (
    await query(
      "SELECT name FROM sqlite_schema WHERE type='table' AND name='local_book_groups'",
    )
  ).length
    ? await rows("local_book_groups", "sortNo,id")
    : [];
  const volumes = await rows("local_volumes", "sortNo,id");
  const chapters = await rows("local_chapters", "sortNo,id");
  const drafts = await rows("chapter_contents", "rowid");
  const versions = await rows("chapter_versions", "createdAt DESC,rowid");
  return legacyLibrary(
    { books, groups, volumes, chapters, drafts, versions },
    source,
  );
}

function indexRows(rows: Row[], key: string) {
  const result = new Map<string, Row[]>();
  for (const row of rows) {
    const id = String(row[key]);
    const bucket = result.get(id);
    if (bucket) bucket.push(row);
    else result.set(id, [row]);
  }
  return (id: unknown) => result.get(String(id)) ?? [];
}

export function legacyLibrary(
  tables: Record<
    "books" | "groups" | "volumes" | "chapters" | "drafts" | "versions",
    Row[]
  >,
  source: string,
) {
  const visibleGroups = tables.groups
    .filter((g) => g.deletedAt == null)
    .map(databasePayload)
    .filter((g) => !g.deletedAt && g.title?.trim());
  const groupById = new Map(visibleGroups.map((g) => [String(g.id), g]));
  const unassigned = new Map(groupById);
  const groupRecord = (g: Row) => ({ id: g.id, payload: JSON.stringify(g) });
  const active = (rows: Row[]) => rows.filter((r) => r.deletedAt == null);
  const volumes = indexRows(active(tables.volumes), "bookId");
  const chapters = indexRows(active(tables.chapters), "bookId");
  const drafts = indexRows(tables.drafts, "chapterId");
  const versions = indexRows(tables.versions, "chapterId");
  const result = active(tables.books).map((r) => {
    const vols = volumes(r.id);
    const items = chapters(r.id);
    const byVolume = indexRows(items, "volumeId");
    const payload = databasePayload(r);
    const directory = vols.map(databasePayload);
    const group = groupById.get(String(payload.groupId));
    if (group) unassigned.delete(String(group.id));
    const b = {
      ...book(1),
      profile: profileFrom(payload),
      name: r.title,
      originalGroup: group?.title ?? "",
      originalCover: payload.coverUrl ?? "",
      notes: payload.intro ?? payload.summary ?? "",
      volumeNames: directory.map((v) => v.title),
      legacy: {
        source,
        book: r,
        volumes: vols,
        groups: group ? [groupRecord(group)] : [],
      },
    };
    b.chapters = [];
    const outlines: Row[] = [];
    for (const v of directory)
      for (const row of byVolume(v.id)) {
        const outline = databasePayload(row);
        const records = drafts(row.id).filter(
          (d) => String(d.bookId) === String(r.id),
        );
        if (records.length > 1) throw Error("正文缺失或多版本");
        if (!records.length) {
          if (drafts(row.id).length) throw Error("正文与目录归属不符");
          const blank = blankDraft(payload, outline);
          records.push({ ...blank, payload: JSON.stringify(blank) });
        }
        const draft = databasePayload(records[0]);
        if (records[0].conflict || draft.conflict || draft.workflowPreview)
          throw Error("冲突稿");
        const history = versions(row.id).filter((h) =>
          versionInRow(h, r.id, row.id, draft.userId),
        );
        outlines.push(outline);
        const c = {
          ...chapter(1),
          volume: v.title,
          title: outline.title,
          ...chapterInfo(outline),
          formatted:
            draft.contentJson?.type === "doc" &&
            draft.contentJson.content?.length
              ? { body: draft.textContent, doc: draft.contentJson }
              : null,
          body: draft.textContent,
          rich: draft.contentJson ?? null,
          ...importedHistory(
            history.map((h) => ({
              createdAt: h.createdAt,
              ...JSON.parse(h.payload),
            })),
            draft,
          ),
          legacy: { chapter: row, draft: records[0], versions: history },
        };
        if (String(row.id) === String(r.lastChapterId ?? payload.lastChapterId))
          b.index = b.chapters.length;
        b.chapters.push(c);
      }
    if (b.chapters.length !== items.length) throw Error("缺卷");
    restoreWorkflow(b, payload, directory, outlines);

    return b;
  });
  // Legacy snapshots keep source rows with their book. Carry unassigned groups once.
  if (result.length)
    for (const g of unassigned.values())
      result[0].legacy.groups.push(groupRecord(g));
  return decode(
    JSON.stringify({
      books: result,
      groupNames: [...new Set(visibleGroups.map((g) => g.title))],
      index: 0,
    }),
  );
}

export function readTransfer(raw: string) {
  const input = JSON.parse(raw);
  if (input?.version !== 1 || !input.book) return decode(raw);
  const vols: Row[] = input.volumes,
    chapters: Row[] = input.chapters;
  const b = {
    ...book(1),
    profile: profileFrom(input.book),
    originalCover: input.book.coverUrl ?? "",
    name: input.book.title,
    notes: input.book.intro ?? "",
    volumeNames: vols.map((v) => v.title),
    legacy: {
      book: { id: input.book.id, payload: JSON.stringify(input.book) },
      volumes: vols.map((v) => ({ id: v.id, payload: JSON.stringify(v) })),
      reference: input.reference,
    },
  };
  b.chapters = [];
  const outlines:Row[]=[];
  const extra = input.inkboat;
  if (extra?.version === 1) {
    b.cards = extra.cards;
    b.jot = extra.jot;
    if (typeof extra.notes === "string") b.notes = extra.notes;
  }
  for (const v of vols)
    for (const item of chapters.filter(
      (x) => String(x.volumeId) === String(v.id),
    )) {
      const { contentJson, textContent, ...meta } = item;
      outlines.push(meta);
      const c = {
        ...chapter(1),
        volume: v.title,
        title: item.title,
        ...chapterInfo(item),
        body: textContent,
        rich: contentJson ?? null,
        formatted:
          contentJson?.type === "doc"
            ? { body: textContent, doc: contentJson }
            : null,
        legacy: {
          chapter: {
            id: item.id,
            volumeId: v.id,
            payload: JSON.stringify(meta),
          },
        },
      };
      if (
        item.id != null &&
        String(input.book.lastChapterId) === String(item.id)
      )
        b.index = b.chapters.length;
      if (extra?.version === 1) {
        const records = extra.versions.filter(
          (r: Row) => String(r.id) === String(item.id),
        );
        if (records.length !== 1) throw Error("历史关联异常");
        c.history = records[0].history;
        c.formats = records[0].formats;
        if (records[0].versionMeta !== undefined) c.versionMeta = records[0].versionMeta;
        if (records[0].versionBase !== undefined) c.versionBase = records[0].versionBase;
      }
      b.chapters.push(c);
    }
  if (b.chapters.length !== chapters.length) throw Error("缺卷");
  restoreWorkflow(b,input.book,vols,outlines);
  if (input.reference != null) {
    const cards = referenceCards(input.reference, String(input.book.id), b);
    if (extra?.version !== 1) b.cards = cards;
    else {
      mergePortableWords(b.cards,cards);
      mergeActorPositions(b.cards,cards);
    }
  }
  return decode(JSON.stringify({ books: [b], index: 0 }));
}
export function compatible(b: ReturnType<typeof book>) {
  const source = (b as typeof b & { legacy?: Row }).legacy;
  const meta = JSON.parse(source?.book?.payload ?? "{}");
  const id = source?.book?.id ?? 1;
  const volumes: Row[] = (source?.volumes ?? []).flatMap((v: Row) => {
    const original = JSON.parse(v.payload);
    const alias = b.volumeAliases?.find(item => item.source === (v.wasRemoved ? v.source : original.title));
    if (alias?.title === null) return [];
    return [{...original, ...(v.sortNo!=null?{sortNo:v.sortNo}:{}), title: alias?.title ?? original.title, id: v.id, bookId: String(id)}];
  });
  const existing = b.chapters.map(
    (c) => (c as typeof c & { legacy?: Row }).legacy?.chapter,
  );
  const ids = new Set(existing.map((r) => String(r?.id)));
  for (const c of recycledChapters(b))
    ids.add(String((c as typeof c & {legacy?: Row}).legacy?.chapter?.id));
  let next = 1;
  for (const title of [
    ...(b.volumeNames ?? []),
    ...b.chapters.map((c) => c.volume),
  ]) {
    if (volumes.some((v) => v.title === title)) continue;
    while (volumes.some((v) => String(v.id) === String(next))) next++;
    volumes.push({
      id: next++,
      bookId: String(id),
      title,
      type: "volume",
      sortNo: volumes.length + 1,
    });
  }
  const order = volumeOrder(b);
  for (const v of volumes) {
    const plan=b.prosePlan?.volumes.find(row=>row.title===v.title);
    if(plan&&!source?.volumes?.some((row:Row)=>String(row.id)===String(v.id))){
      const {title,summary,...meta}=plan;
      v.summary=summary;
      v.planMeta={...meta,chapters:[]};
    }
    const override=b.materials?.volumes?.find(row=>row.title===v.title);
    if(override)v.summary=override.summary;
  }
  const originalOrder = volumes.map((v) => v.id);
  volumes.sort((a, b) => order.indexOf(a.title) - order.indexOf(b.title));
  if (volumes.some((v, i) => v.id !== originalOrder[i]))
    volumes.forEach((v, i) => (v.sortNo = i + 1));
  const chapters = b.chapters.map((c, i) => {
    const row = existing[i];
    while (ids.has(String(next))) next++;
    const chapterId = row?.id ?? next++;
    const volume =
      volumes.find(
        (v) => String(v.id) === String(row?.volumeId) && v.title === c.volume,
      ) ?? volumes.find((v) => v.title === c.volume)!;
    const previous=JSON.parse(row?.payload ?? "{}");
    return {
      ...previous,
      id: chapterId,
      bookId: String(id),
      volumeId: String(volume.id),
      type: "chapter",
      sortNo: i + 1,
      title: c.title,
      ...(c.created!==undefined&&!row?.payload?{createTime:new Date(c.created).toISOString()}:{}),
      ...(c.prosePlan?{summary:c.prosePlan.summary,...(c.prosePlan.planMeta?{planMeta:c.prosePlan.planMeta}:{})}:{}),
      ...(b.prosePlan?workflowChapter(c,previous,i):{}),
      textContent: c.body,
      wordCount: chapterCounts(c).wordCount,
      textWordCount: chapterCounts(c).textWordCount,
      contentJson:
        c.formatted?.body === c.body
          ? c.formatted.doc
          : {
              type: "doc",
              content: c.body.split("\n").map((text) => ({
                type: "paragraph",
                content: text ? [{ type: "text", text }] : [],
              })),
            },
    };
  });
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    book: {
      ...meta,
      ...(!source?workflowInstruction(b):{}),
      ...profileChanges(b, meta),
      ...(b.coverOverride != null ? { coverUrl: b.coverOverride } : {}),
      id,
      title: b.name,
      wordCount: chapters.reduce((sum,c)=>sum+c.wordCount,0),
      textWordCount: chapters.reduce((sum,c)=>sum+c.textWordCount,0),
      lastChapterId: chapters[b.index]?.id ?? null,
    },
    volumes,
    chapters,
    reference: source?.reference,
  };
}

// Keep v1 IDs scoped to the transfer. Extra local metadata follows exported chapter IDs.
export function singleBook(b: ReturnType<typeof book>, includeReferences = false) {
  const result = compatible(b);
  const cards = b.cards.map(({referenceId,reviewedGroup,...local})=>local);
  if (includeReferences || b.stories || b.materials || b.cards.some(c=>c.materialId!==undefined||c.canvasPosition||c.kind==="词库"))
    result.reference = writeReferences(String(result.book.id), cards, result.reference,
      storyTargets(b,result.chapters.map(c=>c.id)),materialTargets(b,result.chapters.map(c=>c.id)));
  return {
    ...result,
    inkboat: {
      version: 1,
      cards,
      jot: b.jot,
      ...(b.profile ? { notes: b.notes } : {}),
      versions: result.chapters.map((chapter, i) => ({
        id: chapter.id,
        history: b.chapters[i].history,
        formats: b.chapters[i].formats,
        ...(b.chapters[i].versionMeta ? {versionMeta:b.chapters[i].versionMeta} : {}),
        ...(b.chapters[i].versionBase !== undefined ? {versionBase:b.chapters[i].versionBase} : {}),
      })),
    },
  };
}
