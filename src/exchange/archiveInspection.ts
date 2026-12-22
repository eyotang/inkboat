type Row = Record<string, any>;
const stores = [
  ["pi-creation", "Agent 建书决定与方案", "条"],
  ["pi-resources", "Agent 写作资源与使用记录", "条"],
  ["book-notes", "本书备忘与作者偏好", "条"],
  ["agent-author", "Agent 作者规则与裁决", "条"],
  ["agent-canon", "Agent 作品状态索引（可重建）", "条"],
  ["reference", "参考资料", "本"],
  ["workflow", "工作流", "条"],
  ["chat", "妙笔对话", "个"],
  ["ai-records", "AI 记录", "条"],
  ["breakdown", "拆书项目", "个"],
  ["ai-images", "生图记录", "张"],
  ["skin", "自定义背景", "张"],
  ["rank", "榜单缓存", "份"],
];
export function describeStores(values?: Record<string, number>) {
  if (!values) return "旧版本生成的备份，不含参考资料、工作流等资料";
  return (
    stores
      .filter(([key]) => values[key] > 0)
      .map(([key, label, unit]) => label + " " + values[key] + " " + unit)
      .join(" · ") || "无"
  );
}
export function inspectArchive(meta: Row, files: Row) {
  const c = meta.counts;
  const prompts = Object.keys(files).filter((k) =>
    k.startsWith("prompts/"),
  ).length;
  const time =
    typeof meta.createdAt === "string" ? Date.parse(meta.createdAt) : NaN;
  const field = (s: unknown) =>
    typeof s === "string" && s.trim() ? s.trim().slice(0, 80) : "未知";
  return [
    [
      "备份时间",
      Number.isFinite(time) ? new Date(time).toLocaleString("zh-CN") : "未知",
    ],
    ["来源版本", field(meta.appVersion) + " · " + field(meta.platform)],
    [
      "作品",
      c.books + " 本 · " + c.chapters + " 章 · 版本历史 " + c.versions + " 条",
    ],
    ["资料", describeStores(c.idb)],
    [
      "其它",
      "字体 " +
        c.fonts +
        " 个 · 提示词与技能文件 " +
        prompts +
        " 个 · 配置项 " +
        c.localStorageKeys +
        " 项",
    ],
  ];
}

// Count history actually attached to active chapters, even when a backup
// also carries deleted or unmatched historical records.
export function restoredItems(
  books: { chapters: { history: string[] }[] }[],
  files: Row,
  meta: Row,
) {
  let chapters = 0,
    versions = 0;
  for (const book of books) {
    chapters += book.chapters.length;
    for (const chapter of book.chapters) versions += chapter.history.length;
  }
  return {
    books: books.length,
    chapters,
    versions,
    prompts: Object.keys(files).filter((path) => path.startsWith("prompts/"))
      .length,
    records: meta.counts.idb ? describeStores(meta.counts.idb) : "无",
  };
}
