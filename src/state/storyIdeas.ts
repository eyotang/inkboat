import { cleanup, signal } from "nsh";
import {
  parseStoryIdeas,
  storyPrompt,
  type StoryIdea,
} from "../core/storyIdeas";
import { DeclinedRequest } from "../core/providers";
import type { Services } from "./ports";
import type { Session } from "./session";
export function createStoryIdeas(
  session: Session,
  active: () => boolean,
  run: Services["runLocal"],
  model: () => string,
  accept: (item: StoryIdea) => boolean,
) {
  const { b, ready, failed, data, provenance } = session;
  const prompt = () => {
    const cards = b().cards.filter(
      (c) => !c.removed && provenance.allowed(b(), c),
    );
    return storyPrompt(
      data().promptEdits,
      b().chapters.map((c) => c.title),
      cards.filter((c) => c.kind === "角色").map((c) => c.title),
      cards
        .filter((c) => c.kind === "时间线")
        .map((c) => [c.event?.timeLabel, c.title].filter(Boolean).join(" ")),
    );
  };
  const preview = signal<{
    owner: ReturnType<typeof b>;
    text: string;
    model: string;
  } | null>(null);
  const rows = signal<StoryIdea[]>([]),
    status = signal(""),
    busy = signal(false);
  let controller: AbortController | undefined;
  const available = () => active() && ready() && !failed();
  function reset() {
    controller?.abort();
    controller = undefined;
    busy.set(false);
    preview.set(null);
    rows.set([]);
    status.set("");
  }
  cleanup(reset);
  function prepare() {
    if (busy() || !available()) return;
    reset();
    const code = model().trim();
    if (!code) return status.set("请先在模型管理中选择文本模型");
    const text = prompt();
    if (text.length > 60000)
      return status.set("剧情资料超过 60000 字符，请先精简时间线");
    preview.set({ owner: b(), model: code, text });
  }
  function valid(p: NonNullable<ReturnType<typeof preview>>) {
    return (
      available() &&
      p === preview() &&
      b() === p.owner &&
      model().trim() === p.model &&
      prompt() === p.text
    );
  }
  async function generate() {
    const p = preview();
    if (!p || busy()) return;
    if (!valid(p)) {
      reset();
      status.set("作品、资料或模型已变化，请重新预览");
      return;
    }
    const current = (controller = new AbortController());
    const timeout = setTimeout(() => current.abort(), 90000);
    busy.set(true);
    try {
      const result = await run(p.model, p.text, "自定义", {
        signal: current.signal,
      });
      if (controller !== current) return;
      current.signal.throwIfAborted();
      if (!valid(p)) {
        reset();
        status.set("作品、资料或模型已变化，请重新预览");
        return;
      }
      rows.set(parseStoryIdeas(result.output));
      status.set("");
    } catch (e) {
      if (controller !== current) return;
      status.set(
        e instanceof DeclinedRequest
          ? "已取消云端请求"
          : current.signal.aborted
            ? "生成已超时，请重试"
            : "未收到可用的故事线建议，请核对模型与返回格式",
      );
    } finally {
      clearTimeout(timeout);
      if (controller === current) {
        controller = undefined;
        busy.set(false);
      }
    }
  }
  function adopt(row: StoryIdea) {
    const p = preview();
    if (!p || busy() || !rows().includes(row) || row.accepted) return;
    if (!valid(p)) {
      reset();
      status.set("作品、资料或模型已变化，请重新预览");
      return;
    }
    if (accept(row))
      rows.set(rows().map((r) => (r === row ? { ...r, accepted: true } : r)));
  }
  return { preview, rows, status, busy, reset, prepare, generate, adopt };
}
