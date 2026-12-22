import { destination } from "../core/providers";
import { Plans } from "./Plans";
import { SelectionActions } from "./SelectionActions";
import { Models } from "../settings/Models";
import { Studio } from "./Studio";
import { Queue } from "./Queue";
import type { ApplicationState } from "../state/application";
import { View, Text } from "nsh";
import { Input } from "nsh/base";
import { Action, dark } from "../ui/Action";
import { Task } from "../core/writing";
export function ModelTools(p: { app: ApplicationState }) {
  const { b } = p.app.session;
  const {
    model,
    idea,
    temperature,
    totals,
    workflowStatus,
    proposal,
    activeRun,
    review,
    generate,
    acceptText,
    adopt,
  } = p.app.assistant;
  return (
    <View class="gap-3">
      <Text class="dark:text-[#faf7ef]">
        工作流建书及改稿 · {destination(model())}。
        请先核对选区或草稿。云端模型逐次确认后才发送。结果及用量保存在本书历史。
      </Text>
      <Input
        class="h-9 text-[#282621] dark:text-[#faf7ef] bg-white dark:bg-[#20393a] px-2"
        testID="localModel"
        placeholder="本地模型名"
        value={model()}
        onChange={(e) => model.set(e.value)}
      />
      <Models app={p.app} />
      <Input
        testID="modelDraft"
        placeholder="构思、章纲、待改片段或自定义指令"
        multiline
        class="h-24 dark:text-[#faf7ef]"
        value={idea()}
        onChange={(e) => idea.set(e.value, temperature())}
      />
      {temperature() !== undefined ? (
        <View class="flex-row items-center flex-wrap gap-2">
          <Text class="text-sm dark:text-white">
            「自定义」草稿温度 {temperature()}
          </Text>
          <Action label="改用模型默认温度" run={() => idea.set(idea())} />
        </View>
      ) : null}
      <Action
        label={p.app.suggestion.running() ? "停止续写" : "生成流式续写"}
        disabled={!p.app.suggestion.running() && p.app.workflow.actionLocked()}
        run={() =>
          p.app.suggestion.running()
            ? p.app.suggestion.discard()
            : p.app.suggestion.generate()
        }
      />
      <Text class="dark:text-[#faf7ef]">{p.app.suggestion.message()}</Text>
      {p.app.suggestion.running() ? (
        <Text class="dark:text-[#faf7ef]">{p.app.suggestion.text()}</Text>
      ) : null}
      <Plans app={p.app} />
      <Studio app={p.app} />
      <Queue app={p.app} />
      <Action label="生成书名和章纲" run={() => generate()} />
      {(
        [
          ["正文", "设定", "润色"],
          ["扩写", "纠错", "取名"],
          ["简介", "拆解", "自定义"],
        ] as Task[][]
      ).map((line) => (
        <View class="flex-row gap-3">
          {line.map((t) => (
            <Action label={t} run={() => generate(t)} />
          ))}
        </View>
      ))}
      {idea().trim() && !p.app.assistant.templateDraft() ? (
        <SelectionActions app={p.app} />
      ) : null}
      <Text class="dark:text-[#faf7ef]">{workflowStatus()}</Text>
      {proposal() ? <Action label="按章纲新建作品" run={adopt} /> : null}
      {activeRun() &&
      !activeRun()?.stepId &&
      !activeRun()?.revision &&
      !activeRun()?.applied &&
      !proposal() &&
      b().runs?.includes(activeRun()!) ? (
        <View class="flex-row flex-wrap gap-2">
          {p.app.assistant.selection.canReplace(activeRun()) ? (
            <Action label="替换原选区" run={p.app.assistant.applySelection} />
          ) : null}
          <Action
            label="追加本章"
            disabled={p.app.workflow.actionLocked()}
            run={() => acceptText(false)}
          />
          <Action label="追加设定" run={() => acceptText(true)} />
          <Action label="放弃采纳" run={() => review(null)} />
        </View>
      ) : null}
      <Text class="dark:text-[#faf7ef]">
        本书工作流历史 · 输入 / 输出 token 合计 {totals().input} /{" "}
        {totals().output}
      </Text>
      {(b().runs ?? [])
        .filter(
          (r) =>
            !r.turn?.removed &&
            !r.turn?.material &&
            !r.turn?.creation &&
            !r.turn?.skill &&
            !r.turn?.newChapter &&
            !r.turn?.paused,
        )
        .map((r) => (
          <Action
            label={
              r.task +
              " · " +
              r.model +
              " · " +
              r.inputTokens +
              " / " +
              r.outputTokens +
              (r.applied
                ? " 已采纳"
                : r.revision?.declined
                  ? " 已放弃"
                  : r.revision
                    ? " 在 Agent 写作中审阅"
                    : " 待查看") +
              " · " +
              new Date(r.time).toLocaleString()
            }
            run={() => review(r)}
          />
        ))}
    </View>
  );
}
