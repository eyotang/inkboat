import { initial } from "./library.ts";

export function textLibrary(name: string, content: string) {
  const data = initial();
  const body = content.replace(/^\uFEFF/, "");
  if (!/\.txt$/i.test(name) || !body.trim() || /[\u0000\uFFFD]/u.test(body))
    throw Error("请提供 UTF-8 文本");
  data.books[0].name = name.slice(0, -4).trim() || "未命名作品";
  data.books[0].chapters[0].body = body;
  return data;
}
export function scan(body: string, list: string) {
  const terms = [...new Set(list.split(/[\s,，、]+/u).filter(Boolean))];
  if (!terms.length) return "请先填写自定义词库";
  if (terms.length > 500) return "单次最多检查 500 个词";
  const results: string[] = [];
  for (const term of terms) {
    let pos = body.indexOf(term);
    if (pos < 0) continue;
    let count = 0;
    const first = pos;
    while (pos >= 0) {
      count++;
      pos = body.indexOf(term, pos + term.length);
    }
    results.push(
      term +
        " × " +
        count +
        " · 首见第 " +
        body.slice(0, first).split("\n").length +
        " 行",
    );
  }
  return results.join("\n") || "本章未命中";
}
