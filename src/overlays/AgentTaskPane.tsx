import { computed, effect, signal, Scroll, View, Text, windowSize } from "nsh";
import { Button } from "nsh/base";
import { Glyph } from "../ui/Glyph";
import { feedback } from "../ui/Action";
import { draftRef, pendingDraft } from "../core/drafts";
import type { AgentTaskView } from "../core/agentTasks";
import type { Run } from "../core/writing";
import type { ApplicationState } from "../state/application";
import { AgentCoverResult } from "./AgentCoverResult";
import { NewChapter } from "./NewChapter";
import { Revision } from "./Revision";
import { ResearchResult } from "./ResearchTask";

type Book = ReturnType<ApplicationState["session"]["b"]>;
type Selection = { owner: Book; thread: string; id: string; result: string };
export type TaskPane = ReturnType<typeof createTaskPane>;
export type TaskProps = { app: ApplicationState; pane: TaskPane };
const titles = {
  report: "拆书报告",
  skill: "写作方法",
  cover: "封面",
  drafts: "批量写作",
};
const ink = "text-[#31281f] dark:text-[#f7edde]";

// The panel keeps only IDs. Reload the result in the active book and thread
// on every change, including replacement of an unadopted draft in place.
export function createTaskPane(app: ApplicationState, beforeOpen?: () => void) {
  const m = app.studio,
    b = app.session.b,
    thread = m.threadId;
  const selected = signal<Selection | null>(null);
  const clock = signal(0);
  const views = computed(() => {
    clock();
    const owner = b(),
      id = thread();
    return m.tasks
      .views(owner, id)
      .filter((v) => v.thread === id)
      .sort((a, b) => a.created - b.created);
  });
  const active = computed(() =>
    views().some((v) => v.kind === "cover" && v.active),
  );
  effect(() => {
    if (!active()) return;
    const id = setInterval(() => clock.set(Date.now()), 1000);
    return () => clearInterval(id);
  });
  const find = (id: string) => views().find((v) => v.id === id);
  const opened = computed(() => {
    const entry = selected();
    if (!entry || entry.owner !== b() || entry.thread !== thread()) return;
    const live = find(entry.id);
    return live?.result?.id === entry.result ? live : undefined;
  });
  const close = () => selected.set(null);
  effect(() => {
    if (selected() && !opened()) close();
  });
  function open(v: AgentTaskView) {
    if (opened()?.id === v.id) return close();
    const current = find(v.id);
    if (
      !v.result ||
      v.thread !== thread() ||
      current?.result?.id !== v.result.id
    )
      return;
    beforeOpen?.();
    selected.set({
      owner: b(),
      thread: thread(),
      id: v.id,
      result: v.result.id,
    });
  }
  const waiting = (id: string) => {
    const candidate = pendingDraft(b(), thread(), id);
    if (candidate && m.history().includes(candidate)) return candidate;
  };
  function taskFor(r: Run) {
    if (!r.revision && !r.turn?.newChapter) return;
    const id = draftRef(b(), r)?.draftId;
    if (
      !id ||
      r.applied ||
      r.revision?.declined ||
      r.turn?.newChapter?.declined ||
      r.turn?.thread !== thread()
    )
      return;
    return views().find(
      (v) => v.result?.kind === "drafts" && v.result.id === id,
    );
  }
  return {
    views,
    find,
    opened,
    open,
    close,
    waiting,
    taskFor,
    split: !!beforeOpen,
  };
}

function TaskDetail(p: TaskProps & { id: string }) {
  const { app, pane } = p;
  const current = () => pane.find(p.id);
  const result = () => current()?.result;
  const research = () =>
    app.studio.research
      .list(app.session.b(), app.studio.threadId())
      .find((t) => t.id === p.id);
  const skill = () => {
    const task = research();
    if (task?.kind !== "distillation" || !task.skillName) return;
    return app.session.b().skills.find((s) => s.name === task.skillName);
  };
  const draft = () => pane.waiting(result()?.id ?? "");
  return (
    <View class="gap-3">
      {result()?.kind === "cover" ? (
        <AgentCoverResult app={app} id={result()!.id} />
      ) : result()?.kind === "drafts" ? (
        draft() ? (
          [draft()!].map((r) =>
            r.turn?.newChapter ? (
              <NewChapter app={app} run={r} />
            ) : (
              <Revision app={app} run={r} />
            ),
          )
        ) : (
          <Text class={ink}>候选已处理或不在当前分支，请返回原对话核对。</Text>
        )
      ) : research() ? (
        <View class="gap-3">
          <ResearchResult app={app} task={research()!} />
          {result()?.kind === "skill" ? (
            skill() ? (
              <View class="gap-2">
                <Text class={"font-bold " + ink}>{skill()!.summary}</Text>
                <Text class={"text-sm " + ink} style={{ lineHeight: 23 }}>
                  {skill()!.body}
                </Text>
              </View>
            ) : (
              <Text class={ink}>本书技能库中已找不到同名技能。</Text>
            )
          ) : null}
        </View>
      ) : null}
      {pane.split &&
      windowSize().width < 1080 &&
      app.studio.message() &&
      result()?.kind === "drafts" ? (
        <Text class={ink}>{app.studio.message()}</Text>
      ) : null}
    </View>
  );
}

export function AgentTaskPane(p: TaskProps) {
  const { pane } = p;
  const current = pane.opened;
  return (
    <View
      testID="agentTaskResult"
      class={
        pane.split ? "flex-1" : "gap-2 rounded-lg border border-[#9c8c7045] p-3"
      }
    >
      <View class="flex-row h-12 px-4 items-center gap-2 border-b border-[#9c8c7045]">
        <Text class={"font-bold text-base " + ink}>
          {current()?.result ? titles[current()!.result!.kind] : "任务结果"}
        </Text>
        <Text
          class="flex-1 text-xs text-[#726657] dark:text-[#d0c3b9]"
          style={{ numberOfLines: 1 }}
        >
          {current()?.title}
        </Text>
        <Button
          class={
            "w-8 h-8 items-center justify-center rounded hover:bg-[#99857222]" +
            feedback
          }
          accessibilityLabel="收起任务结果"
          onPress={pane.close}
        >
          <Glyph name="close" size={13} />
        </Button>
      </View>
      {current()
        ? [current()!.id].map((id) =>
            pane.split ? (
              <Scroll class="flex-1">
                <View class="p-4">
                  <TaskDetail app={p.app} pane={pane} id={id} />
                </View>
              </Scroll>
            ) : (
              <TaskDetail app={p.app} pane={pane} id={id} />
            ),
          )
        : null}
    </View>
  );
}
