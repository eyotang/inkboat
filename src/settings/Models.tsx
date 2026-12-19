import type { ApplicationState } from "../state/application";
import { Text, View } from "nsh";
import { Action } from "../ui/Action";
export function Models(p: { app: ApplicationState }) {
  const m = p.app.models;
  return (
    <View class="gap-1">
      <View class="flex-row flex-wrap gap-2">
        <Action label="读取本机模型" run={()=>m.refresh()} />
        <Action label="读取本机兼容模型" run={()=>m.refresh(true)}/>
        <Action label="记住此模型" run={() => m.remember(false)} />
        <Action label="清除默认模型" run={() => m.remember(true)} />
      </View>
      <Text class="dark:text-white">{m.message()}</Text>
      <View class="flex-row flex-wrap gap-2">
        {m.rows().map((name) => (
          <Action label={name} run={() => p.app.assistant.model.set(name)} />
        ))}
      </View>
    </View>
  );
}
