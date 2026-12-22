import { View, Text, Scroll, signal, computed, cleanup } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import { destination } from "../core/providers";
import { type FlowProps, muted, ink, heading, input } from "./WorkflowView";

// Keep the source offset, including CRLF, astral characters and indent. Editing
// repeated paragraphs must replace exactly the occurrence selected by the author.
function paragraphs(text: string) {
  return Array.from(text.matchAll(/[^\r\n]+/g)).flatMap((row) => {
    const source = row[0],
      body = source.trim();
    return body
      ? [
          {
            body,
            offset: row.index! + source.length - source.trimStart().length,
          },
        ]
      : [];
  });
}

function Selector(p: FlowProps & { close: () => void }) {
  const f = p.flow,
    w = f.w,
    original = w.preview();
  const rows = paragraphs(original);
  const issue = w.task()?.review?.issues.join("\n") ?? "";
  const first = Number(/第\s*(\d+)(?:、\d+)*\s*段/.exec(issue)?.[1]) - 1;
  const at = signal(rows[first] ? first : 0),
    instruction = signal(""),
    pending = signal(false),
    error = signal(""),
    candidate = signal("");
  const selected = computed(() => rows[at()]);
  const stale = () => w.preview() !== original || !f.reviewing();
  const blocked = () => pending() || w.busy() || f.blocked();
  let active = true;
  cleanup(() => {
    active = false;
    w.cancelPolish();
  });
  async function run() {
    if (blocked() || !selected() || !f.flush() || stale()) return;
    pending.set(true);
    error.set("");
    candidate.set("");
    try {
      const result = await w.polish(
        selected().body,
        instruction().trim(),
        selected().offset,
      );
      if (active) candidate.set(result);
    } catch (e) {
      if (active)
        error.set(e instanceof Error ? e.message : "段落修改失败，请重试。");
    } finally {
      if (active) pending.set(false);
    }
  }
  function apply() {
    if (blocked() || !candidate() || !f.flush() || stale()) return;
    if (w.applyPolish(selected().body, candidate())) p.close();
    else error.set("原文或候选已变化，请重新选择段落。");
  }
  function move(delta: number) {
    const next = at() + delta;
    if (blocked() || !rows[next]) return;
    candidate.set("");
    error.set("");
    at.set(next);
    w.cancelPolish();
  }
  return (
    <View
      class="gap-2 p-2 rounded-md border border-[#93836c55]"
      testID="workflowPolishCard"
    >
      <View class="flex-row items-center gap-2">
        <Text class={heading + " flex-1"}>
          第 {at() + 1} / {rows.length} 段
        </Text>
        <Action
          compact
          label="上一段"
          disabled={blocked() || !at()}
          run={() => move(-1)}
        />
        <Action
          compact
          label="下一段"
          disabled={blocked() || at() + 1 >= rows.length}
          run={() => move(1)}
        />
      </View>
      <Scroll class="max-h-32">
        <Text class={ink} testID="workflowParagraph">
          {selected()?.body}
        </Text>
      </Scroll>
      <Input
        testID="workflowPolishNote"
        class={input + " h-16"}
        multiline
        maxLength={500}
        value={instruction()}
        placeholder="修改要求（选填）"
        onCompositionChange={(e) => f.app.closing.composing.set(e.composing)}
        onChange={(e) => instruction.set(e.value)}
      />
      <Text class={muted}>
        将向{destination(w.model())}
        发送本段、前后各一段、检查结果与修改要求。云端请求逐次确认。
      </Text>
      {stale() || error() ? (
        <Text role="alert" class="text-xs text-[#933622] dark:text-[#ffb094]">
          {stale() ? "原文已变化，请重新选择段落。" : error()}
        </Text>
      ) : null}
      {candidate() && !stale() ? (
        <View class="gap-1 p-2 rounded-md bg-[#788e6518]">
          <Text class={heading}>修改候选</Text>
          <Scroll class="max-h-36">
            <Text class={ink}>{candidate()}</Text>
          </Scroll>
          <Action
            compact
            tone="primary"
            label="应用到本段"
            disabled={blocked()}
            run={apply}
          />
        </View>
      ) : null}
      <View class="flex-row gap-2 flex-wrap">
        <Action
          compact
          label={
            pending() ? "正在修改" : candidate() ? "重新修改" : "生成段落候选"
          }
          disabled={blocked() || stale()}
          run={run}
        />
        <Action
          compact
          label={candidate() ? "放弃候选" : "取消修改"}
          disabled={f.app.closing.composing()}
          run={p.close}
        />
      </View>
    </View>
  );
}

export function WorkflowPolish(p: FlowProps) {
  const f = p.flow,
    show = signal(false);
  const target = () => f.app.session.b().chapters[f.target()];
  return (
    <View>
      {show() ? (
        <Selector flow={f} close={() => show.set(false)} />
      ) : (
        <Action
          compact
          label="AI 修改此段"
          disabled={
            !target() ||
            !!target()?.rich ||
            !!target()?.formatted ||
            !f.w.preview().trim() ||
            f.blocked() ||
            f.w.busy()
          }
          run={() => {
            if (f.flush()) show.set(true);
          }}
        />
      )}
    </View>
  );
}
