// The original ZIP keeps dismissed highlighter names in a book-keyed local
// setting. Preserve untouched books and do not import global editor settings.
const key = "ew-writing-entity-highlight-dismissed";
export function reservedHighlightIds(settings: Record<string, unknown>) {
  const raw = settings[key];
  if (raw === undefined) return [];
  const parsed = JSON.parse(String(raw));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
    throw Error("高亮记录格式异常");
  return Object.keys(parsed).filter(
    (id) => Number.isSafeInteger(Number(id)) && Number(id) !== 0,
  );
}
export function highlightPreferences(settings: Record<string, unknown>) {
  const raw = settings[key];
  const parsed = () => {
    if (raw === undefined) return {};
    if (typeof raw === "string") {
      try {
        const value = JSON.parse(raw);
        if (value && typeof value === "object" && !Array.isArray(value))
          return value as Record<string, unknown>;
      } catch {}
    }
    return null;
  };
  const names = parsed();
  let dirty = false;
  function read(book: string) {
    const value = names && Object.hasOwn(names, book) ? names[book] : null;
    if (!Array.isArray(value)) return;
    const clean = Array.from(
      new Set(
        value
          .filter((v): v is string => typeof v === "string")
          .map((v) => v.trim())
          .filter(Boolean),
      ),
    );
    if (clean.length) return clean;
  }
  function save(book: string, dismissed?: string[]) {
    if (dismissed === undefined) return;
    if (!names) throw Error("原备份高亮记录无法读取，请保留原文件");
    const original = read(book);
    if (
      dismissed.length === (original?.length ?? 0) &&
      dismissed.every((n, i) => n === original?.[i])
    )
      return;
    if (dismissed.length)
      Object.defineProperty(names, book, {
        value: dismissed,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    else delete names[book];
    dirty = true;
  }
  function finish() {
    if (dirty) settings[key] = JSON.stringify(names);
    return dirty;
  }
  return { read, save, finish };
}
