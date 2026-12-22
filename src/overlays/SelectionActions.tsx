import { signal, Text, View } from "nsh";
import { Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import type { Card } from "../core/cards";
import { Action } from "../ui/Action";

const actions = [
  ["deai", "去AI味"],
  ["voice", "按人物口吻"],
  ["custom", "自定义改写"],
] as const;
type Mode = (typeof actions)[number][0];

export function SelectionActions(p: { app: ApplicationState }) {
  const { assistant: m, session: s } = p.app;
  const selected = signal<{ mode: Mode; owner: ReturnType<typeof s.b> } | null>(
    null,
  );
  const card = signal<Card | undefined>(undefined),
    instruction = signal(""),
    composing = signal(false);
  const mode = () =>
    selected()?.owner === s.b() ? selected()?.mode : undefined;
  const current = () => {
    const person = card();
    return mode() === "voice" && person && m.voices().includes(person)
      ? person
      : undefined;
  };
  const disabled = () =>
    !m.idea().trim() ||
    p.app.workflow.actionLocked() ||
    m.workflowStatus() === "生成中" ||
    m.templateDraft();
  function toggle(key: Mode) {
    if (selected()?.owner !== s.b()) instruction.set("");
    card.set(undefined);
    composing.set(false);
    selected.set(mode() === key ? null : { mode: key, owner: s.b() });
  }
  function send() {
    const key = mode();
    if (!key || disabled() || composing()) return;
    void m.generateSelection(key, {
      character: current(),
      instruction: instruction(),
    });
  }
  return (
    <View class="gap-2">
      <View class="flex-row flex-wrap gap-2">
        {actions.map(([key, label]) => (
          <Action
            compact
            label={label}
            testID={"selection-" + key}
            selected={mode() === key}
            run={() => toggle(key)}
            disabled={disabled()}
          />
        ))}
      </View>
      {mode() ? (
        <View class="rounded-lg p-3 gap-2 border border-[#96866b50] bg-[#96866b0c]">
          <Text class="text-sm text-[#706354] dark:text-[#ddd3c5]">
            {mode() === "custom"
              ? "只提交上方草稿与以下指令。"
              : mode() === "voice"
                ? "只提交上方草稿、所选人物名与语言指纹。"
                : "只提交上方草稿，保留原文事件和叙述视角。"}
            结果由你决定是否采用。
          </Text>
          {mode() === "custom" ? (
            <Input
              multiline
              testID="selection-instruction"
              class="h-20 px-2 py-2 rounded-md border border-[#96866b50] dark:text-white"
              value={instruction()}
              placeholder="输入你想怎样改写这一段"
              onChange={(e) => instruction.set(e.value)}
              onCompositionChange={(e) => composing.set(e.composing)}
            />
          ) : null}
          {mode() === "voice" ? (
            <View class="gap-2">
              {m.voices().length ? (
                <View class="flex-row flex-wrap gap-2">
                  {m.voices().map((person, i) => (
                    <Action
                      compact
                      testID={"selection-voice-" + i}
                      label={
                        person.title +
                        (person.character?.voice?.trim() ? "" : "（无指纹）")
                      }
                      selected={person === current()}
                      run={() => card.set(person)}
                    />
                  ))}
                </View>
              ) : (
                <Text class="dark:text-white">
                  本书还没有可用的人物，请先在「角色」中添加。
                </Text>
              )}
              {current() ? (
                <Text class="dark:text-white">
                  {current()!.character?.voice?.trim() ||
                    "未填写语言指纹，将根据上方草稿推断。"}
                </Text>
              ) : null}
            </View>
          ) : null}
          <Action
            label={"确认" + actions.find(([key]) => key === mode())?.[1]}
            tone="primary"
            testID="selection-submit"
            disabled={
              disabled() ||
              composing() ||
              (mode() === "custom" && !instruction().trim()) ||
              (mode() === "voice" && !current())
            }
            run={send}
          />
        </View>
      ) : null}
    </View>
  );
}
