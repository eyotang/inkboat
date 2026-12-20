import {Folders} from "./Folders";
import { Trend } from "./Trend";
import type { ApplicationState } from "../state/application";
import { View, Text } from "nsh";
import { Input, Button } from "nsh/base";
import { Action, dark } from "../ui/Action";
import { stats } from "../core/tools";
export function BackupSettings(p: { app: ApplicationState; archiveOnly?: boolean }) {
  const { data, b, edit } = p.app.session;
  const {
    month,
    selected,
    chooseDay,
    aiInput,
    otherInput,
    currentOnly,
    grid,
    shift,
    backupStatus,
    prefs,
    progress,
    copiesInput,
    dailyInput,
    monthlyInput,
    configure,
    archive,
    slotInput,
    loadSlot,
  } = p.app.backups;
  return (
    <View class="gap-3">
      {!p.archiveOnly?<View class="gap-3">
      <Trend app={p.app} />

      <Text class="dark:text-[#faf7ef]">写作日历 · 每日新增</Text>
      <View class="flex-row gap-3">
        <Action label="上月" run={() => shift(-1)} />
        <Action label="本月" run={() => month.set(new Date())} />
        <Action label="下月" run={() => shift(1)} />
        <Action
          label={currentOnly() ? "范围 · 本书" : "范围 · 全部"}
          run={() => currentOnly.set(!currentOnly())}
        />
      </View>
      <Text class="dark:text-[#faf7ef]">{grid().title}</Text>
      <Text class="dark:text-[#faf7ef]">
        {p.app.backups.monthLabel()}累计输入 {grid().gross} 字 · {p.app.backups.monthLabel()}模型采纳 {grid().ai} 字 · 其他输入 {grid().other}
        字（含粘贴和旧记录）
      </Text>
      <Text class="dark:text-[#faf7ef]">
        {p.app.backups.monthLabel()}手写输入 {grid().keys} · 粘贴 {grid().pasted} · 来源未明 {grid().gross-grid().ai-grid().keys-grid().pasted}
      </Text>
      <Text class="dark:text-[#faf7ef]">
        按非空白新增字数统计。手写仅计普通编辑器的按键与输入法提交，未标记的编辑及旧记录归入来源未明。
      </Text>
      <View class="flex-row">
        {"一二三四五六日".split("").map((day) => (
          <Text class="flex-1 dark:text-[#faf7ef]">{day}</Text>
        ))}
      </View>
      {grid().weeks.map((week) => (
        <View class="flex-row">
          {week.map((d) => (
            <Button
              class="flex-1"
              testID={"calendar-" + d}
              onPress={() => {
                if (d) chooseDay(d);
              }}
            >
              <Text class="dark:text-[#faf7ef]">{d ? String(d) : ""}</Text>
              <Text class="text-xs text-[#548780]">
                {d && grid().totals[d - 1] ? "+" + grid().totals[d - 1] : ""}
              </Text>
            </Button>
          ))}
        </View>
      ))}
      <Text class="dark:text-[#faf7ef]">
        今日 {progress().today} / {prefs().daily} 字 · 连续 {progress().streak}
        天 · 所选月 {grid().totals.reduce((a, b) => a + b, 0)} /
        {prefs().monthly} 字
      </Text>
      <Text class="dark:text-[#faf7ef]">{selected()}</Text>
      <Text class="dark:text-[#faf7ef]">
        所选月 · 其他输入 {grid().other} /{" "}
        {grid().totals.length * prefs().otherDaily} · 模型采纳 {grid().ai} /{" "}
        {grid().totals.length * prefs().modelDaily}
      </Text>
      <View class="flex-row gap-2">
        <Input
          class="flex-1 h-9"
          testID="otherDaily"
          placeholder="其他输入日目标"
          value={otherInput()}
          onChange={(e) => otherInput.set(e.value)}
        />
        <Input
          class="flex-1 h-9"
          testID="aiDaily"
          placeholder="模型采纳日目标"
          value={aiInput()}
          onChange={(e) => aiInput.set(e.value)}
        />
      </View>
      <View class="flex-row gap-2">
        <Input
          class="flex-1 h-9 dark:text-[#faf7ef]"
          value={dailyInput()}
          placeholder="日目标"
          onChange={(e) => dailyInput.set(e.value)}
        />
        <Input
          class="flex-1 h-9 dark:text-[#faf7ef]"
          value={monthlyInput()}
          placeholder="月目标"
          onChange={(e) => monthlyInput.set(e.value)}
        />
      </View>
      </View>:null}
      <Text class="dark:text-[#faf7ef]">
        每 {prefs().minutes} 分钟备份变更 · 轮换 {prefs().copies} 份
      </Text>
      <View class="flex-row gap-2">
        {[10, 20, 30].map((m) => (
          <Action
            label={m + " 分钟"}
            run={() =>
              edit(() => {
                prefs().minutes = m;
              })
            }
          />
        ))}
      </View>
      <View class="flex-row gap-2">
        <Input
          class="flex-1 h-9 dark:text-[#faf7ef]"
          value={copiesInput()}
          placeholder="备份份数 1–100"
          onChange={(e) => copiesInput.set(e.value)}
        />
        <Action label={p.archiveOnly?"应用备份份数":"应用目标和份数"} run={()=>configure(p.archiveOnly)} />
      </View>
      <Text class="dark:text-[#faf7ef]">{backupStatus()}</Text>
      <Folders app={p.app}/>
      <Action label="立即备份" run={() => archive(true)} />
      <Input
        value={slotInput()}
        placeholder="备份编号 1–100"
        onChange={(e) => slotInput.set(e.value)}
      />
      <Action label="读取文件备份" run={loadSlot} />
      <Text class="dark:text-[#faf7ef]">
        {stats(currentOnly() ? { ...data(), books: [b()] } : data())}
      </Text>
    </View>
  );
}
