type Row = Record<string, any>;
export function databasePayload(row: Row) {
  const v = JSON.parse(row.payload);
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw Error("无效的数据库记录");
  for (const key of [
    "id",
    "bookId",
    "volumeId",
    "chapterId",
    "storageKey",
    "userId",
    "title",
    "groupId",
    "deletedAt",
    "sortNo",
    "createdAt",
  ]) {
    if (!(key in row)) continue;
    if (key in v && String(v[key] ?? "") !== String(row[key] ?? ""))
      throw Error("目录与正文编号或元数据不符");
    v[key] = row[key];
  }
  return v as Row;
}
export function blankDraft(book: Row, c: Row) {
  if (c.wordCount !== 0 || c.textWordCount)
    throw Error("章节缺少正文，无法确认是零字章，已停止导入以防内容缺失");
  const userId = String(book.ownerUserId ?? "") || "guest";
  return {
    storageKey: [userId, c.bookId, c.id].join(":"),
    userId,
    bookId: c.bookId,
    chapterId: c.id,
    title: c.title,
    textContent: "",
    contentJson: null,
    localVersion: 0,
    dirty: true,
    localOnly: true,
    conflict: false,
    updatedAt: 0,
    lastBackedUpAt: 0,
  };
}
