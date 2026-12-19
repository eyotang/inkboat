import { View, Text } from "nsh";
import type { ApplicationState } from "../state/application";
import { fields } from "../state/context";
import { Field } from "../ui/Field";
import { Action } from "../ui/Action";
export function Context(p: { app: ApplicationState }) {
  const m = p.app.studio.context;
  return (
    <View class="gap-1">
      <Action
        label={m.open() ? "收起本轮参考" : "记忆、故事状态与写作资源"}
        run={() => m.open.set(!m.open())}
      />
      {m.open() ? (
        <View class="gap-2">
          <Text class="dark:text-white">
            内容保存在本书。只带入本轮选中的非空内容，生成后清除选择。
          </Text>
          {fields.map((key, i) => (
            <View class="gap-1">
              <Field
                testID={"context" + i}
                placeholder={key}
                value={m.value(key)}
                change={(v) => m.update(key, v)}
              />
              <Action
                label={(m.selected().includes(key) ? "移除" : "带入") + key}
                run={() => m.toggle(key)}
              />
            </View>
          ))}
          {m.cards().map((c) => (
            <Action
              label={
                (m.resources().includes(c) ? "移除资源 · " : "带入资源 · ") +
                (c.title || c.content.slice(0, 24))
              }
              run={() => m.choose(c)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
