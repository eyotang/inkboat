// Early local exports stored only the chapter number. Where an identity is
// present it must agree with the draft, including the SQLite JSON payload.
export function matchesVersion(
  row: Record<string, unknown>,
  book: unknown,
  chapter: unknown,
  user: unknown,
) {
  const agrees = (value: unknown, expected: unknown) =>
    value === undefined ||
    ((typeof value === "string" || typeof value === "number") &&
      String(value).trim().length > 0 &&
      expected != null &&
      String(value) === String(expected));
  return (
    agrees(row.bookId, book) &&
    agrees(row.chapterId, chapter) &&
    agrees(row.userId, user)
  );
}

export function versionInRow(
  row: Record<string, unknown>,
  book: unknown,
  chapter: unknown,
  user: unknown,
) {
  return (
    String(row.chapterId) === String(chapter) &&
    matchesVersion(row, book, chapter, user) &&
    matchesVersion(JSON.parse(String(row.payload)), book, chapter, user)
  );
}
