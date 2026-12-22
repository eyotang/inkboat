import { editingBook } from "./editingBook.ts";

export const versions = [
  {
    body: "林知夏把灯塔值班记录翻到最后一页。\n在那艘船出海前的最后一晚，沈川来过这里。\n那一行签名还在。",
    remark: "全书替换前",
    createdAt: new Date(2026, 10, 21, 16, 37, 18).getTime(),
  },
  {
    body: "林知夏把灯塔值班记录翻到最后一页。\n当夜值班的人是沈川。\n墨迹还没干。",
    remark: "本地自动快照",
    createdAt: new Date(2026, 10, 21, 16, 24, 15).getTime(),
  },
  {
    body: "灯塔亮了。\n沈川离开了码头。",
    remark: "本地自动快照",
    createdAt: new Date(2026, 10, 21, 16, 12, 6).getTime(),
  },
];
export function historyBook() {
  const data = editingBook();
  const chapter = data.books[0].chapters[1];
  chapter.history = versions.map((v) => v.body);
  chapter.versionMeta = versions.map(({ remark, createdAt }) => ({
    remark,
    createdAt,
    source: "local",
    title: chapter.title,
  }));
  return data;
}
