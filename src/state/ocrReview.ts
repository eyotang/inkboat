import { signal, computed } from "nsh";
import { spacingPreview, possibleMarks, withoutLine } from "../core/ocrProof";
import { encodeSkin } from "../core/artistImage";
import { readStudyText, StudyDocumentError } from "../exchange/documents";
import { joinStudyPages, type ScanResult } from "../core/studyScan";

function sections(text: string) {
  const out: string[] = [];
  for (let start = 0; start < text.length; ) {
    let end = Math.min(text.length, start + 1600);
    if (end < text.length) {
      const newline = text.slice(start, end).lastIndexOf("\n");
      if (newline >= 800) end = start + newline + 1;
      if (/[\ud800-\udbff]/.test(text[end - 1])) end--;
    }
    out.push(text.slice(start, end));
    start = end;
  }
  return out;
}

// Local to one file pick. Keep edits by original segment, never by re-splitting
// the joined manuscript (which loses empty pages and OCR provenance).
export type ProofEdits = { values?: string[]; index?: number };

function draft(
  result: ScanResult,
  image: string,
  pdf: boolean,
  accept: (text: string) => void,
  edits: ProofEdits,
) {
  const sheets = result.review ?? [
    { text: result.text, scanned: result.ocr === result.pages },
  ];
  const parts = sheets.flatMap(({ text, scanned }, page) => {
    const pieces = text ? sections(text) : [""];
    return pieces.map((raw, i) => ({
      page,
      scanned,
      raw,
      value: signal(raw),
      startsLine: !i || pieces[i - 1].endsWith("\n"),
      endsLine: i === pieces.length - 1 || raw.endsWith("\n"),
    }));
  });
  edits.values?.forEach((value, i) => parts[i].value.set(value));
  const index = signal(
      edits.index ?? Math.max(
        0,
        parts.findIndex((part) => part.scanned),
      ),
    ),
    error = signal("");
  const current = () => parts[index()];
  const text = () => current().value();
  const marks = computed(() => {
    const p = current();
    return p.scanned ? possibleMarks(text(), p.startsLine, p.endsLine) : [];
  });
  const spaced = computed(() =>
    current().scanned ? spacingPreview(text()) : text(),
  );
  const choice = signal(0);
  const candidate = () => marks()[choice()];
  const preview = signal<string | null>(null);
  const undo = signal<string | null>(null);
  function clear() {
    error.set("");
    preview.set(null);
    undo.set(null);
    choice.set(0);
  }
  function move(by: number) {
    clear();
    index.set(Math.max(0, Math.min(parts.length - 1, index() + by)));
  }
  function change(value: string) {
    clear();
    current().value.set(value);
  }
  function apply() {
    const next = preview();
    if (next === null) return;
    const previous = text();
    change(next);
    undo.set(previous);
  }
  function confirm() {
    if (preview() !== null) return error.set("请先应用或放弃本段调整");
    const pages = sheets.map(() => "");
    for (const part of parts) pages[part.page] += part.value();
    const text = joinStudyPages(pages);
    if (!/[\p{L}\p{N}]/u.test(text))
      return error.set("没有可用正文，请修正或取消导入");
    if ((!pdf && text.length > 4000000) || /[\0\ufffd]/u.test(text))
      return error.set("文字过长或含异常字符，请修正或分开导入");
    try {
      accept(text);
    } catch (cause) {
      error.set(
        cause instanceof StudyDocumentError
          ? cause.message
          : "无法分章，请检查识别文字",
      );
    }
  }
  return {
    index,
    error,
    change,
    confirm,
    remember() {
      edits.values = parts.map(part => part.value());
      edits.index = index();
    },
    image,
    count: parts.length,
    page: () =>
      result.review
        ? "第 " +
          (current().page + 1) +
          " / " +
          result.pages +
          " 页 · " +
          (current().scanned ? "OCR" : "文字层")
        : "请对照原件",
    move,
    marks,
    candidate,
    preview,
    apply,
    undo,
    hasSpaces: () => spaced() !== text(),
    nextMark() {
      if (marks().length) choice.set((choice() + 1) % marks().length);
    },
    trySpacing() {
      preview.set(spaced());
    },
    tryRemoval() {
      const mark = candidate();
      if (mark) preview.set(withoutLine(text(), mark.line));
    },
    abandon() {
      preview.set(null);
      error.set("");
    },
    ocr: result.ocr,
    short: result.text.replace(/[^\p{L}\p{N}]/gu, "").length < 10,
    raw: () => current().raw,
    text,
  };
}

// Keep the OCR result in memory until the user accepts the corrected text.
// The existing cancellation and book checks remain authoritative.
export function createOCRReview() {
  const pending = signal<ReturnType<typeof draft> | null>(null);
  function review(
    name: string,
    result: ScanResult,
    bytes: Uint8Array,
    kind: string,
    hash: Parameters<typeof readStudyText>[2],
    signal: AbortSignal,
    valid: () => boolean,
    edits: ProofEdits = {},
  ) {
    const image = kind === "pdf" ? "" : encodeSkin(bytes);
    return new Promise<ReturnType<typeof readStudyText>>((resolve, reject) => {
      const current = draft(result, image, kind === "pdf", (text) => {
        if (pending() !== current) return;
        if (!valid() || signal.aborted) return cancel();
        const parsed = readStudyText(name, text, hash, "scan");
        current.remember();
        close();
        resolve(parsed);
      }, edits);
      function close() {
        signal.removeEventListener("abort", cancel);
        if (pending() === current) pending.set(null);
      }
      function cancel() {
        close();
        reject(new StudyDocumentError("已取消"));
      }
      if (signal.aborted || !valid()) return cancel();
      signal.addEventListener("abort", cancel, { once: true });
      pending.set(current);
    });
  }
  return { pending, review };
}
