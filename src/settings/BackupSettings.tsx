import { Folders } from "./Folders";
import { Statistics } from "./Statistics";
import type { ApplicationState } from "../state/application";
import { View, Text } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import { stats } from "../core/tools";
export function BackupSettings(p: {
  app: ApplicationState;
  archiveOnly?: boolean;
  statisticsOnly?: boolean;
}) {
  if (p.statisticsOnly) return <Statistics app={p.app} quick />;
  const { edit } = p.app.session;
  const {
    aiInput,
    otherInput,
    backupStatus,
    prefs,
    copiesInput,
    dailyInput,
    monthlyInput,
    configure,
    archive,
    slotInput,
    loadSlot,
    scope,
  } = p.app.backups;
  return (
    <View class="gap-3">
      {!p.archiveOnly ? (
        <View class="gap-3">
          <Statistics app={p.app} />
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
        </View>
      ) : null}
      <Text class="dark:text-[#faf7ef]">
        {prefs().autoBackup ? "每 " + prefs().minutes + " 分钟备份变更" : "自动备份已关闭"} · 轮换 {prefs().copies} 份
      </Text>
      <View class="flex-row gap-2">
        {[10, 20, 30].map((m) => (
          <Action
            selected={prefs().minutes === m}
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
        <Action
          label={p.archiveOnly ? "应用备份份数" : "应用目标和份数"}
          run={() => configure(p.archiveOnly)}
        />
      </View>
      <Text class="dark:text-[#faf7ef]">{backupStatus()}</Text>
      <Folders app={p.app} />
      <Action label="立即备份" run={() => archive(true)} />
      <Input
        value={slotInput()}
        placeholder="备份编号 1–100"
        onChange={(e) => slotInput.set(e.value)}
      />
      <Action label="读取文件备份" run={loadSlot} />
      <Text class="dark:text-[#faf7ef]">{stats(scope())}</Text>
    </View>
  );
}
