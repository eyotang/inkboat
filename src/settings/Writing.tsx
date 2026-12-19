import { View, Text } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
export function Writing(p: { app: ApplicationState }) {
  const { b } = p.app.session;
  const { concentrate, prefs, change, jot, terms, check, report } = p.app.desk;
  return (
    <View class="gap-3">
      <Action label="专注写作" run={concentrate} />
      <Text class="dark:text-[#faf7ef]">
        正文字号 {prefs().fontSize} · 行高 {prefs().lineHeight}
      </Text>
      <View class="flex-row gap-2">
        <Action label="字号减小" run={() => change("fontSize", -1)} />
        <Action label="字号增大" run={() => change("fontSize", 1)} />
      </View>
      <View class="flex-row gap-2">
        <Action label="行高减小" run={() => change("lineHeight", -2)} />
        <Action label="行高增大" run={() => change("lineHeight", 2)} />
      </View>
      <Text class="dark:text-[#faf7ef]">本书灵感速记</Text>
      <Input
        multiline
        class="h-24"
        testID="jot"
        value={b().jot}
        onChange={(e) => jot(e.value)}
      />
      <Text class="dark:text-[#faf7ef]">自定义敏感词库 · 以空格或逗号分隔</Text>
      <Input
        testID="terms"
        value={prefs().terms}
        onChange={(e) => terms(e.value)}
      />
      <Action label="检测本章" run={check} />
      <Text class="dark:text-[#faf7ef]">{report()}</Text>
    </View>
  );
}
