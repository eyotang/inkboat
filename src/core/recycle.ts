import { validWorkflowVolume, type WorkflowVolume } from "./workflowVolume.ts";
export type Recycled<C> = {
  kind: "volume" | "chapter";
  volume: string;
  positions: number[];
  rows: { at: number; chapter: C }[];
  selected: number;
  removedAt: number;
  sourceVolume?: string;
  volumeSummary?: string;
  volumePlan?: WorkflowVolume;
};

// Keep original volume titles immutable. They refer to rows in a preserved
// source archive, including rows with identical names and different IDs.
export type VolumeAlias = { source: string; title: string | null };

export function recycledChapters<C>(book: {
  sectionTrash?: Recycled<C>[];
}): C[] {
  return (book.sectionTrash ?? []).flatMap((item) =>
    item.rows.map((row) => row.chapter),
  );
}

function positions(indices: number[]) {
  return indices.every(
    (at, i) =>
      Number.isSafeInteger(at) && at >= 0 && (!i || at > indices[i - 1]),
  );
}

export function validateRecycle<
  C extends { volume: string; step?: unknown },
>(book: { sectionTrash?: Recycled<C>[]; volumeAliases?: VolumeAlias[] }) {
  const sources = new Set<string>();
  if (book.volumeAliases !== undefined) {
    if (!Array.isArray(book.volumeAliases)) throw Error("原卷名异常");
    for (const alias of book.volumeAliases) {
      if (
        !alias ||
        typeof alias.source !== "string" ||
        !(typeof alias.title === "string" || alias.title === null) ||
        sources.has(alias.source)
      )
        throw Error("原卷名异常");
      sources.add(alias.source);
    }
  }
  if (book.sectionTrash === undefined) return;
  if (!Array.isArray(book.sectionTrash)) throw Error("章节回收站异常");
  for (const item of book.sectionTrash) {
    if (
      !item ||
      !["chapter", "volume"].includes(item.kind) ||
      typeof item.volume !== "string" ||
      (item.volumeSummary !== undefined &&
        (item.kind !== "volume" ||
          typeof item.volumeSummary !== "string" ||
          item.volumeSummary.length > 150000)) ||
      (item.volumePlan !== undefined &&
        (item.kind !== "volume" ||
          !validWorkflowVolume(item.volumePlan) ||
          item.volumePlan.title !== item.volume)) ||
      !Number.isSafeInteger(item.removedAt) ||
      item.removedAt < 0 ||
      !Number.isFinite(new Date(item.removedAt).getTime()) ||
      !Number.isSafeInteger(item.selected) ||
      item.selected < 0 ||
      !Array.isArray(item.positions) ||
      !item.positions.length ||
      !positions(item.positions) ||
      !Array.isArray(item.rows) ||
      (item.kind === "chapter" && item.rows.length !== 1) ||
      item.rows.some(
        (row) =>
          !row?.chapter ||
          row.chapter.volume !== item.volume ||
          row.chapter.step != null,
      ) ||
      !positions(item.rows.map((row) => row.at))
    )
      throw Error("章节回收站异常");
    if (
      item.sourceVolume !== undefined &&
      (item.kind !== "volume" ||
        !sources.delete(item.sourceVolume) ||
        !book.volumeAliases?.some(
          (a) => a.source === item.sourceVolume && a.title === null,
        ))
    )
      throw Error("原卷名异常");
  }
}
