import { editingBook } from "./editingBook.ts";
export function generationBook() {
  const data = editingBook(),
    b = data.books[0];
  b.index = 1;
  b.workflowModel = "local";
  b.prosePlan = {
    perspective: "第三人称",
    settings: "守灯人住在旧港。",
    targetWords: "9000",
    chapterTargetWords: "1800",
    volumes: [
      {
        title: "第一卷",
        summary: "退潮后，一艘失踪三年的渡船回到旧港。",
        chapterCount: 5,
      },
    ],
  };
  for (const [i, c] of b.chapters.entries()) {
    c.workflowId = "ch" + (i + 1);
    c.prosePlan = {
      summary: c.title,
      detail: "沿着潮汐表上的日期追查旧港往事。",
      expanded: true,
    };
    if (i > 1) c.body = "";
  }
  const target = b.chapters[1];
  target.workflowIncomplete = true;
  target.history = ["旧港灯塔的值班记录上，留着沈川的签名。"];
  target.body +=
    "\n桌上摊着一张发黄的海图，图上用红笔圈着离岸三里的浅滩。\n她把纸举到灯下，在红圈里看见一枚极小的指印。\n“你还记得那天夜里，谁最后一个离开灯塔吗？”\n沈川伸出手，把灯芯挑亮了一点。";
  return data;
}
