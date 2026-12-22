import { DeclinedRequest } from "../core/providers";
import type { IndexQueue } from "../core/indexQueue";
import { QueueWriteError } from "../persistence/indexQueue";

export function cooldown(signal: AbortSignal, delay: number) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(finish, delay);
    function finish() {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    }
    signal.addEventListener("abort", finish, { once: true });
  });
}

// Validation may request one correction. Only a newly approved local index
// may start a fresh round after that, or after a transport failure.
export async function studyRequest<T>(options: {
  queue?: IndexQueue;
  indexing: boolean;
  chapter: number;
  signal: AbortSignal;
  verify: () => void;
  save: (q: IndexQueue) => Promise<void>;
  send: (correction: string) => Promise<T>;
  parse: (answer: T) => string;
  status: (message: string) => void;
}) {
  const { queue, verify, save, send, parse, status, signal } = options;
  const label = "第 " + options.chapter + " 章索引";
  let correction = "";
  for (;;) {
    verify();
    if (queue) {
      if (queue.attempts >= 2) throw Error("章节索引已达到重试上限");
      queue.attempts++;
      await save(queue);
      verify();
    }
    let received = false;
    try {
      const answer = await send(correction);
      received = true;
      verify();
      return { answer, output: parse(answer) };
    } catch (error) {
      verify();
      if (
        signal.aborted ||
        error instanceof DeclinedRequest ||
        error instanceof QueueWriteError
      )
        throw error;
      if (
        received &&
        options.indexing &&
        !correction &&
        queue?.attempts !== 2 &&
        error instanceof Error
      ) {
        correction =
          "\n上次返回未通过校验，请修正后重新输出完整对象。" + error.message;
        status(label + "格式有误，正在重试 1 / 1");
        continue;
      }
      throw error;
    }
  }
}
