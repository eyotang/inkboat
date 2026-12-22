import { Text, View, signal, computed } from "nsh";
import { Action } from "../ui/Action";
import { DraftBody } from "./DraftBody";
import { destinationTitle } from "../core/newChapter";
import { count } from "../core/library";
import type { Run } from "../core/writing";
import type { ApplicationState } from "../state/application";

export function NewChapter(p: { app: ApplicationState; run: Run }) {
  const app = p.app,
    run = p.run,
    d = run.turn!.newChapter!;
  const studio = app.studio,
    revisions = studio.agent.revisions;
  const end = computed(() => revisions.destination(run));
  const check = signal(false);
  const editing = signal(false);
  const unavailable = () => app.session.failed() || !app.session.ready();
  const target = () => {
    const pos = end();
    if (!pos) return "";
    const title = destinationTitle(app.session.b(), pos, d.title);
    return pos.fill
      ? "填入空白章《" + title + "》"
      : "在卷末新增《" + title + "》";
  };
  const ink = "text-[#40352c] dark:text-[#fff5e8]";
  return (
    <View
      testID="newChapterCandidate"
      class="gap-2 p-3 bg-[#f1f3eb] dark:bg-[#183737] rounded-lg border border-[#998b7733]"
    >
      <Text class={"font-bold " + ink}>新章候选 · {d.title}</Text>
      <Text class={"text-sm " + ink}>
        {d.volume} · {count(run.output)} 字 ·{" "}
        {run.turn?.draftEdit?.manual
          ? "本机编辑"
          : d.verbatim
            ? "作者提供的定稿"
            : "模型生成"}
      </Text>
      {run.applied || d.declined ? (
        <Text class={ink}>{run.applied ? "已采用新章" : "已放弃新章候选"}</Text>
      ) : studio.busy() ? null : unavailable() ? (
        <Text class="text-[#a43520] dark:text-[#ffaf90]">
          请先恢复本地保存，再处理新章候选。
        </Text>
      ) : end() ? (
        <Text class={ink}>{target()} · 原有正文保持不变</Text>
      ) : (
        <Text class="text-[#a43520] dark:text-[#ffaf90]">
          卷末、前文或资料已变化，不能采用。请放弃此候选后重新准备。
        </Text>
      )}
      <DraftBody
        app={app}
        run={run}
        available={() => !!end()}
        editing={editing}
        checking={check}
      />
      {!editing() &&
      !run.applied &&
      !d.declined &&
      !studio.busy() &&
      !unavailable() ? (
        <View class="gap-2">
          {check() && end() ? (
            <Text class={ink}>
              将保存到《{app.session.b().name}》的「{d.volume}
              」。请核对以上正文和章节位置。
            </Text>
          ) : null}
          <View class="flex-row flex-wrap gap-2">
            {end() ? (
              check() ? (
                <View class="flex-row flex-wrap gap-2">
                  <Action
                    label="确认采用新章"
                    tone="primary"
                    run={() => revisions.decideChapter(run, true)}
                  />
                  <Action label="取消采用" run={() => check.set(false)} />
                </View>
              ) : (
                <Action
                  label="采用新章候选"
                  tone="primary"
                  run={() => check.set(true)}
                />
              )
            ) : null}
            <Action
              label="放弃新章候选"
              run={() => revisions.decideChapter(run, false)}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}
