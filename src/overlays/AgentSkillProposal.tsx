import { Text, View, signal } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import type { Run } from "../core/writing";
import type { ApplicationState } from "../state/application";

export function AgentSkillProposal(p: { app: ApplicationState; run: Run }) {
  const skill = () => p.run.turn!.skill!;
  const name = signal(skill().name);
  const description = signal(skill().description);
  const body = signal(p.run.output);
  const error = signal("");
  const expanded = signal("");
  const staged = () => !p.run.applied && !skill().declined;
  const decide = (accept: boolean) =>
    error.set(
      p.app.studio.agent.decideSkill(
        p.run,
        accept
          ? { name: name(), description: description(), body: body() }
          : undefined,
      ),
    );
  const field =
    "border border-[#90725455] rounded-lg px-3 py-2 text-sm dark:text-[#f9f5ed]";
  return (
    <View class="gap-2">
      <Text class="text-base font-bold dark:text-white">
        {staged()
          ? "技能候选"
          : p.run.applied
            ? "已采用技能 · " + skill().name
            : "已搁置技能 · " + skill().name}
      </Text>
      {skill().replace ? (
        <Text class="text-sm dark:text-white">
          替换作者技能 · {skill().replace?.name}
        </Text>
      ) : null}
      {skill().files ? (
        <View class="gap-2">
          <Text class="text-xs dark:text-[#dfcebc]">
            采用后保存以下附件，脚本不会自动执行。
            {skill().replace ? "原有附件将按此清单替换。" : ""}
          </Text>
          {skill().files?.map((f) => (
            <View class="gap-1">
              <Action
                label={
                  (expanded() === f.path ? "收起 " : "查看 ") +
                  f.path +
                  " · " +
                  f.content.length +
                  " 字"
                }
                compact
                run={() => expanded.set(expanded() === f.path ? "" : f.path)}
              />
              {expanded() === f.path ? (
                <Text class="text-sm dark:text-white">{f.content}</Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
      {staged() ? (
        <View class="gap-2">
          <Text class="text-xs text-[#72604c] dark:text-[#dfcebc]">
            核对技能名称、适用情形和指令。采用后可在本书输入 / 选用。
          </Text>
          <Input
            class={field + " h-10"}
            testID="agentSkillName"
            placeholder="技能名称"
            value={name()}
            maxLength={60}
            onChange={(e) => name.set(e.value)}
          />
          <Input
            class={field + " h-10"}
            testID="agentSkillDescription"
            placeholder="一句话说明适用情形"
            value={description()}
            maxLength={300}
            onChange={(e) => description.set(e.value)}
          />
          <Input
            multiline
            class={field + " h-44"}
            testID="agentSkillBody"
            placeholder="技能正文"
            maxLength={200000}
            value={body()}
            onChange={(e) => body.set(e.value)}
          />
          {error() ? (
            <Text class="text-sm text-[#993124] dark:text-[#fca785]">
              {error()}
            </Text>
          ) : null}
          <View class="flex-row flex-wrap gap-2">
            <Action
              label={skill().replace ? "确认替换技能" : "采用技能"}
              tone="primary"
              run={() => decide(true)}
              disabled={p.app.studio.busy()}
            />
            <Action
              label="暂不采用技能"
              run={() => decide(false)}
              disabled={p.app.studio.busy()}
            />
          </View>
        </View>
      ) : (
        <View class="gap-1">
          <Text class="text-xs text-[#78644e] dark:text-[#dbcfbe]">
            {skill().description}
          </Text>
          <Text class="text-sm dark:text-[#faf7ef]">{p.run.output}</Text>
        </View>
      )}
    </View>
  );
}
