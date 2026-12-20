import { View, Text, Scroll, signal } from "nsh";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";
import { homeItems } from "../core/palette";
import type { ApplicationState } from "../state/application";
import { bookLabel } from "../core/identity";
import { Plans } from "./Plans";
import { PlanHistory } from "./PlanHistory";
import { Transfers } from "./Transfers";
import { Panes } from "./Panes";
import { BackupSettings } from "../settings/BackupSettings";
import { Overview } from "../settings/Overview";
import { Appearance } from "../settings/Appearance";
import { Writing } from "../settings/Writing";
import { Models } from "../settings/Models";
import { Listening } from "../settings/Listening";
import { launch } from "./launch";
import { Cover } from "./Cover";

type Props = { app: ApplicationState };
function Settings(p: Props) {
  const a = p.app.appearance;
  const tab = signal("总览");
  return (
    <View class="gap-4">
      <View class="flex-row flex-wrap gap-3">
        {["总览", "外观", "写作", "菜单管理", "预览与桌宠"].map((t) => (
          <Action
            label={(t === tab() ? "● " : "") + t}
            run={() => tab.set(t)}
          />
        ))}
      </View>
      {tab() === "菜单管理" ? (
        <View class="gap-2">
          <Text class="text-sm dark:text-white">
            隐藏后仍可用 ⌘K 查找功能。设置与搜索始终保留。
          </Text>
          <View class="flex-row flex-wrap gap-3">
            {homeItems.map((name) => (
              <Action
                label={(a.homeShown(name) ? "隐藏" : "显示") + name}
                run={() => a.toggleHome(name)}
              />
            ))}
          </View>
          <Action label="恢复默认菜单" run={a.resetHome} />
        </View>
      ) : tab() === "外观" ? (
        <Appearance app={p.app} />
      ) : tab() === "写作" ? (
        <Writing app={p.app} />
      ) : tab() === "预览与桌宠" ? (
        <Panes app={p.app} />
      ) : (
        <Overview app={p.app} />
      )}
    </View>
  );
}
function Backup(p: Props) {
  const archive = signal(false);
  return (
    <View class="gap-3">
      <View class="flex-row flex-wrap gap-3">
        <Action label="导入与导出" run={() => archive.set(false)} />
        <Action label="自动与增量备份" run={() => archive.set(true)} />
      </View>
      {archive() ? (
        <BackupSettings app={p.app} archiveOnly />
      ) : (
        <Transfers app={p.app} />
      )}
    </View>
  );
}
export function FeaturePage(p: Props) {
  const { app } = p,
    { section, enter } = app.navigation;
  const { data, b, c } = app.session;
  return (
    <View class="flex-1 gap-3">
      <View class="flex-row items-center gap-2">
        <Text class="text-xl flex-1 font-bold text-[#27251f] dark:text-[#faf7ef]">
          {section()}
        </Text>
        <Action label="返回正文" run={enter} />
      </View>
      <Scroll class="flex-1">
        <View class="gap-3 pb-8">
          {section() !== "设置" && section() !== "工作流历史" ? (
            <Text class="text-sm text-[#696356] dark:text-[#d8d6ca]">
              当前作品 · {bookLabel(data(), b())}
              {section() === "听书" ? " / " + c().title : ""}
            </Text>
          ) : null}
          {section() === "设置" ? (
            <Settings app={app} />
          ) : section() === "听书" ? (
            <Listening app={app} />
          ) : section() === "备份与恢复" ? (
            <Backup app={app} />
          ) : section() === "工作流历史" ? (
            <PlanHistory app={app} />
          ) : section() === "工作流建书" ? (
            <View class="gap-2">
              <Action
                label="查看工作流历史"
                run={() => launch(app, "工作流历史", true)}
              />
              <Plans app={app} />
            </View>
          ) : section() === "封面制作" ? (
            <View class="gap-2">
              <Action label="选择封面" run={app.catalog.chooseCover} />
              <Text class="dark:text-white">{app.catalog.message()}</Text>
              <Cover app={app} />
            </View>
          ) : (
            <View class="gap-2">
              <Text class="text-sm dark:text-white">
                本机模型 · Ollama 或兼容接口 · 127.0.0.1:11434
              </Text>
              <Field
                testID="localModel"
                value={app.assistant.model()}
                change={(v) => app.assistant.model.set(v)}
                placeholder="本地模型名"
              />
              <Models app={app} />
            </View>
          )}
        </View>
      </Scroll>
    </View>
  );
}
