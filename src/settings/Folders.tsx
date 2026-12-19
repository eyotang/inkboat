import { View, Text } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
export function Folders(p: { app: ApplicationState }) {
  const { folders: f, slotInput, loadSlot, prefs } = p.app.backups;
  return (
    <View class="gap-2">
      <Text class="dark:text-white">
        应用内备份目录 · {prefs().archiveDir || "默认目录"} · 各目录独立轮换
      </Text>
      <Input
        testID="archiveFolder"
        placeholder="输入新目录名或已有名称"
        value={f.name()}
        onChange={(e) => f.name.set(e.value)}
      />
      <View class="flex-row flex-wrap gap-2">
        <Action
          label="创建或切换目录"
          run={() => {
            if (f.name().trim()) f.select(f.name());
          }}
        />
        <Action label="切回默认目录" run={() => f.select("")} />
        <Action label="定位目录" run={f.reveal} />
        <Action label="查看历史文件" run={f.list} />
      </View>
      <Text class="dark:text-white">{f.status()}</Text>
      {f.rows().map((item) => (
        <Action
          label={
            "读取 " +
            item.slot +
            " · " +
            new Date(item.time).toLocaleString() +
            " · " +
            item.size +
            " 字节"
          }
          run={() => {
            slotInput.set(String(item.slot));
            loadSlot();
          }}
        />
      ))}
    </View>
  );
}
