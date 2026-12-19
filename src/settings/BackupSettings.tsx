import type { ApplicationState } from "../state/application";
import { View, Text } from "nsh";
import { Input } from "nsh/base";
import { Action, dark } from "../ui/Action";
import { stats } from "../core/tools";
export function BackupSettings(p: { app: ApplicationState }) {
  const { data, b, edit } = p.app.session;
  const {
    month,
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
        本月模型采纳 {grid().ai} 字 · 其他输入 {grid().other}
        字（含粘贴和旧记录）
      </Text>
      <View class="flex-row">
        {"一二三四五六日".split("").map((day) => (
          <Text class="flex-1 dark:text-[#faf7ef]">{day}</Text>
        ))}
      </View>
      {grid().weeks.map((week) => (
        <View class="flex-row">
          {week.map((d) => (
            <View class="flex-1">
              <Text class="dark:text-[#faf7ef]">{d ? String(d) : ""}</Text>
              <Text class="text-xs text-[#548780]">
                {d && grid().totals[d - 1] ? "+" + grid().totals[d - 1] : ""}
              </Text>
            </View>
          ))}
        </View>
      ))}
      <Text class="dark:text-[#faf7ef]">
        今日 {progress().today} / {prefs().daily} 字 · 连续 {progress().streak}
        天 · 所选月 {grid().totals.reduce((a, b) => a + b, 0)} /
        {prefs().monthly} 字
      </Text>
      <Text class="dark:text-[#faf7ef]">近七日新增（最右为今日）</Text>
      <View class="flex-row items-end gap-2">
        {progress().week.map((n) => (
          <View class="flex-1">
            <Text class="dark:text-[#faf7ef] text-xs">{n}</Text>
            <View
              class="bg-[#548780]"
              style={{
                height: Math.max(1, (64 * n) / progress().max),
              }}
            />
          </View>
        ))}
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
        <Action label="应用目标和份数" run={configure} />
      </View>
      <Text class="dark:text-[#faf7ef]">{backupStatus()}</Text>
      <Action label="立即备份" run={() => archive(true)} />
      <Input
        value={slotInput()}
        placeholder="备份编号 1–100"
        onChange={(e) => slotInput.set(e.value)}
      />
      <Action label="读取文件备份" run={loadSlot} />
      <Text class="dark:text-[#faf7ef]">{stats(data())}</Text>
    </View>
  );
}
