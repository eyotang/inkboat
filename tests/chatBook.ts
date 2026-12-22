import { editingBook } from "./editingBook.ts";
import type { MiaobiSession } from "../src/core/miaobi.ts";

export function chatBook() {
  const data = editingBook();
  const book = data.books[0];
  const rows = [
    ["灯塔值班记录", "谁写下了灯塔值班记录？", "最后一页写着**沈川**的名字。"],
    ["渡船停靠时间", "渡船何时靠岸？", "天亮以前，第三声铜铃响起时。"],
    ["雾中的脚印", "两行湿脚印通往哪里？", "从船舱到船舷，那里没有跳板。"],
    ["蓝布外套", "谁留下了外套？", "这个问题还没有答案。"],
  ];
  book.miaobi = rows.map(([title, q, a], i): MiaobiSession => {
    const time = "2026-11-0" + (4 - i) + "T10:00:00.000Z";
    return {
      id: -800 - i,
      bookId: String(book.localBookId),
      title,
      createTime: time,
      updateTime: time,
      messages: [q, a].map((content, j) => ({
        id: -900 - 2 * i - j,
        role: j ? "ai" : "user",
        content,
        createTime: time,
      })),
    };
  });
  return data;
}
