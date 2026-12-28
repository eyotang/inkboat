export type BookQuery = { title: string; author: string };
export type BookRecord = {
  title: string;
  author: string;
  year: string;
  source: string;
  rights: string;
  work?: string;
};
export const rightsNotice = "仅书目元数据，作品版权与阅读许可请另行核实";
const workId = /^OL[1-9]\d{0,13}W$/;
const text = (value: unknown, max = 240) =>
  typeof value === "string" &&
  value.length <= max &&
  !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)
    ? value.trim()
    : "";
export function workLink(row: BookRecord) {
  return row.work && workId.test(row.work)
    ? "https://openlibrary.org/works/" + row.work
    : "";
}
export function citation(row: BookRecord) {
  return [
    row.author || "作者未详",
    "《" + row.title + "》",
    row.year,
    row.source,
    row.rights,
    workLink(row),
  ]
    .filter(Boolean)
    .join(" · ");
}
export function queryURL(q: BookQuery, page = 1) {
  const title = text(q.title, 120),
    author = text(q.author, 100);
  if (
    (!title && !author) ||
    title !== q.title.trim() ||
    author !== q.author.trim() ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > 50
  )
    throw Error("请输入有效的书名或作者");
  const params = [
    title && "title=" + encodeURIComponent(title),
    author && "author=" + encodeURIComponent(author),
    "fields=key,title,author_name,first_publish_year",
    "limit=12",
    "page=" + page,
  ];
  return (
    "https://openlibrary.org/search.json?" + params.filter(Boolean).join("&")
  );
}
export const entryKey = (r: BookRecord) =>
  r.work || JSON.stringify([r.title, r.author, r.year, r.source]);
export function parseMetadata(input: unknown) {
  const source = input as {
    docs?: Record<string, unknown>[];
    numFound?: number;
    num_found?: number;
  };
  if (!Array.isArray(source?.docs) || source.docs.length > 12)
    throw Error("书目响应不完整");
  const entries = new Map<string, BookRecord>();
  for (const item of source.docs) {
    const work = text(item?.key, 40).replace(/^\/works\//, "");
    const title = text(item?.title, 400);
    if (!workId.test(work) || !title) continue;
    const author = Array.isArray(item.author_name)
      ? item.author_name
          .slice(0, 4)
          .map((v) => text(v, 100))
          .filter(Boolean)
          .join("、")
      : "";
    const year =
      Number.isInteger(item.first_publish_year) &&
      /^[1-9]\d{0,3}$/.test(String(item.first_publish_year))
        ? String(item.first_publish_year)
        : "";
    entries.set(work, {
      work,
      title,
      author,
      year,
      source: "Open Library",
      rights: rightsNotice,
    });
  }
  if (source.docs.length && !entries.size) throw Error("没有可核对的书目记录");
  const count = source.numFound ?? source.num_found;
  return {
    rows: [...entries.values()],
    total:
      typeof count === "number" && Number.isSafeInteger(count) && count >= 0
        ? count
        : entries.size,
  };
}
export function parseCatalogue(raw: string) {
  const data = JSON.parse(raw.replace(/^\uFEFF/, ""));
  if (
    data?.format !== "inkboat-catalog/1" ||
    Object.keys(data).some((k) => k !== "format" && k !== "books") ||
    !Array.isArray(data.books) ||
    !data.books.length ||
    data.books.length > 500
  )
    throw Error("请选择 1 至 500 条的书目文件");
  return data.books.map((row: BookRecord) => {
    if (
      !row ||
      Object.keys(row).some(
        (k) => !["title", "author", "source", "year", "rights"].includes(k),
      ) ||
      !text(row.title, 400) ||
      !text(row.author, 400) ||
      !text(row.source, 120) ||
      !text(row.rights, 200) ||
      (row.year !== undefined &&
        (typeof row.year !== "string" || !/^\d{4}$/.test(row.year)))
    )
      throw Error("缺少书目信息或含非书目字段");
    return {
      title: row.title.trim(),
      author: row.author.trim(),
      source: "本地书目 · " + row.source.trim(),
      year: row.year ?? "",
      rights: "提供方声明 · " + row.rights.trim(),
    };
  }) as BookRecord[];
}
export function validateCatalogue(rows?: BookRecord[]) {
  if (rows === undefined) return;
  if (
    !Array.isArray(rows) ||
    rows.length > 1000 ||
    rows.some(
      (r) =>
        !r ||
        Object.keys(r).some(
          (k) =>
            !["title", "author", "source", "year", "rights", "work"].includes(
              k,
            ),
        ) ||
        !text(r.title, 400) ||
        typeof r.author !== "string" ||
        r.author !== text(r.author, 410) ||
        typeof r.year !== "string" ||
        !/^(?:\d{1,4})?$/.test(r.year) ||
        !text(r.source) ||
        !text(r.rights) ||
        (r.work !== undefined
          ? typeof r.work !== "string" ||
            !workId.test(r.work) ||
            r.source !== "Open Library" ||
            r.rights !== rightsNotice
          : !r.source.startsWith("本地书目 · ") ||
            !r.rights.startsWith("提供方声明 · ")),
    ) ||
    new Set(rows.map(entryKey)).size !== rows.length
  )
    throw Error("收藏书目异常");
}
export function addEntries(rows: BookRecord[], incoming: BookRecord[]) {
  const map = new Map(rows.map((r) => [entryKey(r), r]));
  for (const r of incoming) if (!map.has(entryKey(r))) map.set(entryKey(r), r);
  const next = [...map.values()];
  if (next.length > 1000) throw Error("本地书目已达上限，请先移除部分记录");
  validateCatalogue(next);
  return next;
}
export function findEntries(rows: BookRecord[], q: BookQuery) {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/gu, "");
  const title = norm(q.title),
    author = norm(q.author);
  return rows.filter(
    (r) => norm(r.title).includes(title) && norm(r.author).includes(author),
  );
}
