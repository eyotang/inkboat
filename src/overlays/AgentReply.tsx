import { StudyText } from "./StudyText";
import {mentionLabel} from "../core/agentMentions";
import { threadEvent } from "../core/threadGroups";
import { Glyph } from "../ui/Glyph";
import type { TaskPane } from "./AgentTaskPane";
import { AgentBatchStart } from "./AgentBatch";
import { AgentMaterial } from "./AgentMaterial";
import { AgentCreation } from "./AgentCreation";
import { AgentSkillProposal } from "./AgentSkillProposal";
import { Revision } from "./Revision";
import { NewChapter } from "./NewChapter";
import { Clipboard, Text, View, signal } from "nsh";
import { Button, TextView } from "nsh/base";
import { AgentLogo } from "../ui/AgentLogo";
import { Action, feedback } from "../ui/Action";
import { toolNames } from "../core/bookTools";
import type { Run } from "../core/writing";
import type { ApplicationState } from "../state/application";
const ink = "text-[#332c26] dark:text-[#eee9df]";
const muted = "text-xs text-[#736657] dark:text-[#d2c1b4]";
// Only hide the ID line of a verified task receipt. Copying the reply and
// resuming the conversation still use the original run, including its ID.
function receiptText(run: Run, text: string, pane: TaskPane) {
  if (!run.turn || !text.includes("\n任务编号 ")) return text;
  return text.replace(/\n任务编号 ([^\s]+)(?=\n|$)/g, (line, id: string) => {
    if (run.agentTaskId === id) return "";
    // Control receipts do not own the task. Match its book, scope and
    // conversation before suppressing a line in an otherwise ordinary reply.
    const task = pane.find(id);
    if (!task || task.thread !== run.turn!.thread) return line;
    const prefix =
      task.kind === "breakdown"
        ? "拆书 · "
        : task.kind === "distillation"
          ? "文风蒸馏 · "
          : "";
    return text.startsWith(
      prefix + "《" + task.title + "》" + task.scope + " · ",
    )
      ? ""
      : line;
  });
}
function ReplyText(p: { text: string }) {
  return (
    <View>
      {/[*#_~`>|*!\[\]]/.test(p.text) ? (
        <TextView
          selectable
          markdown={p.text}
          options={{
            html: false,
            images: false,
            links: false,
            preserveLineBreaks: true,
          }}
        />
      ) : (
        <Text class={"text-base " + ink} style={{ lineHeight: 28 }}>
          {p.text}
        </Text>
      )}
    </View>
  );
}
export function AgentReply(p: {
  app: ApplicationState;
  run: Run;
  pane: TaskPane;
  preceding?: Run;
}) {
  const m = p.app.studio,
    r = p.run;
  const event = threadEvent(r.turn);
  const continues = () =>
    !!event &&
    event.kind !== "batch_chapter" &&
    event.kind !== "batch_completed" &&
    p.preceding?.agentTaskId === event.taskId &&
    p.preceding.turn?.thread === r.turn?.thread;
  const expanded = signal(false),
    copied = signal("");
  const copy = (question: boolean) => (
    <Button
      class={"self-start rounded px-1 py-1 hover:bg-[#9474511f]" + feedback}
      accessibilityLabel={question ? "复制提问" : "复制回复"}
      onPress={async () => {
        try {
          const outcome = await Clipboard.writeText(
            question ? r.turn!.question : r.output,
          );
          copied.set(
            outcome === "failed"
              ? "复制失败"
              : question
                ? "提问已复制"
                : "回复已复制",
          );
        } catch {
          copied.set("复制失败");
        }
      }}
    >
      <Text class={muted}>复制</Text>
    </Button>
  );
  return (
    <View class="gap-2">
      {event ? (
        <View class="items-start mt-1 mb-2" style={{ paddingLeft: 34 }}>
          <View
            testID="agentEvent"
            class="self-start flex-row items-center gap-2 px-3.5 py-[5px] rounded-full bg-[#88775b14] dark:bg-[#fdf2dd14]"
          >
            <Glyph name="openBook" size={12} />
            <Text class={"shrink text-[13px] " + muted}>{event.label}</Text>
          </View>
        </View>
      ) : (
        <View class="items-end pl-8">
          <Text
            class={"text-base px-3.5 py-2.5 rounded-xl bg-[#9974511f] " + ink}
            style={{ lineHeight: 28, maxWidth: "92%" }}
          >
            {r.turn?.question || (r.studyPart ? "章节小结" : r.task)}
          </Text>
          {r.turn?.references?.map(ref=><Text class={"text-xs pt-1 "+ink}>{mentionLabel(ref)}</Text>)}
          {r.turn ? <View>{copy(true)}</View> : null}
        </View>
      )}
      {!continues() ? (
        <View class="flex-row items-center gap-2.5">
          <AgentLogo size={24} />
          <Text class={"font-bold " + ink} style={{ fontSize: 15 }}>
            砚舟
          </Text>
        </View>
      ) : null}
      <View class="gap-2" style={{ paddingLeft: 34 }}>
        {!continues() ? (
          <View class="mt-1 mb-2 border-t border-[#94774a40]" />
        ) : null}
        {r.pi?.tools?.length ? (
          <View class="gap-1">
            <Button
              class={"self-start rounded py-1" + feedback}
              onPress={() => expanded.set(!expanded())}
            >
              <Text class={muted}>
                {expanded() ? "收起过程" : "查看过程"} · {r.pi.tools.length} 步{" "}
                {expanded() ? "⌃" : "⌄"}
              </Text>
            </Button>
            {expanded()
              ? r.pi.tools.map((name, i) => (
                  <Text class={muted}>
                    {i + 1}.{" "}
                    {Object.hasOwn(toolNames, name)
                      ? toolNames[name as keyof typeof toolNames]
                      : name}
                  </Text>
                ))
              : null}
          </View>
        ) : null}
        {r.turn?.decisions?.map((d) => (
          <Text class="p-3 rounded-lg text-sm bg-[#a48c5917] text-[#54412d] dark:text-[#ecdcc8]">
            {d}
          </Text>
        ))}
        {r.turn?.material ? (
          <AgentMaterial app={p.app} run={r} />
        ) : r.turn?.creation ? (
          <AgentCreation app={p.app} run={r} />
        ) : p.pane.taskFor(r) ? (
          <Action
            label={
              "打开文档 · " +
              (r.revision?.title || r.turn?.newChapter?.title || "章节正文") +
              " · 待采用"
            }
            run={() => {
              const task = p.pane.taskFor(r);
              if (task && p.pane.opened()?.id !== task.id) p.pane.open(task);
            }}
          />
        ) : r.turn?.newChapter ? (
          <NewChapter app={p.app} run={r} />
        ) : r.turn?.skill ? (
          <AgentSkillProposal app={p.app} run={r} />
        ) : r.revision ? (
          <Revision app={p.app} run={r} />
        ) : r.study ? (
          <StudyText text={m.historyText(r)} original={r.output} />
        ) : (
          <ReplyText text={receiptText(r, m.historyText(r), p.pane)} />
        )}
        {r.turn?.paused &&
        m.history()[0] === r &&
        !m.question() &&
        !m.busy() ? (
          <Action
            label="从回答继续"
            run={() => {
              m.question.set("按上次确定的方向继续。");
              m.previewTools(m.agent.hasPi);
            }}
          />
        ) : null}
        {r.batchGoals && !p.app.queue.next() && !p.app.queue.planning() ? (
          <AgentBatchStart app={p.app} run={r} />
        ) : null}

        <View class="flex-row items-center flex-wrap gap-2">
          {copy(false)}
          {copied() ? <Text class={muted}>{copied()}</Text> : null}
          {!r.applied &&
          !r.revision &&
          !r.turn?.material &&
          !r.turn?.creation &&
          !r.turn?.skill &&
          !r.turn?.newChapter &&
          !r.turn?.paused ? (
            <Action
              compact
              label={r.turn ? "留作灵感卡" : "保存为参考卡"}
              run={() => m.retain(r)}
            />
          ) : null}
        </View>
      </View>
    </View>
  );
}
