import { codeOnly } from "../core/modelProfiles";
import { Text, View, windowSize } from "nsh";
import { Button } from "nsh/base";
import {
  CenterCard,
  CenterTheme,
  CenterSwitch,
  centerSerif,
  type CenterProps,
} from "./CenterParts";
import { Glyph, type IconName } from "../ui/Glyph";
import { dark, feedback } from "../ui/Action";
import { themes } from "../core/skin";
const shortcuts = [
  ["writing", "penToSquare", "写作体验", "配置打字反馈、自爆挑战与写作辅助"],
  ["appearance", "palette", "外观主题", "切换主题风格、字体与排版效果"],
  ["record", "clipboard", "AI 调用记录", "查看模型调用、工作流生成与会话记录"],
  ["weixin", "weixin", "微信助手", "绑定微信 ClawBot，在微信里查榜单与灵感"],
  ["cache", "database", "存储空间", "查看本地缓存占用并清理临时数据"],
] as const;
export function CenterOverview(
  p: CenterProps & {
    go: (id: (typeof shortcuts)[number][0] | "sync") => void;
    models: () => void;
  },
) {
  const { app, draft, width } = p,
    c = CenterTheme(),
    value = draft.value;
  const cols = () => (windowSize().width > 1180 ? 4 : width() >= 490 ? 2 : 1);
  const statusWidth = () => (cols() === 4 ? (width() - 32) / 3 : width());
  const status = (
    label: string,
    icon: IconName,
    detail: () => string,
    sub: () => string,
    action: string,
    run: () => void,
    color: () => string,
  ) => (
    <View
      class="flex-row gap-5 px-[22px] py-5 rounded-lg border"
      style={{
        width: statusWidth(),
        minHeight: 162,
        borderColor: c().border,
        backgroundColor: c().surface + "e6",
        boxShadow: "0px 8px 24px #3329190f",
      }}
    >
      <View
        class="w-[62px] h-[62px] rounded-full mt-1 items-center justify-center"
        style={{
          backgroundColor: icon === "wand" ? c().subtle : c().accent + "18",
        }}
      >
        <Glyph name={icon} color={color()} size={22} />
      </View>
      <View class="flex-1 items-start">
        <Text
          class="text-[13px] leading-[18px]"
          style={{ ...centerSerif, color: c().muted }}
        >
          {label}
        </Text>
        <Text
          class="mt-1.5 text-lg leading-6 font-bold"
          style={{ ...centerSerif, color: c().ink }}
        >
          {detail()}
        </Text>
        <Text
          class="mt-1 text-xs leading-5"
          style={{ ...centerSerif, color: c().muted }}
        >
          {sub()}
        </Text>
        <Button
          class={
            "rounded-lg border mt-3.5 h-9 w-[120px] items-center justify-center hover:opacity-80" +
            feedback
          }
          accessibilityLabel={action}
          style={{ borderColor: c().edge, backgroundColor: c().control }}
          onPress={run}
        >
          <Text
            class="text-[13px] font-bold"
            style={{ ...centerSerif, color: c().accent }}
          >
            {action}
          </Text>
        </Button>
      </View>
    </View>
  );
  const textName = (code: string) =>
    codeOnly(code) || "未设置";
  const model = () =>
    codeOnly(app.imageModels.resolve()) || "未设置";
  return (
    <View>
      <View class="flex-row flex-wrap gap-4">
        {status(
          "当前主题",
          "drop",
          () => themes[dark() ? "dark" : app.desk.prefs().paperTone].name,
          () => app.desk.prefs().skin,
          "更换主题",
          () => p.go("appearance"),
          () => c().muted,
        )}
        {status(
          "保存状态",
          "cloudArrowUp",
          () => "本地自动保存",
          () => "上次备份：" + app.backups.lastBackupLabel(),
          "管理保存",
          () => p.go("sync"),
          () => (dark() ? "#a6ceaa" : "#526b56"),
        )}
        {status(
          "默认模型",
          "wand",
          () =>
            "写作 · " +
            textName(
              app.models.slots.resolve("text_assist") || app.assistant.model(),
            ),
          () =>
            "建书 " +
            textName(app.models.slots.resolve("workflow_book")) +
            " · 生图 " +
            model(),
          "更换模型",
          p.models,
          () => c().muted,
        )}
      </View>
      <View class="mt-4 flex-row flex-wrap gap-3.5 mb-6">
        {shortcuts.map(([id, icon, label, sub]) => (
          <Button
            class={
              "border rounded-lg px-[18px] py-5 gap-2.5 hover:opacity-80" +
              feedback
            }
            testID={"settings-shortcut-" + id}
            accessibilityLabel={"前往" + label}
            style={{
              width: (width() - 14 * (cols() - 1)) / cols(),
              minHeight: 132,
              borderColor: c().border,
              backgroundColor: c().surface + "e6",
              boxShadow: "0px 8px 24px #3329190f",
            }}
            onPress={() => p.go(id)}
          >
            <View class="flex-row items-center gap-3.5">
              <View
                class="w-11 h-11 rounded-xl items-center justify-center"
                style={{ backgroundColor: c().accent + "16" }}
              >
                <Glyph name={icon} color={c().accent} size={22} />
              </View>
              <Text
                class="font-bold text-base"
                style={{ ...centerSerif, color: c().ink }}
              >
                {label}
              </Text>
            </View>
            <Text
              class="text-[13px] leading-[22px]"
              style={{ color: c().muted }}
            >
              {sub}
            </Text>
          </Button>
        ))}
      </View>
      <CenterCard title="推荐调整" icon="sliders">
        <View
          class="mt-3 rounded-lg border"
          style={{ borderColor: c().border }}
        >
          <CenterSwitch
            roomy
            label="打字音效"
            testID="settings-sound"
            icon="keyboard"
            on={!!value().tone}
            run={() => draft.change({ tone: value().tone ? 0 : 1 })}
          />
          <CenterSwitch
            roomy
            line
            label="自动备份"
            testID="settings-autobackup"
            icon="cloudArrowUp"
            on={value().autoBackup}
            run={() => draft.change({ autoBackup: !value().autoBackup })}
          />
        </View>
      </CenterCard>
    </View>
  );
}
