import { View, Text } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
export function Folders(p: { app: ApplicationState }) {
  const inc = p.app.incremental;
  const { folders: f, slotInput, loadSlot, prefs } = p.app.backups;
  return (
    <View class="gap-2">
      <Text class="dark:text-white">
        当前备份目录 ·{" "}
        {f.external(prefs().archiveDir)
          ? f.location(prefs().archiveDir)
          : prefs().archiveDir || "默认目录"}{" "}
        · 各目录独立轮换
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
            (item.incremental ? "读取增量 " : "读取 ") +
            item.slot +
            " · " +
            new Date(item.time).toLocaleString() +
            " · " +
            item.size +
            " 字节"
          }
          run={() => {
            if (item.incremental) {
              inc.number.set(String(item.slot));
              void inc.read();
              return;
            }
            slotInput.set(String(item.slot));
            loadSlot();
          }}
        />
      ))}
      <Text class="dark:text-white">
        增量清单独立轮换。共享章节块需随整个目录保留，旧块不会自动清除。
      </Text>
      <Action label="立即增量备份" run={inc.save} />
      <Input
        placeholder="增量编号 1–100"
        value={inc.number()}
        onChange={(e) => inc.number.set(e.value)}
      />
      <Action label="读取增量备份" run={inc.read} />
      <Text class="dark:text-white">{inc.message()}</Text>
    </View>
  );
}
