import { View, Text, cleanup } from "nsh";
import { Action } from "../ui/Action";
import { toolNames } from "../core/bookTools";
import { bookLabel } from "../core/identity";
import type { ApplicationState } from "../state/application";
export function BookTools(p: { app: ApplicationState }) {
  const m = p.app.studio,
    tool = m.agent;
  const pending = tool.preview;
  const drafting = () => pending()?.steps.at(-1)?.call.name === "write_prose";
  cleanup(tool.cancel);
  return (
    <View>
      {pending() ? (
        <View class="gap-2 p-3 bg-[#f4f2eb] dark:bg-[#1b3333] rounded-lg">
          <Text class="font-bold dark:text-white">
            {bookLabel(p.app.session.data(), pending()!.owner)} ·{" "}
            {pending()!.model}
          </Text>
          <Text class="text-sm dark:text-[#d8d6ca]">
            可查本书信息、目录、正文、资料和记忆，最多四次。结果逐次确认。模型可提交章节改稿候选，须由你对照后采用。
          </Text>
          <Text class="dark:text-white">{pending()!.text}</Text>
          {pending()!.steps.map((s, i) => (
            <View class="gap-1">
              <Text class="font-bold dark:text-white">
                {"本书工具 · " + toolNames[s.call.name]}
              </Text>
              <Text class="text-xs dark:text-[#d8d6ca]">
                {i + 1} / 4 · {s.call.name} {JSON.stringify(s.call.args)}
              </Text>
              <Text class="dark:text-white">
                {JSON.stringify(JSON.parse(s.result), null, 2)}
              </Text>
            </View>
          ))}
          <Text class="text-sm dark:text-[#d8d6ca]">
            {drafting()
              ? "仅发送最后一项中的作者要求和原章至 127.0.0.1:11434，不附对话历史。"
              : "确认后向 127.0.0.1:11434 发送以上对话和工具结果。最终回答会保存到本书对话。"}
          </Text>
          <View class="flex-row flex-wrap gap-3">
            {!m.busy() ? (
              <Action
                label={
                  drafting()
                    ? "确认生成改稿候选"
                    : pending()!.steps.length
                      ? "确认回传本次结果"
                      : "确认请求工具对话"
                }
                run={tool.confirm}
              />
            ) : null}
            <Action label="取消工具对话" run={tool.cancel} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
