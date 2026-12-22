export const attachmentId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export const headingStyles = ["auto", "numbered", "markdown"] as const;
export type HeadingStyle = (typeof headingStyles)[number];
export const headingNames: Record<HeadingStyle, string> = {
  auto: "自动识别",
  numbered: "数字序号",
  markdown: "Markdown 标题",
};
export const attachmentLimit = 60 * 1024 * 1024;
export type AttachmentView = {
  id: string;
  filename: string;
  title: string;
  status: "ready";
  chapterCount: number;
  headingStyle: HeadingStyle;
  revision: number;
  notes: string[];
};
export type AttachmentRecord = {
  id: string;
  filename: string;
  text: string;
  revision: number;
  headingStyle: HeadingStyle;
};
export type AttachmentScope = {
  bookId: number;
  thread: string;
  key: string;
  binding: string;
};
export function validScope(s: AttachmentScope) {
  return (
    !!s &&
    Number.isSafeInteger(s.bookId) &&
    s.bookId > 0 &&
    typeof s.thread === "string" &&
    !!s.thread.trim() &&
    s.thread.length <= 512 &&
    !/[\x00-\x1f\x7f]/.test(s.thread) &&
    typeof s.key === "string" &&
    attachmentId.test(s.key) &&
    typeof s.binding === "string" &&
    attachmentId.test(s.binding)
  );
}
export function validFilename(name: unknown): name is string {
  return (
    typeof name === "string" &&
    !!name.trim() &&
    name.length <= 512 &&
    !/[\\/\x00-\x1f\x7f]/.test(name) &&
    /\.(txt|md|markdown|epub|docx)$/i.test(name)
  );
}
export function validateAttachment(row: AttachmentRecord) {
  if (
    !row ||
    typeof row.id !== "string" ||
    !attachmentId.test(row.id) ||
    !validFilename(row.filename) ||
    !Number.isSafeInteger(row.revision) ||
    row.revision < 1 ||
    !headingStyles.includes(row.headingStyle) ||
    typeof row.text !== "string" ||
    !row.text.trim() ||
    row.text.length > attachmentLimit ||
    row.text.includes("\0")
  )
    throw Error("会话附件无效");
}
export function readAttachments(
  raw: string | null,
  s: AttachmentScope,
): AttachmentRecord[] {
  if (!validScope(s)) throw Error("会话附件归属无效");
  if (raw === null) return [];
  const data = JSON.parse(raw);
  if (
    data?.version !== 1 ||
    s.bookId !== data.bookId ||
    s.key !== data.key ||
    s.thread !== data.thread ||
    s.binding !== data.binding ||
    !Array.isArray(data.files)
  )
    throw Error("附件不属于当前会话");
  const ids = new Set<string>();
  for (const item of data.files) {
    validateAttachment(item);
    if (ids.has(item.id)) throw Error("会话附件编号重复");
    ids.add(item.id);
  }
  return data.files;
}
export function attachmentHint(view: AttachmentView) {
  const { id, filename, title } = view;
  return (
    "\n\n<yichuang-attachment>" +
    JSON.stringify({ id, filename, title }).replace(/</g, "\\u003c") +
    "</yichuang-attachment>"
  );
}
