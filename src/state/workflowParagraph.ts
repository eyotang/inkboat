import { cleanup, effect } from "nsh";
import { snapshot, write } from "../core/library";
import { stage, updateWords } from "../core/workflowTask";
import { workflowQuality } from "../core/workflowQuality";
import { chapterTargetWords } from "../core/workflowPlanning";
import { resolvePrompt } from "../core/prompts/resolve";
import { chapterStamp, currentChapter } from "./workflowWriter";
import type { Session } from "./session";
import type { Services } from "./ports";

export function createWorkflowParagraph(
  session: Session,
  run: Services["runLocal"],
  model: () => string,
) {
  let controller: AbortController | undefined;
  let candidate:
    | { before: string; after: string; valid: () => boolean; save: () => void }
    | undefined;
  let valid: (() => boolean) | undefined;
  const { ready, b, data, edit, repo } = session;
  const changed = "待确认的段落或章节已变化，请重新选择";
  function reset() {
    controller?.abort();
    controller = undefined;
    candidate = undefined;
    valid = undefined;
  }
  effect(() => {
    data();
    if (valid && !valid()) reset();
  });
  cleanup(reset);
  async function polish(text: string, instruction: string, offset?: number) {
    reset();
    const owner = b(),
      t = owner.workflow;
    const c = t && currentChapter(owner, t);
    if (
      !ready() ||
      !t?.review ||
      t.status !== "review_required" ||
      t.plot ||
      !c ||
      !text.trim() ||
      c.rich ||
      c.formatted
    )
      throw Error(changed);
    const at = offset ?? c.body.indexOf(text),
      body = c.body;
    if (
      !Number.isSafeInteger(at) ||
      at < 0 ||
      body.slice(at, at + text.length) !== text ||
      (offset === undefined && body.lastIndexOf(text) !== at)
    )
      throw Error("请明确选择需要修改的段落");
    const code = model();
    if (!code) throw Error("请先选择可用的正文模型");
    const before = body.slice(0, at).trim().split("\n").at(-1);
    const after = body
      .slice(at + text.length)
      .trim()
      .split("\n")[0];
    const version = chapterStamp(c);
    const prompt = (key: string) =>
      resolvePrompt(data().promptEdits, "workflow-writer", key).text;
    const input = [
      prompt("paragraphSystem"),
      "【指出的问题】\n" + t.review.issues.join("\n"),
      before && "【上一段（只作上下文）】\n" + before,
      "【目标段落】\n" + text,
      after && "【下一段（只作上下文）】\n" + after,
      instruction.trim() && "【补充要求】\n" + instruction.trim(),
      "【任务】" + prompt("paragraphTask"),
    ]
      .filter(Boolean)
      .join("\n\n");
    const abort = new AbortController();
    controller = abort;
    const current = () =>
      controller === abort &&
      !abort.signal.aborted &&
      ready() &&
      !session.failed() &&
      b() === owner &&
      owner.workflow === t &&
      t.status === "review_required" &&
      !t.plot &&
      currentChapter(owner, t) === c &&
      chapterStamp(c) === version;
    valid = current;
    const saved = await repo.drain();
    if (!current() || saved.primary !== "saved" || saved.copy === "failed")
      throw Error(changed);
    const reply = await run(code, input, "润色", {
      signal: abort.signal,
      workflowScene: "建书·段落润色",
      recordBook: owner,
    });
    if (!current()) throw Error(changed);
    const output = reply.output.trim();
    if (!output) throw Error("润色结果为空，请重试");
    candidate = {
      before: text,
      after: output,
      valid: current,
      save: () => {
        const result =
          body.slice(0, at) + output + body.slice(at + text.length);
        const quality = workflowQuality(
          result,
          chapterTargetWords(owner),
          data().preferences,
        );
        snapshot(c);
        write(c, result, new Date(), true);
        if (t.preRewrite?.version === version)
          t.preRewrite.version = chapterStamp(c);
        updateWords(t, result);
        t.review = { summary: quality.summary, issues: quality.issues };
        stage(t, "段落已更新，请确认本章", "review_required");
      },
    };
    return output;
  }
  function applyPolish(before: string, after: string) {
    const row = candidate;
    if (!row || row.before !== before || row.after !== after || !row.valid())
      return false;
    reset();
    edit(row.save);
    return true;
  }
  return { polish, applyPolish, cancelPolish: reset };
}
