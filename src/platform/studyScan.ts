import process from "process";
import { mkdir, readFile, writeFile, unlink, rmdir } from "fs/promises";
import {
  StudyDocumentError,
  pdfReviewLimit,
  extractLocal,
  scanResult,
  type Scan,
  type Command,
} from "../core/studyScan";

// Optional native PDFKit / Vision helper in the Mac review build.
export const studyHelper = { path: "" };
const limit = 8 * 1024 * 1024;
function execute(
  path: string,
  args: string[],
  cwd: string,
  signal: AbortSignal,
  max = limit,
) {
  if (signal.aborted) throw new StudyDocumentError("已取消");
  const child = process.spawn(path, args, { cwd, timeoutMs: 90000 });
  let output = "",
    error = "",
    tooLarge = false;
  const cancel = () => {
    try {
      child.kill();
    } catch {}
  };
  signal.addEventListener("abort", cancel);
  return new Promise<string>((resolve, reject) => {
    child.on("stdout", (s) => {
      if (output.length + s.length > max) {
        tooLarge = true;
        cancel();
      } else output += s;
    });
    child.on("stderr", (s) => {
      if (error.length < 4096) error += s.slice(0, 4096);
    });
    child.on("exit", (e) => {
      signal.removeEventListener("abort", cancel);
      child.dispose();
      const reason = signal.aborted
        ? "已取消"
        : tooLarge
          ? "识别结果过大，请拆分文件"
          : e.errorCode === "ETIMEDOUT"
            ? "本机识别超时，请拆分后重试"
            : /review limit|too long$/.test(error)
              ? "PDF 提取缓冲超限，请拆分后导入"
            : /password|encrypted|locked/i.test(error)
              ? "文件已加密，请使用获授权的可读副本"
              : /failed loading language|error opening data file/i.test(error)
                ? "OCR 语言包不完整，请安装简体中文和英文"
                : e.code !== 0 || e.error
                  ? "本机无法解析该文件，请检查损坏、格式或识别工具"
                  : "";
      if (reason) reject(new StudyDocumentError(reason));
      else resolve(output);
    });
  });
}

export const scanStudy: Scan = async (kind, bytes, force, signal, progress) => {
  if (!process.dataDir || !["linux", "macos"].includes(process.platform))
    throw new StudyDocumentError(
      "当前环境缺少本地识别工具，请转换为 TXT 或 DOCX 后重试",
    );
  if (!/^(pdf|doc|jpg|jpeg|png|webp)$/.test(kind))
    throw new StudyDocumentError("不支持此格式");
  const mac = process.platform === "macos";
  const dir = process.dataDir + "/study-import-" + crypto.randomUUID(),
    file = dir + "/input." + kind;
  const run: Command = async (tool, args) => {
    const paths =
      tool === "inkboat-study"
        ? [studyHelper.path]
        : mac && tool !== "textutil"
          ? ["/opt/homebrew/bin/" + tool, "/usr/local/bin/" + tool]
          : ["/usr/bin/" + tool];
    for (const path of paths) {
      try {
        return await execute(path, args, dir, signal, kind === "pdf" ? pdfReviewLimit * 2 : limit);
      } catch (e) {
        if (e instanceof StudyDocumentError) throw e;
        if (
          !["ENOENT", "ERR_ACCESS_DENIED"].includes(
            (e as { code: string }).code,
          )
        )
          break;
      }
    }
    const label =
      tool === "tesseract"
        ? "Tesseract 与简体中文、英文语言包"
        : tool === "antiword"
          ? "Antiword，或将文档另存为 DOCX"
          : tool === "textutil"
            ? "textutil"
            : "Poppler";
    throw new StudyDocumentError(
      "缺少本机解析工具，请安装 " + label + " 后重试",
    );
  };
  if (signal.aborted) throw new StudyDocumentError("已取消");
  await mkdir(process.dataDir, { recursive: true });
  await mkdir(dir, { mode: 0o700 });
  try {
    if (kind === "pdf" && bytes.length > limit) {
      // NSH caps individual writes. Only fixed names in our private staging folder.
      const parts: string[] = [];
      try {
        for (let i = 0; i < bytes.length; i += limit) {
          if (signal.aborted) throw new StudyDocumentError("已取消");
          const part = "part" + parts.length;
          parts.push(part);
          await writeFile(dir + "/" + part, bytes.subarray(i, i + limit));
        }
        const data = parts.map(p => "readfile('" + p + "')").join(" || ");
        await execute("/usr/bin/sqlite3", [
          ":memory:", "SELECT writefile('input.pdf', CAST(" + data + " AS BLOB));",
        ], dir, signal);
        const staged = await readFile(file);
        if (staged.length !== bytes.length || !staged.every((v,i) => v === bytes[i]))
          throw new StudyDocumentError("PDF 临时副本不完整，请检查空间后重试");
      } finally {
        for (const part of parts) await unlink(dir + "/" + part).catch(() => {});
      }
    } else await writeFile(file, bytes);
    if (mac && studyHelper.path && kind !== "doc") {
      const result = JSON.parse(
        await run("inkboat-study", ["input." + kind, force ? "all" : "auto"]),
      );
      return scanResult(result.pages, result.ocr, result.scanned, kind === "pdf");
    }
    return await extractLocal(kind, force, run, signal, progress, mac, bytes);
  } catch (e) {
    if (e instanceof StudyDocumentError) throw e;
    throw new StudyDocumentError(
      "本机识别失败，请检查可用空间或转换为文本重试",
    );
  } finally {
    await unlink(file).catch(() => {});
    await unlink(dir + "/page.png").catch(() => {});
    await rmdir(dir).catch(() => {});
  }
};
