import type { ApplicationState } from "../state/application";
import { Text, View, signal } from "nsh";
import { Action } from "../ui/Action";
export function Models(p: { app: ApplicationState }) {
  const m = p.app.models,
    expanded = signal(false);
  const options = [
    ["写作对话", m.scenes.chat],
    ["拆书", m.scenes.analysis],
    ["新建工作流", m.scenes.plan],
  ] as const;
  return (
    <View class="gap-1">
      <View class="flex-row flex-wrap gap-2">
        <Action label="读取本机模型" run={() => m.refresh()} />
        <Action label="读取本机兼容模型" run={() => m.refresh(true)} />
        <Action label="记住此模型" run={() => m.remember(false)} />
        <Action label="清除默认模型" run={() => m.remember(true)} />
      </View>
      <Text class="dark:text-white">{m.message()}</Text>
      <Action
        label={expanded() ? "收起场景模型" : "场景模型"}
        run={() => expanded.set(!expanded())}
      />
      {expanded() ? (
        <View class="gap-2">
          <Text class="dark:text-white">
            仅在本机记住。已暂存的工作流沿用草稿内模型。
          </Text>
          {options.map(([name, row]) => (
            <View class="gap-1">
              <Text class="dark:text-white">
                {name} · {row.saved() || "跟随当前模型"} {row.message()}
              </Text>
              <View class="flex-row flex-wrap gap-2">
                <Action
                  label={"为" + name + "记住当前模型"}
                  run={() => row.save(false)}
                />
                <Action
                  label={"清除" + name + "模型"}
                  run={() => row.save(true)}
                />
              </View>
            </View>
          ))}
        </View>
      ) : null}
      <View class="flex-row flex-wrap gap-2">
        {m.rows().map((name) => (
          <Action label={name} run={() => p.app.assistant.model.set(name)} />
        ))}
      </View>
    </View>
  );
}
