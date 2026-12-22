import { signal } from "nsh";
import { ReferenceReview } from "./ReferenceReview";
import type { ApplicationState } from "../state/application";
import { View, Text } from "nsh";
import { Input } from "nsh/base";
import { Action, dark } from "../ui/Action";
export function Transfers(p: { app: ApplicationState }) {
  const backupPrompt = signal(false);
  const { data, b, previousPath, provenance, untouched } = p.app.session;
  const { buffer, message } = p.app.navigation;
  const {
    append,
    exportBook,
    staged,
    confirmReplace,
    zipMessage,
    stageZip,
    stagePrevious,
    restoreZip,
    saveZip,
    batches,
    confirmMerge,
    confirmRoles,
    confirmDatabase,
    cancelMerge,
    pickLibrary,
    cancelZip,
  } = p.app.exchange;
  return (
    <View class="gap-3">
      <Text class="text-base font-bold text-[#322920] dark:text-[#efe8db]">
        砚舟 ZIP 备份与数据库
      </Text>
      <Text class="text-sm text-[#6a5241] dark:text-[#e1c7b9]">
        原包留在本机，同批导出会包含附件与设置，可能含私密密钥。导入不会启用外部配置，请保留原
        ZIP 和全库 JSON。
      </Text>
      {data().inspirations.length?<Text class="text-sm text-[#6a5241] dark:text-[#e1c7b9]">
        同批副本仅写回该批次的灵感。本机新便签随本地作品或合并 ZIP 导出。废稿只保存在砚舟书库。
      </Text>:null}
      <ReferenceReview app={p.app} />
      {untouched() ? (
        <Text class="text-sm text-[#7a3028] dark:text-[#ffb39b]">
          书架为空。请先创建或恢复作品再导出。全库 JSON 仍可保存回收站记录。
        </Text>
      ) : null}
      <Text class="text-sm text-[#6a5241] dark:text-[#e1c7b9]">
        请在源应用关闭后复制数据库文件
        ew-writing.db。有附件时，请选择同时包含数据库和 assets
        的副本文件夹，最多 100
        个文件。导出只新建当前批次的副本，范围与砚舟备份一致。
      </Text>
      <View class="flex-row flex-wrap gap-2">
        <Action label="选择砚舟数据库" run={() => stageZip("database")} />
        <Action label="选择含附件的副本文件夹" run={() => stageZip("folder")} />
        <Action
          label={
            confirmDatabase() ? "确认导出 SQLite 副本" : "导出 SQLite 副本"
          }
          disabled={untouched()}
          run={() => saveZip(false, true)}
        />
        {confirmDatabase() ? (
          <Action label="取消导出副本" run={cancelMerge} />
        ) : null}
      </View>
      <View class="flex-row flex-wrap gap-2">
        <Action label="选择砚舟 ZIP" run={() => stageZip()} />
        <Action
          label={
            confirmRoles()
              ? "确认包含角色扩展导出"
              : b().archive
                ? "导出同批 ZIP"
                : "导出本地作品 ZIP"
          }
          disabled={untouched()}
          run={() => saveZip()}
        />
      </View>
      {confirmRoles() ? (
        <Action label="取消角色扩展导出" run={cancelMerge} />
      ) : null}
      {batches().length > 1 ? (
        <View class="flex-row flex-wrap gap-3">
          <Action
            label={confirmMerge() ? "确认跨批导出" : "合并导出全部批次 ZIP"}
            run={() => saveZip(true)}
          />
          {confirmMerge() ? (
            <Action label="取消合并" run={cancelMerge} />
          ) : null}
        </View>
      ) : null}
      <Text class="dark:text-[#faf7ef]">{zipMessage()}</Text>
      {previousPath() ? (
        <Action label="读取覆盖前快照" run={stagePrevious} />
      ) : null}
      {staged() ? (
        <View class="gap-1">
          <Action label="追加包内作品" run={() => restoreZip(false)} />
          <Action
            label={
              confirmReplace() ? "确认覆盖全部作品并留存原库" : "覆盖恢复作品"
            }
            run={() => restoreZip(true)}
          />
          <Action label="取消恢复" run={cancelZip} />
        </View>
      ) : null}
      <Text class="text-xs text-[#746859] dark:text-[#ccc0af]">
        砚舟会保留时间线连线文字和设定、事件的废稿状态。旧版客户端可能会显示废稿或丢失连线文字，重建事件、修改连线端点会影响往返。
      </Text>
      <Text class="text-base font-bold text-[#322920] dark:text-[#efe8db]">
        作品导入与导出
      </Text>
      <Text class="text-sm text-[#6a5241] dark:text-[#e1c7b9]">
        迁移 SQLite
        时请选择已关闭且完整的独立副本。原库副本会保留在本机应用目录。
      </Text>
      <View class="flex-row flex-wrap gap-2">
        <Action label="导入 TXT（UTF-8 单章）" run={pickLibrary} />
        <Action label="选择旧库或 JSON" run={pickLibrary} />
        <View class="flex-row flex-wrap gap-2">
          <Action
            disabled={untouched()}
            label="导出砚舟单书 JSON"
            run={() => exportBook(false)}
          />
          <Action
            disabled={untouched()}
            label="导出本书 TXT"
            run={() => exportBook(true)}
          />
        </View>
      </View>
      <Text class="dark:text-[#faf7ef]">{message()}</Text>
      <Text class="text-base font-bold text-[#322920] dark:text-[#efe8db]">
        砚舟全库 JSON
      </Text>
      <View class="flex-row flex-wrap gap-2">
        <Action
          label={
            backupPrompt() ? "确认展开含待核对资料的本地备份" : "导出 JSON"
          }
          run={() => {
            if (provenance.allPending() && !backupPrompt()) {
              backupPrompt.set(true);
              message.set(
                "全库备份含未核对的原始资料，仅供本地恢复，请勿分享。",
              );
              return;
            }
            backupPrompt.set(false);
            buffer.set(JSON.stringify(data()));
          }}
        />
        {backupPrompt() ? (
          <Action label="取消展开" run={() => backupPrompt.set(false)} />
        ) : null}
        <Action label="追加导入" run={append} />
      </View>
      <Input
        multiline
        class="dark:text-[#faf7ef] h-32 p-3 rounded-lg border border-[#95867560] bg-[#fffdf8] dark:bg-[#312e28]"
        testID="transfer"
        placeholder="粘贴 JSON 或复制备份"
        value={buffer()}
        onChange={(e) => buffer.set(e.value)}
      />
    </View>
  );
}
