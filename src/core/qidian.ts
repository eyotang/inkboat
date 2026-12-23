// Source IDs and available channels from the reference implementation 2.1.3 rank-sources.ts.
export const qidianKinds = {
  hotsales: "畅销榜",
  yuepiao: "月票榜",
  newauthor: "新人作者新书榜",
};
export const qidianSources = [
  { code: "qd23", kind: "hotsales", girl: false },
  { code: "qd24", kind: "yuepiao", girl: false },
  { code: "qd47", kind: "newauthor", girl: false },
  { code: "qd84", kind: "hotsales", girl: true },
  { code: "qd85", kind: "yuepiao", girl: true },
] as const;
export const qidianSource = (code: string) =>
  qidianSources.find((s) => s.code === code);
export function qidianURL(code: string, page: number) {
  const source = qidianSource(code);
  if (!source || !Number.isInteger(page) || page < 1 || page > 5)
    throw Error("未知起点榜单");
  return (
    "https://www." +
    (source.girl ? "qdmm" : "qidian") +
    ".com/rank/" +
    source.kind +
    "/" +
    (page === 1 ? "" : "page" + page + "/")
  );
}
export function qidianTitle(code: string) {
  const source = qidianSource(code);
  return source
    ? "起点" +
        qidianKinds[source.kind] +
        " · " +
        (source.girl ? "女频" : "男频")
    : "";
}
export function qidianFile(code: string, page = 0) {
  return qidianSource(code) && Number.isInteger(page) && page >= 0 && page <= 5
    ? "rank-qidian-" + code + "-" + page + ".json"
    : "";
}
export function qidianFileSource(file: string) {
  const match = /^rank-qidian-(qd\d{2})-([0-5])\.json$/.exec(file);
  return match && qidianSource(match[1])
    ? { code: match[1], page: Number(match[2]) }
    : undefined;
}
