import { View, signal } from "nsh";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { Transfers } from "./Transfers";
import { BackupSettings } from "../settings/BackupSettings";
type Props = { app: ApplicationState };
export function Backup(p: Props) {
  const archive = signal(false);
  return (
    <View class="gap-3">
      <View class="flex-row flex-wrap gap-3">
        <Action
          label="导入与导出"
          selected={!archive()}
          run={() => archive.set(false)}
        />
        <Action
          label="自动与增量备份"
          selected={archive()}
          run={() => archive.set(true)}
        />
      </View>
      {archive() ? (
        <BackupSettings app={p.app} archiveOnly />
      ) : (
        <View class="p-4 gap-3 rounded-xl border border-[#998e783b] bg-[#fbfaf6] dark:bg-[#282722]">
          <Transfers app={p.app} />
        </View>
      )}
    </View>
  );
}
