import {signal} from "nsh";
import {ReferenceReview} from "./ReferenceReview";
import type { ApplicationState } from "../state/application";
import { View, Text } from "nsh";
import { Input } from "nsh/base";
import { Action, dark } from "../ui/Action";
export function Transfers(p: { app: ApplicationState }) {
  const backupPrompt=signal(false);
  const { data, b, previousPath,provenance } = p.app.session;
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
    confirmMerge,confirmRoles,
    cancelMerge,
    pickLibrary,
    cancelZip,
  } = p.app.exchange;
  return (
    <View class="gap-3">
      <Text class="dark:text-[#faf7ef]">
        请选择已关闭且完整的 SQLite 独立副本。原库副本会保留在本机应用目录。
      </Text>
      <Text class="dark:text-[#faf7ef]">
        易作 ZIP ·
        仅本机。原包会保存在应用目录，附件和设置随同批作品导出，可能包含私密密钥。导入不启用配置。时间线连线文字及设定、事件废稿状态由砚舟扩展保存，砚舟可能只保留事件关联并显示废稿。砚舟删除再重建事件会丢失废稿状态和连线文字，旧包的连线文字按原顺序对应，请勿在砚舟更换端点。请保留原 ZIP 和全库 JSON。
      </Text>
      <ReferenceReview app={p.app}/>
      <View class="flex-row gap-2">
        <Action label="选择易作 ZIP" run={stageZip} />
        <Action
          label={confirmRoles()?"确认包含角色扩展导出":b().archive ? "导出同批 ZIP" : "导出本地作品 ZIP"}
          run={saveZip}
        />
      </View>
      {confirmRoles()?<Action label="取消角色扩展导出" run={cancelMerge}/>:null}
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
      <Action label="导入 TXT（UTF-8 单章）" run={pickLibrary} />
      <Action label="选择旧库或 JSON" run={pickLibrary} />
      <View class="flex-row gap-2">
        <Action label="导出易作单书 JSON" run={() => exportBook(false)} />
        <Action label="导出本书 TXT" run={() => exportBook(true)} />
      </View>
      <Text class="dark:text-[#faf7ef]">{message()}</Text>
      <View class="flex-row gap-2">
        <Action
          label={backupPrompt()?"确认展开含待核对资料的本地备份":"导出 JSON"}
          run={() => {
            if(provenance.allPending()&&!backupPrompt()){backupPrompt.set(true);message.set("全库备份含未核对的原始资料，仅供本地恢复，请勿分享。");return}
            backupPrompt.set(false);buffer.set(JSON.stringify(data()));
          }}
        />
        {backupPrompt()?<Action label="取消展开" run={()=>backupPrompt.set(false)}/>:null}
        <Action label="追加导入" run={append} />
      </View>
      <Input
        multiline
        class="dark:text-[#faf7ef] h-32 bg-white dark:bg-[#20393a]"
        testID="transfer"
        placeholder="粘贴 JSON 或复制备份"
        value={buffer()}
        onChange={(e) => buffer.set(e.value)}
      />
    </View>
  );
}
