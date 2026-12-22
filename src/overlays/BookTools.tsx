import { maxToolSteps } from "../core/agentLimits";
import { AgentCover } from "./AgentCover";
import { ScriptRequest } from "./ScriptReview";
import { AttachmentReview } from "./AttachmentReview";
import type { TaskPane } from "./AgentTaskPane";
import { AgentTasks, TaskControlReview } from "./AgentTasks";
import { ResearchTask } from "./ResearchTask";
import { WritingDecision } from "./WritingDecision";
import { RankingRequest } from "./RankingRequest";
import { destination } from "../core/providers";
import { View, Text, cleanup, signal } from "nsh";
import { Action } from "../ui/Action";
import { PassageChoice, PassagePreview } from "./PassageChoice";
import { AgentQuestion } from "./AgentQuestion";
import { toolTitle } from "../core/bookTools";
import { bookLabel } from "../core/identity";
import type { MemoryChange } from "../core/agentMemory";
import type { ApplicationState } from "../state/application";

function MemoryRequest(p: { app: ApplicationState; change: MemoryChange }) {
  const { deleting, scope, old, content, anchor } = p.change;
  const choose = (yes: boolean) =>
    p.app.studio.agent.decideMemory(p.change, yes);
  return (
    <View class="gap-3 border border-[#97745250] rounded-lg bg-[#fffdf8] dark:bg-[#292622] p-4">
      <Text class="font-bold text-base dark:text-white">
        {deleting ? "忘记这条记忆？" : "记住这条内容？"}
      </Text>
      <Text class="text-sm dark:text-[#ddd3c5]">
        {scope === "author" ? "作者偏好（所有作品）" : "当前作品事实"}
        {anchor ? " · 从《" + anchor.title + "》之后生效" : ""}
      </Text>
      {old && !deleting ? (
        <Text class="text-sm text-[#716356] dark:text-[#ddcebc]">
          原记忆 · {old.content}
        </Text>
      ) : null}
      <Text class="dark:text-white">{content}</Text>
      <Text class="text-xs text-[#716356] dark:text-[#ddcebc]">
        {old
          ? "确认后在本机更改记忆并结束本轮，不再回传旧内容。"
          : "确认后保存到本机，回传结果前仍需核对。"}
      </Text>
      <View class="flex-row flex-wrap gap-2">
        <Action
          label={deleting ? "忘记" : "记住"}
          tone={deleting ? "destructive" : "primary"}
          run={() => choose(true)}
        />
        <Action label="取消" run={() => choose(false)} />
      </View>
    </View>
  );
}
export function BookTools(p: { app: ApplicationState; pane: TaskPane }) {
  const m = p.app.studio,
    tool = m.agent;
  const unmount = m.tasks.mount();
  cleanup(unmount);
  const pending = tool.preview;
  const drafting = () => pending()?.steps.at(-1)?.call.name === "write_prose";
  const selection = () =>
    drafting() && !!pending()?.steps.at(-1)?.call.args.selection;
  const revising = () => !!pending()?.steps.at(-1)?.call.args.draftId;
  const expanded = signal("");
  const reviewing = () =>
    !!(
      selection() ||
      pending()?.locating ||
      pending()?.plan ||
      pending()?.script ||
      pending()?.reparse ||
      pending()?.taskControl ||
      pending()?.research ||
      pending()?.cover ||
      pending()?.preparation ||
      pending()?.ranking ||
      pending()?.control
    );
  const expandedKey = () =>
    pending()?.id + "|" + pending()?.steps.length + "|" + pending()?.revision;
  const details = () => !reviewing() || expanded() === expandedKey();
  cleanup(tool.cancel);
  return (
    <View>
      <AgentTasks app={p.app} pane={p.pane} />
      {pending() ? (
        <View class="gap-2 p-3 bg-[#f4f2eb] dark:bg-[#1b3333] rounded-lg">
          <Text class="font-bold dark:text-white">
            {pending()!.pi ? "Pi 1.3.0 · " : ""}
            {bookLabel(p.app.session.data(), pending()!.owner)} ·{" "}
            {drafting() ? pending()!.writer : pending()!.model}
          </Text>
          {reviewing() ? (
            <View class="gap-2">
              <Text class="text-base dark:text-white">
                {pending()?.platform?.event.label ?? pending()?.question}
              </Text>
              {pending()?.steps.length && !selection() ? (
                <Action
                  compact
                  label={
                    details()
                      ? "收起本轮过程"
                      : "查看已确认的工具 · " + pending()?.steps.length + " 步"
                  }
                  run={() => expanded.set(details() ? "" : expandedKey())}
                />
              ) : null}
            </View>
          ) : (
            <Text class="text-sm dark:text-[#d8d6ca]">
              工具可查作品资料、写作资源和榜单，询问创作方向，提交资料或正文候选。写章纲前会显示要填入或追加的章节。每轮最多{" "}
              {maxToolSteps} 次，逐次确认。记忆变更和候选采用都由你决定。
            </Text>
          )}
          {pending()?.repair && !drafting() ? (
            <Text class="font-bold text-[#873c26] dark:text-[#ffbfa3]">
              模型没有提交改稿候选
            </Text>
          ) : null}
          {details() && !drafting() && !pending()?.repair
            ? pending()?.history?.map((row) => (
                <Text class="text-sm dark:text-[#e8ded0]">
                  {row.role === "user" ? "作者 · " : "助手 · "}
                  {row.content}
                </Text>
              ))
            : null}
          {!reviewing() ? (
            <Text class="dark:text-white">
              {pending()?.platform?.event.label ?? tool.outgoing(pending()!)}
            </Text>
          ) : null}
          {selection() ? (
            <PassagePreview result={pending()!.steps.at(-1)!.result} />
          ) : null}
          {details() && !selection()
            ? pending()!.steps.map((s, i) => (
                <View class="gap-1">
                  <Text class="font-bold dark:text-white">
                    {"本书工具 · " + toolTitle(s.call)}
                  </Text>
                  <Text class="text-xs dark:text-[#d8d6ca]">
                    {i + 1} / {maxToolSteps} · {(s.call.wire ?? s.call).name}{" "}
                    {JSON.stringify((s.call.wire ?? s.call).args)}
                  </Text>
                  <Text class="dark:text-white">
                    {JSON.stringify(JSON.parse(s.result), null, 2)}
                  </Text>
                </View>
              ))
            : null}
          {tool.streaming() ? (
            <View class="gap-1">
              <Text class="text-xs dark:text-[#d8d6ca]">Pi 正在回复</Text>
              <Text class="dark:text-white">{tool.streaming()}</Text>
            </View>
          ) : null}
          {pending()?.locating ? (
            <PassageChoice app={p.app} choice={pending()!.locating!} />
          ) : pending()?.reparse ? (
            <AttachmentReview
              review={pending()!.reparse!.review}
              accept={tool.acceptReparse}
              cancel={tool.cancel}
              disabled={m.busy()}
            />
          ) : pending()?.taskControl ? (
            <TaskControlReview
              view={pending()!.taskControl!.view}
              action={pending()!.taskControl!.action}
              accept={tool.acceptTaskControl}
              cancel={tool.cancel}
              disabled={m.busy()}
            />
          ) : pending()?.research ? (
            <ResearchTask
              review={pending()!.research!}
              accept={tool.acceptResearch}
              cancel={tool.cancel}
            />
          ) : pending()?.script ? (
            <ScriptRequest
              review={pending()!.script!.review}
              busy={m.busy()}
              accept={tool.acceptScript}
              cancel={tool.cancel}
            />
          ) : pending()?.cover ? (
            <AgentCover
              title={pending()!.owner.name}
              request={pending()!.cover!}
              accept={tool.acceptCover}
              cancel={tool.cancel}
            />
          ) : pending()?.control ? (
            <View class="gap-3">
              <Text class="font-bold dark:text-white">
                {pending()?.control === "pause"
                  ? "暂停当前阶段？"
                  : "结束当前阶段？"}
              </Text>
              <Text class="text-sm dark:text-[#ddd3c5]">
                已保存的内容和候选会保留，本轮不会再请求模型。
              </Text>
              <View class="flex-row gap-2">
                <Action
                  label={
                    pending()?.control === "pause"
                      ? "确认暂停"
                      : "确认结束本阶段"
                  }
                  run={tool.confirmControl}
                />
                {pending()?.steps.at(-1)?.call.position && !m.busy() ? (
                  <Action label="重新选择位置" run={tool.reselect} />
                ) : null}
                <Action label="取消工具对话" run={tool.cancel} />
              </View>
            </View>
          ) : pending()?.preparation ? (
            <WritingDecision request={pending()!.preparation!} app={p.app} />
          ) : pending()?.plan ? (
            <View class="gap-3">
              <Text class="font-bold dark:text-white">
                写章纲 · {pending()!.plan!.review.volume}
              </Text>
              {pending()!.plan!.review.planned.map((row) => (
                <View class="gap-1">
                  <Text class="font-bold dark:text-white">
                    第{row.chapterNo}章 {row.title}
                  </Text>
                  <Text class="text-xs text-[#846741] dark:text-[#ebbf93]">
                    {row.filledBlank
                      ? "填入空白章节《" + row.previousTitle + "》并更新章名"
                      : "在卷末追加"}
                  </Text>
                  <Text class="dark:text-white">{row.summary}</Text>
                  {row.planMeta.beats.map((beat, i) => (
                    <Text class="text-sm dark:text-[#ddd3c5]">
                      {i + 1}. {beat}
                    </Text>
                  ))}
                  {row.planMeta.characters.length ? (
                    <Text class="text-sm dark:text-[#ddd3c5]">
                      出场人物 · {row.planMeta.characters.join("、")}
                    </Text>
                  ) : null}
                </View>
              ))}
              <View class="flex-row gap-2">
                <Action label="写入目录" run={tool.acceptPlans} />
                <Action label="取消写章纲" run={tool.cancel} />
              </View>
            </View>
          ) : pending()?.ranking ? (
            <RankingRequest
              review={pending()!.ranking!.review}
              accept={tool.acceptRanking}
              cancel={tool.cancel}
            />
          ) : pending()?.memory ? (
            <MemoryRequest app={p.app} change={pending()!.memory!.change} />
          ) : pending()?.waiting ? (
            <AgentQuestion app={p.app} prompt={pending()!.waiting!.prompt} />
          ) : (
            <View class="gap-2">
              <Text class="text-sm dark:text-[#d8d6ca]">
                {drafting()
                  ? (selection()
                      ? "仅发送本次选段改稿简报至"
                      : "仅发送最后一项中的内容至") +
                    destination(pending()?.writer) +
                    "，不附对话历史。"
                  : "确认后向" +
                    destination(pending()?.model) +
                    "发送以上对话和工具结果。最终回答会保存到本书对话。"}
              </Text>
              <View class="flex-row flex-wrap gap-3">
                {!m.busy() ? (
                  <Action
                    label={
                      drafting()
                        ? pending()?.steps.at(-1)?.call.args.standalone
                          ? "确认生成独立文本"
                          : pending()?.steps.at(-1)?.call.args.selection
                            ? "确认生成选段改稿"
                            : revising()
                              ? "确认生成候选修改"
                              : pending()?.steps.at(-1)?.call.args.volumeId
                                ? "确认生成新章候选"
                                : "确认生成改稿候选"
                        : pending()?.repair
                          ? "确认补交候选"
                          : pending()!.steps.length
                            ? "确认回传本次结果"
                            : "确认请求工具对话"
                    }
                    run={tool.confirm}
                  />
                ) : null}
                {pending()?.steps.at(-1)?.call.position && !m.busy() ? (
                  <Action label="重新选择位置" run={tool.reselect} />
                ) : null}
                <Action label="取消工具对话" run={tool.cancel} />
              </View>
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}
