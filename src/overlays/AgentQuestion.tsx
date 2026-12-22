import { Text, View, signal } from "nsh";
import { Input } from "nsh/base";
import type { AuthorPrompt } from "../core/agentQuestions";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";

export function AgentQuestion(p: {
  app: ApplicationState;
  prompt: AuthorPrompt;
}) {
  const agent = p.app.studio.agent;
  const chosen = signal<number[]>([]);
  const body = signal("");
  const canSubmit = () =>
    body().length <= 4000 && (!!chosen().length || !!body().trim());
  function toggle(index: number) {
    const values = chosen();
    chosen.set(
      values.includes(index)
        ? values.filter((i) => i !== index)
        : p.prompt.multiple
          ? [...values, index]
          : [index],
    );
  }
  const submit = (action: "pause" | "continue") => (
    <Action
      tone={p.prompt.afterAnswer === action ? "primary" : "normal"}
      label={action === "pause" ? "保存回答并暂停" : "提交回答"}
      run={() => agent.respond(p.prompt, chosen(), body(), action)}
      disabled={!canSubmit()}
    />
  );
  return (
    <View class="gap-3 border border-[#97745250] rounded-lg bg-[#fffdf8] dark:bg-[#292622] p-4">
      <Text class="text-xs font-bold text-[#8d3427] dark:text-[#ffc3b2]">
        询问作者
      </Text>
      <Text class="font-bold text-base dark:text-[#faf7ef]">
        {p.prompt.question}
      </Text>
      {p.prompt.options.length ? (
        <Text class="text-sm text-[#716356] dark:text-[#ddcebc]">
          {p.prompt.multiple ? "可以选择多项" : "选择一项"}
        </Text>
      ) : null}
      {p.prompt.options.map((o, i) => (
        <View class="gap-1">
          <Action
            row
            label={o.title}
            selected={chosen().includes(i)}
            run={() => toggle(i)}
          />
          {o.description ? (
            <Text class="text-sm text-[#716356] dark:text-[#ddcebc]">
              {o.description}
            </Text>
          ) : null}
        </View>
      ))}
      <Text class="text-sm dark:text-[#faf7ef]">
        {p.prompt.options.length ? "也可以直接写你的想法" : "你的回答"}
      </Text>
      <Input
        testID="agentAnswer"
        multiline
        maxLength={4000}
        placeholder="写下你的回答"
        class="px-3 py-2 text-sm dark:text-white rounded-lg border border-[#97745250] h-24"
        value={body()}
        onChange={(e) => body.set(e.value)}
      />
      {body().length > 4000 ? (
        <Text class="text-sm text-[#983122] dark:text-[#ff9f88]">
          回答超过 4000 字符，请缩短
        </Text>
      ) : null}
      <Text class="text-xs text-[#716356] dark:text-[#ddcebc]">
        提交后先核对再发送。暂停会把回答保存在本书对话中。
      </Text>
      <View class="flex-row flex-wrap items-center gap-2">
        <Action label="取消本次选择" run={agent.cancel} />
        {submit("pause")}
        {submit("continue")}
      </View>
    </View>
  );
}
