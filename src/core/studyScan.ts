import { shortWord } from "./shortWord.ts";
import { encodeSkin } from "./artistImage.ts";
export class StudyDocumentError extends Error {}

export const scanLimit = 8 * 1024 * 1024;
export const scanTip = "图片与旧版 DOC 限 8 MiB，请压缩或拆分后重试";
// Transport/review budget, separate from the final UTF-8 manuscript quota.
export const pdfReviewLimit = 16 * 1024 * 1024;
export function checkPdfBody(text: string) {
  const used = new TextEncoder().encode(text).byteLength;
  if (used > scanLimit)
    throw new StudyDocumentError(
      "PDF 正文实际 " + used + " 字节，上限 8 MiB（" + scanLimit +
      " 字节）。请精简校对内容或拆分 PDF 后导入",
    );
  return used;
}
export type ScanResult = {
  text: string;
  pages: number;
  ocr: number;
  blank: number;
  // Transient page boundaries. Only the three counters go in the library.
  review?: { text: string; scanned: boolean }[];
};
type Progress = (stage: string, percent: number) => void;
export type Scan = (
  kind: string,
  bytes: Uint8Array,
  force: boolean,
  signal: AbortSignal,
  progress: Progress,
) => Promise<ScanResult>;
export type Command = (
  tool:
    | "pdfinfo"
    | "pdftotext"
    | "pdftoppm"
    | "tesseract"
    | "antiword"
    | "textutil"
    | "inkboat-study",
  args: string[],
) => Promise<string>;

export function scanKind(name: string, bytes: Uint8Array) {
  const kind = name.match(/\.(pdf|doc|png|jpg|jpeg|webp)$/i)?.[1].toLowerCase();
  if (!kind) return "";
  if (kind === "pdf" && bytes.length > 50 * 1024 * 1024)
    throw new StudyDocumentError("PDF 源文件超过本机读取保护 50 MiB，请拆分文件");
  if (kind !== "pdf" && bytes.length > scanLimit) throw new StudyDocumentError(scanTip);
  if (!bytes.length) throw new StudyDocumentError("文件是空的");
  if (kind === "pdf") {
    if (String.fromCharCode(...bytes.subarray(0, 5)) !== "%PDF-")
      throw new StudyDocumentError("PDF 文件头无效，请重新选择完整文件");
  } else if (kind === "doc") {
    if (![208, 207, 17, 224, 161, 177, 26, 225].every((v, i) => bytes[i] === v))
      throw new StudyDocumentError(
        "未识别旧版 Word 文件，请另存为 DOCX 后重试",
      );
  } else {
    try {
      encodeSkin(bytes);
    } catch {
      throw new StudyDocumentError(
        "图片损坏或尺寸异常，请换用清晰的 PNG、JPEG 或 WebP",
      );
    }
  }
  return kind;
}
function check(signal: AbortSignal) {
  if (signal.aborted) throw new StudyDocumentError("已取消");
}
export function scanResult(
  pages: string[],
  ocr: number,
  indices?: number[],
  pdf = false,
): ScanResult {
  const normalized = pages.map((page) => page.replace(/\r\n?/g, "\n"));
  const text = normalized.join("\n\n").trim();
  const scanned = new Set(indices);
  const known = indices ? scanned.size === ocr : ocr === pages.length;
  if (!text || !/[\p{L}\p{N}]/u.test(text))
    throw new StudyDocumentError(
      "未识别到正文，请检查页面方向、清晰度和 OCR 语言包",
    );
  if (/[\0\ufffd]/u.test(text))
    throw new StudyDocumentError(
      "文字编码异常，请改用整页识别或转为 UTF-8 文本",
    );
  if (!pdf && text.length > 4000000)
    throw new StudyDocumentError("识别结果过长，请拆分文件后导入");
  return {
    text,
    pages: pages.length,
    ocr,
    blank: pages.filter((p) => !p.trim()).length,
    ...(!ocr || known
      ? {
          review: normalized.map((page, i) => ({
            text: page,
            scanned: indices ? scanned.has(i) : ocr > 0,
          })),
        }
      : {}),
  };
}
// Paths and command arguments are fixed by the app. Filenames from the picker
// never reach subprocesses. Poppler uses form feeds for page boundaries.
export async function extractLocal(
  kind: string,
  force: boolean,
  run: Command,
  signal: AbortSignal,
  progress: Progress,
  mac = false,
  original?: Uint8Array,
) {
  const source = "input." + kind;
  check(signal);
  if (kind === "doc") {
    try {
      const raw = mac
        ? await run("textutil", [
            "-format",
            "doc",
            "-convert",
            "txt",
            "-encoding",
            "UTF-8",
            "-stdout",
            source,
          ])
        : await run("antiword", [source]);
      check(signal);
      return scanResult([raw], 0);
    } catch (error) {
      check(signal);
      if (!original) throw error;
      try {
        return scanResult([shortWord(original)], 0);
      } catch {
        throw new StudyDocumentError(
          "无法完整读取旧版 DOC。请检查文件是否损坏或受密码保护，用 Word 或 LibreOffice 打开后另存为 DOCX 或 UTF-8 文本再试。",
        );
      }
    }
  }
  const pdf = kind === "pdf";
  let count = 1;
  if (pdf) {
    const info = await run("pdfinfo", [source]);
    check(signal);
    count = Number(/^Pages:[ \t]+(\d+)\s*$/m.exec(info)?.[1]);
    if (!Number.isInteger(count) || count < 1 || count > 2000)
      throw new StudyDocumentError("PDF 页数无效或超过 2000 页，请检查或拆分文件");
  }
  const pages: string[] = [];
  const scanned: number[] = [];
  let total = 0;
  function add(text: string) {
    total += pdf ? new TextEncoder().encode(text).length : text.length;
    if (total > (pdf ? pdfReviewLimit : 4000000))
      throw new StudyDocumentError(pdf
        ? "PDF 提取缓冲超过 16 MiB，请拆分后再校对（正文上限 8 MiB）"
        : "识别结果过长，请拆分文件后导入");
    pages.push(text);
  }
  for (let i = 0; i < count; i++) {
    check(signal);
    const n = String(i + 1);
    if (pdf && !force) {
      const layer = (await run("pdftotext", [
        "-f", n, "-l", n, "-enc", "UTF-8", "-eol", "unix", source, "-",
      ])).replace(/\f$/, "");
      check(signal);
      if (layer.trim() && !layer.includes("\ufffd")) {
        add(layer);
        continue;
      }
    }
    progress(
      "本机识别第 " + n + " / " + count + " 页",
      Math.floor((90 * i) / count),
    );
    if (pdf)
      await run("pdftoppm", [
        "-f",
        n,
        "-l",
        n,
        "-scale-to",
        "2200",
        "-singlefile",
        "-png",
        source,
        "page",
      ]);
    check(signal);
    const text = await run("tesseract", [
      pdf ? "page.png" : source,
      "stdout",
      "-l",
      "chi_sim+eng",
    ]);
    check(signal);
    add(text);
    scanned.push(i);
  }
  return scanResult(pages, scanned.length, scanned, pdf);
}

// Blank physical sheets have no paragraph. Preserve all whitespace on populated sheets.
export function joinStudyPages(pages: string[]) {
  return pages.filter(page => page.trim().length > 0).join("\n");
}
