import { StudyText } from "./StudyText";
import { PendingThreads } from "./PendingThreads";
import { PiBranches } from "./PiBranches";
import { AgentMenu, AgentSelections } from "./AgentMenu";
import { destination, isRemote } from "../core/providers";
import { createTaskPane, type TaskPane } from "./AgentTaskPane";
import { AgentReply } from "./AgentReply";
import { Journal } from "./Journal";
import { BookTools } from "./BookTools";
import { Queue } from "./Queue";
import { Breakdown } from "./Breakdown";
import { StudyReport } from "./StudyReport";
import { Skills } from "./Skills";
import { Context } from "./Context";
import { Threads } from "./Threads";
import type { ApplicationState } from "../state/application";
import { Field } from "../ui/Field";
import { cleanup, computed, View, Text } from "nsh";
import { bookLabel } from "../core/identity";
import { Action } from "../ui/Action";
export function Studio(p: { app: ApplicationState; study?: () => boolean; pane?: TaskPane }) {
  const m = p.app.studio;
  const pane = p.pane ?? createTaskPane(p.app);
  if(!p.study) cleanup(m.agent.release);
  const homeAgent = () =>
    p.app.palette.fromHome() && p.app.palette.detail() === "Agent 写作";
  const chatRows = computed(() => m.history().slice().reverse());
  const study = () => !homeAgent() || p.study?.() || m.breakdown.running();
  const model = p.app.assistant.model;
  return (
    <View class="gap-2">
      {!homeAgent() || !m.opened() ? (
        <Action
          label={m.opened() ? "收起工作台" : "拆解与写作对话"}
          run={m.toggle}
        />
      ) : null}
      {p.app.assistant.idea() && !m.question() ? (
        <Action
          label="带入模型草稿预览对话"
          run={() => {
            if (!m.opened()) m.toggle();
            m.question.set(p.app.assistant.idea());
            m.prepare("写作对话");
          }}
        />
      ) : null}
      {m.opened() ? (
        <View class="gap-2">
          {homeAgent() ? (
            <View class="gap-6">
              {chatRows().map((r, i) => (
                <AgentReply
                  app={p.app}
                  run={r}
                  pane={pane}
                  preceding={chatRows()[i - 1]}
                />
              ))}
            </View>
          ) : (
            <Text class="dark:text-[#faf7ef]">
              拆解工作台 · 当前作品{" "}
              {bookLabel(p.app.session.data(), p.app.session.b())}
            </Text>
          )}
          {study() ? (
            <View class="gap-2">
              <Breakdown app={p.app} />
              <Journal app={p.app} />
              <Action label="选择 TXT 分章拆解" run={m.pick} />
              <Action
                label="选择 Markdown、Word DOCX 或 EPUB 提取文字"
                run={m.pick}
              />
              {m.staged() ? (
                <View class="gap-1">
                  <Text class="dark:text-[#faf7ef]">
                    {m.staged()?.name} · 共 {m.staged()?.chapters.length} 章
                  </Text>
                  <Text class="dark:text-white">
                    {m.staged()?.chapters[0].body.slice(0, 120)}
                  </Text>
                  <Action
                    label={
                      m.context.file() ? "移除本轮文件" : "仅本轮带入文件文字"
                    }
                    run={m.attachFile}
                  />
                  <Action label="另建拆解作品" run={m.add} />
                </View>
              ) : null}
              <StudyReport app={p.app} />
            </View>
          ) : null}
          {!homeAgent() ? (
            <View class="gap-2">
              <Text class="dark:text-[#faf7ef]">
                写作对话 · 预览最近六轮和新问题，确认后问题和回答存入本书
              </Text>
              <PendingThreads app={p.app}/>
              <View class="flex-row flex-wrap gap-2">
                <Action label="新对话" run={m.newThread} />
                {m.threads().map((id, i) => (
                  <Action
                    label={
                      "对话 " + (i + 1) + (m.threadId() === id ? " · 当前" : "")
                    }
                    run={() => m.select(id)}
                  />
                ))}
              </View>
              {!homeAgent() ? (
                <View class="gap-2">
                  <Threads app={p.app} />
                  <Skills app={p.app} />
                  <Context app={p.app} />
                </View>
              ) : null}
              <AgentSelections app={p.app} />
              <Field
                testID="studioQuestion"
                placeholder="本轮问题"
                value={m.question()}
                change={(value) => {
                  m.context.mentions.sync(value);
                  m.question.set(value);
                  m.cancel();
                }}
              />
              <AgentMenu app={p.app} />
              <View class="flex-row flex-wrap gap-3">
                <Action
                  label="预览对话输入"
                  run={() => m.prepare("写作对话")}
                />
                <Action label="预览本书工具对话" run={m.previewTools} />
                {m.agent.hasPi ? (
                  <Action
                    label="Pi 写作"
                    tone="primary"
                    run={() => m.previewTools(true)}
                  />
                ) : null}
              </View>
            </View>
          ) : null}
          <PiBranches app={p.app} />
          <BookTools app={p.app} pane={pane} />
          <Text class="dark:text-[#faf7ef]">{m.message()}</Text>
          {p.app.palette.detail() === "Agent 写作" &&
          (!homeAgent() ||
            p.app.queue.next() ||
            p.app.queue.batch.planning() ||
            p.app.queue.message()) ? (
            <Queue app={p.app} agent />
          ) : null}
          {m.preview() && !m.busy() ? (
            <View class="gap-1">
              <Text class="dark:text-[#faf7ef]">
                确认后发送以下数据、模型名和任务指令到
                {destination(m.preview()?.model)} ·{" "}
                {m.preview()?.model || "尚未选择模型"}
              </Text>
              {m.preview()?.task === "写作对话" ? (
                <Text class="dark:text-[#faf7ef]">{m.preview()?.text}</Text>
              ) : <StudyText text={m.preview()?.text ?? ""} />}
              <Action
                label={
                  isRemote(m.preview()?.model) ? "核对云端请求" : "确认本机生成"
                }
                run={m.confirm}
              />
              <Action label="取消本次生成" run={m.cancel} />
            </View>
          ) : null}
          {(!homeAgent() ? m.history() : [])
            .concat(study() ? m.reports() : [])
            .map((r) => (
              <AgentReply app={p.app} run={r} pane={pane} />
            ))}
        </View>
      ) : null}
    </View>
  );
}
