import { Scroll, Text, View, windowSize } from "nsh";
import { Button } from "nsh/base";
import { homeGroups, type Feature } from "../core/palette";
import type { ApplicationState } from "../state/application";
import { launch } from "../overlays/launch";
import { dark } from "../ui/Action";
import { Glyph, type IconName } from "./Glyph";

export const rail = () => windowSize().width >= 900;
export const railWidth = () =>
  rail() ? (windowSize().width >= 1250 ? 202 : 176) : 0;
const icons: Partial<Record<Feature, IconName>> = {
  首页: "home",
  我的作品: "books",
  "Agent 写作": "agent",
  工作流历史: "clock",
  码字统计: "bars",
  听书: "audio",
  榜单风向: "trend",
  灵感素材: "bulb",
  参考与素材: "layers",
  提示词管理: "prompt",
  模型管理: "model",
  备份与恢复: "save",
  微信机器人: "bot",
  问题反馈: "message",
  检查更新: "sync",
};
export function HomeRail(p: { app: ApplicationState }) {
  const app = p.app;
  const groups = () =>
    homeGroups
      .map((g) => ({ ...g, items: g.items.filter(app.appearance.homeShown) }))
      .filter((g) => g.items.length);
  const selected = (name: string) => (app.palette.detail() || "首页") === name;
  const entry = (name: Feature) => (
    <Button
      class={
        selected(name)
          ? "flex-row gap-3 rounded-lg items-center bg-[#f6e5dc] dark:bg-[#49362e] px-3"
          : "flex-row gap-3 rounded-lg items-center px-3 hover:bg-[#eae8df] dark:hover:bg-[#2d4545] active:opacity-70"
      }
      style={{ height: windowSize().height < 745 ? 33 : 39 }}
      onPress={() => {
        if (!selected(name)) launch(app, name, true);
      }}
    >
      <Glyph
        name={icons[name] ?? "tools"}
        color={selected(name) ? (dark() ? "#ffb39b" : "#a03b29") : undefined}
      />
      <Text
        class={
          selected(name)
            ? "text-sm font-bold text-[#a03b29] dark:text-[#ffb39b]"
            : "text-sm text-[#494639] dark:text-[#e5e5d8]"
        }
      >
        {name}
      </Text>
    </Button>
  );
  return rail() ? (
    <View
      class="border-r border-[#e1ddd3] dark:border-[#355051]"
      style={{
        width: railWidth(),
        backgroundColor: dark() ? "#152928e8" : "#faf9f4cd",
      }}
    >
      <Scroll class="flex-1">
        <View class="px-3 py-4">
          {entry("首页")}
          {groups().map((g) => (
            <View class="mt-2 pt-2 border-t border-[#e6e3da] dark:border-[#344847]">
              {g.items.map(entry)}
            </View>
          ))}
        </View>
      </Scroll>
    </View>
  ) : (
    <View class="gap-3 bg-[#fffefa] dark:bg-[#1b3333] rounded-xl p-3">
      {groups().map((g) => (
        <View class="flex-row items-start gap-2">
          <Text class="text-xs pt-2 text-[#786e60] dark:text-[#bfcfcb]">
            {g.title}
          </Text>
          <View class="flex-1 flex-row flex-wrap">{g.items.map(entry)}</View>
        </View>
      ))}
    </View>
  );
}
