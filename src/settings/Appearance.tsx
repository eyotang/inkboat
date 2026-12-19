import type { ApplicationState } from "../state/application";
import { Text, View } from "nsh";
import { Action } from "../ui/Action";
export function Appearance(p: { app: ApplicationState }) {
  const a = p.app.appearance;
  const prefs = p.app.desk.prefs;
  const themes = { system: "跟随系统", dark: "深色", light: "浅色" };
  const tones = ["关闭", "轻敲", "木键", "清脆"];
  return (
    <View class="gap-2">
      <Text class="dark:text-[#faf7ef]">外观 · {themes[prefs().theme]}</Text>
      <View class="flex-row flex-wrap gap-3">
        <Action label="跟随系统" run={() => a.theme("system")} />
        <Action label="深色" run={() => a.theme("dark")} />
        <Action label="浅色" run={() => a.theme("light")} />
      </View>
      <Text class="dark:text-[#faf7ef]">打字音 · {tones[prefs().tone]}</Text>
      <View class="flex-row flex-wrap gap-3">
        {tones.map((tone, i) => (
          <Action label={tone} run={() => a.selectTone(i)} />
        ))}
      </View>
      <Text class="dark:text-[#faf7ef]">{a.message()}</Text>
      <Action
        label={prefs().spaces ? "编辑字数 · 包含空白" : "编辑字数 · 忽略空白"}
        run={a.countSpaces}
      />
      <Action
        label="全屏专注"
        run={() => {
          a.full();
          p.app.desk.concentrate();
        }}
      />
    </View>
  );
}
