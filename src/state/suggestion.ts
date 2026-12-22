import { signal, cleanup } from "nsh";
import { snapshot, write } from "../core/library";
import { completionPrompt } from "../core/prompts/writing";
import type { Run } from "../core/writing";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
import type { Services } from "./ports";
import type { createAssistant } from "./assistant";

export function createSuggestion(
  { ready, b, c, data, edit, access }: Session,
  nav: Navigation,
  assistant: ReturnType<typeof createAssistant>,
  stream: Services["streamLocal"],
) {
  const text = signal(""),
    message = signal(""),
    running = signal(false);
  type Target = {
    chapter: ReturnType<typeof c>;
    body: string;
    run: Run;
    start: number;
    end: number;
  };
  const suggestion = signal<Target | null>(null);
  let request: AbortController | undefined;
  const valid = () => {
    const t = suggestion();
    return (
      !!t &&
      t.chapter === c() &&
      !access.actionLocked() &&
      t.body === c().body &&
      b().runs.includes(t.run) &&
      !t.run.applied
    );
  };
  function discard() {
    request?.abort();
    request = undefined;
    text.set("");
    suggestion.set(null);
    message.set("");
    running.set(false);
  }
  cleanup(discard);
  async function generate() {
    if (running() || !ready() || access.actionLocked()) return;
    const chapter = c(),
      owner = b(),
      body = chapter.body,
      model = assistant.model(),
      input = assistant.idea();
    if (!model.trim() || !input.trim()) {
      message.set("请填写本地模型和续写输入");
      return;
    }
    discard();
    const controller = new AbortController();
    request = controller;
    running.set(true);
    message.set("正在续写");
    const timer = setTimeout(() => controller.abort(), 90000);
    try {
      const custom = assistant.templateDraft()
        ? undefined
        : completionPrompt(data().promptEdits, input, true);
      const run = await stream(
        model,
        custom?.input ?? input,
        (v) => {
          if (request === controller) text.set(v);
        },
        controller.signal,
        custom?.options,
      );
      if (custom) run.task = "续写";
      if (
        request !== controller ||
        controller.signal.aborted ||
        !ready() ||
        owner !== b() ||
        assistant.idea() !== input ||
        chapter !== c() ||
        body !== chapter.body
      )
        throw Error();
      edit(() => owner.runs.unshift(run));
      suggestion.set({
        chapter,
        body,
        run,
        start: body.length,
        end: body.length,
      });
      nav.section.set("");
      nav.panel.set(false);
      message.set("续写预览 · Tab 采纳");
    } catch {
      if (request === controller) {
        text.set("");
        message.set("续写未完成，正文未更改");
      }
    } finally {
      clearTimeout(timer);
      if (request === controller) {
        running.set(false);
        request = undefined;
      }
    }
  }
  function accept() {
    const t = suggestion();
    if (!t || !ready() || !valid()) return;
    edit(() => {
      snapshot(t.chapter);
      write(
        t.chapter,
        t.body.slice(0, t.start) + t.run.output + t.body.slice(t.end),
        new Date(),
        true,
      );
      t.run.applied = true;
    });
    discard();
  }
  return { text, message, running, valid, accept, discard, generate };
}
