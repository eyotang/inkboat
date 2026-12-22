import { coverBrief } from "./coverBrief.ts";
import {
  validateAgentMeta,
  type AgentTaskMeta,
  type AgentTaskView,
} from "./agentTasks.ts";

export type AgentCoverTask = AgentTaskMeta & {
  status: "running" | "completed" | "failed" | "cancelled";
  bookTitle: string;
  modelCode: string;
  modelName: string;
  brief: ReturnType<typeof coverBrief>;
  updated: number;
  imageUrl?: string;
  appliedAt?: number;
  error?: string;
};
export const negativeCoverPrompt =
  "水印, watermark, logo, 标志, 签名, 文字, frame, lowres, blurry, deformed, bad anatomy, extra fingers";
export const coverGenerationError = "生成失败，请检查本机接口、图片格式和大小";
export const coverInterrupted = "上次生成在应用关闭时中断，请重新发起";
export function newAgentCoverTask(
  title: string,
  thread: string,
  brief: AgentCoverTask["brief"],
) {
  const now = Date.now();
  const result: AgentCoverTask = {
    id: "cover-" + crypto.randomUUID(),
    thread,
    bookTitle: title,
    brief: {
      ...brief,
      size: [...brief.size] as typeof brief.size,
      negativePrompt: brief.negativePrompt || negativeCoverPrompt,
    },
    created: now,
    updated: now,
    autoContinue: true,
    status: "running",
    modelCode: "stable-diffusion",
    modelName: "本机 Stable Diffusion",
  };
  validateAgentCovers([result]);
  return result;
}

const time = (n: number) => Number.isSafeInteger(n) && n > 0;
const plain = (s: unknown) => typeof s === "string" && !s.includes("\0");
export function localCoverImage(url: unknown): url is string {
  if (
    typeof url !== "string" ||
    url.length > 2796250 ||
    !/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/]+={0,2}$/.test(url)
  )
    return false;
  const data = url.slice(url.indexOf(",") + 1);
  if (data.length % 4 !== 0 || data.length > 2796204) return false;
  const bytes =
    (data.length / 4) * 3 -
    (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
  if (bytes < 24 || bytes > 2097152) return false;
  // Never accept a filename or a network URL in a restored preview. Check
  // the header here and let the image host decode it before application.
  if (url.startsWith("data:image/jpeg;"))
    return data.startsWith("/9j/") && atob(data.slice(-8)).endsWith("\xff\xd9");
  const header = atob(data.slice(0, 32));
  if (!header.startsWith("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR")) return false;
  const dimension = (at: number) =>
    Array.from(header.slice(at, at + 4)).reduce(
      (n, c) => n * 256 + c.charCodeAt(0),
      0,
    );
  const w = dimension(16),
    h = dimension(20);
  return w > 0 && h > 0 && w * h <= 16_000_000;
}
export function validateAgentCovers(rows?: AgentCoverTask[]) {
  if (rows === undefined) return;
  if (!Array.isArray(rows)) throw Error("封面任务列表异常");
  const ids = new Set<string>();
  for (const task of rows) {
    validateAgentMeta(task);
    const brief = task.brief;
    if (
      !task.id.startsWith("cover-") ||
      ids.has(task.id) ||
      !plain(task.bookTitle) ||
      task.modelCode !== "stable-diffusion" ||
      task.modelName !== "本机 Stable Diffusion" ||
      !time(task.updated) ||
      !["running", "failed", "completed", "cancelled"].includes(task.status) ||
      (task.appliedAt !== undefined &&
        (!time(task.appliedAt) || task.status !== "completed")) ||
      (task.status === "completed"
        ? !localCoverImage(task.imageUrl)
        : task.imageUrl !== undefined) ||
      (task.error !== undefined &&
        (!plain(task.error) || task.error.length > 500)) ||
      !brief ||
      !Array.isArray(brief.size) ||
      brief.size.length !== 2 ||
      !brief.size.every(Number.isSafeInteger) ||
      ![brief.prompt, brief.summary, brief.style, brief.negativePrompt].every(
        plain,
      )
    )
      throw Error("封面任务或候选图片异常");
    const checked = coverBrief({ ...brief, size: brief.size.join("x") });
    if (
      checked.prompt !== brief.prompt ||
      checked.summary !== brief.summary ||
      checked.style !== brief.style ||
      checked.negativePrompt !== brief.negativePrompt
    )
      throw Error("封面任务简报异常");
    ids.add(task.id);
  }
}
export function agentCoverView(
  task: AgentCoverTask,
  now = Date.now(),
): AgentTaskView {
  const {
    id,
    thread,
    created,
    status,
    autoContinue,
    continuedAt,
    continueSkipped,
    appliedAt,
  } = task;
  const active = status === "running",
    complete = status === "completed";
  const elapsed = Math.max(0, now - created);
  const total = Math.round(elapsed / 1000),
    minutes = Math.floor(total / 60),
    seconds = total % 60;
  const duration =
    elapsed < 1000
      ? "不到 1 秒"
      : minutes === 0
        ? seconds + " 秒"
        : !seconds
          ? minutes + " 分钟"
          : minutes + " 分 " + seconds + " 秒";
  return {
    kind: "cover",
    id,
    thread,
    created,
    title: task.bookTitle,
    scope: "封面",
    status,
    statusLabel: {
      running: "正在生成",
      failed: "未完成",
      cancelled: "已取消",
      completed: appliedAt ? "已采用" : "已生成",
    }[status],
    active,
    percent: complete
      ? 100
      : active
        ? Math.min(90, Math.round(elapsed / 600))
        : 0,
    numbers: [
      task.brief.summary,
      "模型 " + task.modelName,
      ...(active && elapsed > 0 ? ["已用 " + duration] : []),
    ],
    current: active ? "正在生成封面图，通常需要半分钟到一分钟…" : "",
    hint:
      status === "cancelled"
        ? "已取消。"
        : complete && continueSkipped && !continuedAt
          ? "封面已生成，没有自动接着说：" + continueSkipped + "。"
          : "",
    error: task.error,
    summaryTitle: "结果",
    summary: complete
      ? [
          appliedAt
            ? "已采用为作品封面。"
            : "封面已生成，在右侧预览。满意就采用，想换就在对话里说。",
        ]
      : [],
    autoContinue: autoContinue !== false,
    continuedAt,
    continueSkipped,
    actions: {
      pause: false,
      resume: false,
      retry: false,
      cancel: active,
      autoContinue: active,
      continueNow: complete && !!continueSkipped && !continuedAt,
    },
    cancelTitle: "取消生成",
    cancelText:
      "取消这次封面生成？已发送给本机图片模型的请求可能仍会运行，返回的图片将被忽略。",
    result: complete
      ? { kind: "cover", id, label: appliedAt ? "查看封面" : "预览并采用" }
      : null,
  };
}
