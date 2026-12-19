import type { ApplicationState } from "../state/application";
import { View, Text } from "nsh";
import { Action } from "../ui/Action";
export function Trend(p: { app: ApplicationState }) {
  const { progress, prefs, range } = p.app.backups;
  const portion = (v: number, total: number) =>
    total ? Math.round((v / total) * 100) : 0;
  return (
    <View class="gap-2">
      <Text class="dark:text-[#faf7ef]">
        今日概览 · 共 {progress().today} 字
      </Text>
      <Text class="dark:text-[#faf7ef]">
        其他输入 {progress().today - progress().todayAI} / {prefs().otherDaily}{" "}
        字 · 占比{" "}
        {portion(progress().today - progress().todayAI, progress().today)}%
      </Text>
      <Text class="dark:text-[#faf7ef]">
        模型采纳 {progress().todayAI} / {prefs().modelDaily} 字 · 占比{" "}
        {portion(progress().todayAI, progress().today)}%
      </Text>
      <Text class="dark:text-[#faf7ef]">今日累计输入 {progress().todayGross} 字 · 概览和目标按会话净增入账，删除不抵扣上次记录</Text>
      <Text class="dark:text-[#faf7ef]">今日手写输入 {progress().todayKeys} · 粘贴 {progress().todayPasted} · 来源未明 {progress().todayGross-progress().todayAI-progress().todayKeys-progress().todayPasted}</Text>
      <View class="flex-row gap-3">
        {([7, 15, 30] as const).map((n) => (
          <Action label={n + " 天"} run={() => range.set(n)} />
        ))}
      </View>
      <Text class="dark:text-[#faf7ef]">
        近 {range()} 天 · 其他输入 {progress().other} · 模型采纳 {progress().ai}
      </Text>
      <View class="flex-row items-end gap-1">
        {progress().series.map((row) => (
          <View class="flex-1">
            {range() === 7 ? (
              <Text class="dark:text-[#faf7ef] text-xs">{row.total}</Text>
            ) : null}
            <View
              class="bg-[#bf593e]"
              style={{ height: (64 * row.ai) / progress().max }}
            />
            <View
              class="bg-[#548780]"
              style={{ height: (64 * row.other) / progress().max }}
            />
          </View>
        ))}
      </View>
      <Text class="text-xs dark:text-[#faf7ef]">
        左起至今日 · 青色为其他输入，朱色为模型采纳
      </Text>
    </View>
  );
}
