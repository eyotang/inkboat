import { View, Text } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
export function Writing(p: { app: ApplicationState }) {
  const { b } = p.app.session;
  const position = p.app.paper.position;
  const { concentrate, prefs, change, jot, terms, check, report } = p.app.desk;
  return (
    <View class="gap-3">
      <Button
        class="flex-row items-center gap-3 py-2 hover:bg-[#9585710e] rounded"
        testID="restoreWritingPosition"
        selected={position.enabled()}
        disabled={!position.ready()}
        accessibilityLabel="回到上次编辑位置"
        onPress={position.toggle}
      >
        <View class="flex-1 gap-1">
          <Text class="font-bold text-sm text-[#302a24] dark:text-[#eee9df]">回到上次编辑位置</Text>
          <Text class="text-xs text-[#766b61] dark:text-[#c7bdb1]">进入作品时自动打开上次编辑的章节，并恢复光标与滚动位置</Text>
        </View>
        <View class={"rounded-full p-0.5 h-5 w-9 " + (position.enabled() ? "items-end bg-[#7a3028]" : "items-start bg-[#aaa59d]")}>
          <View class="w-4 h-4 rounded-full bg-white shadow-sm" />
        </View>
      </Button>
      {position.warning() ? <Text class="text-sm text-[#a44c3a]">{position.warning()}</Text> : null}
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
      <Action label={p.app.cards.synced()?"停止同步并保留灵感卡":"同步速记到灵感卡"} run={p.app.cards.sync}/>
      <Text class="dark:text-[#faf7ef]">{prefs().quotedTerms ? "自定义敏感词库 · 用英文双引号保留短语" : "自定义敏感词库 · 以空格或逗号分隔"}</Text>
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
