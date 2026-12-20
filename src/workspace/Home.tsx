import { View, Text, windowSize, computed } from "nsh";
import { Button } from "nsh/base";
import { Action } from "../ui/Action";
import { launch } from "../overlays/launch";
import { HomeNote } from "../overlays/HomeNote";
import { homeGroups, shortcuts } from "../core/palette";
import type { ApplicationState } from "../state/application";

type Props = { app: ApplicationState };
export function QuickTools(p: Props) {
  const visible = () => shortcuts.filter(p.app.appearance.homeShown);
  const descriptions = {
    工作流建书: "大纲与设定",
    竞品拆书: "章节与节奏",
    封面制作: "本机绘图",
    灵感速记: "记录新想法",
  };
  return (
    <View class="flex-row flex-wrap gap-2">
      {visible().map((label) => (
        <Button
          class="flex-1 bg-[#e8efea] dark:bg-[#24403d] rounded-lg px-2 py-3 items-center gap-1"
          onPress={() => launch(p.app, label, true)}
        >
          <Text class="text-sm font-bold text-[#19453f] dark:text-[#e5f4ed]">
            {label}
          </Text>
          {windowSize().width >= 650 ? (
            <Text class="text-xs text-[#53675f] dark:text-[#c5d8d1]">
              {descriptions[label]}
            </Text>
          ) : null}
        </Button>
      ))}
    </View>
  );
}
export function HomeMenu(p: Props) {
  const groups = () =>
    homeGroups
      .map((g) => ({ ...g, items: g.items.filter(p.app.appearance.homeShown) }))
      .filter((g) => g.items.length);
  return (
    <View class="gap-1">
      {groups().map((g) => (
        <View class="flex-row items-start gap-3">
          <Text class="text-xs pt-3 text-[#7d7467] dark:text-[#bfcfcb]">
            {g.title}
          </Text>
          <View class="flex-1 flex-row flex-wrap gap-x-3">
            {g.items.map((name) => (
              <Action label={name} run={() => launch(p.app, name, true)} />
            ))}
          </View>
        </View>
      ))}
    </View>
  );
}
function Goal(p: { name: string; value: number; goal: number; ai?: boolean }) {
  const percent = () =>
    Math.min(100, Math.max(0, Math.round((100 * p.value) / p.goal)));
  return (
    <View class="gap-2">
      <View class="flex-row gap-2 items-center">
        <Text class="text-sm text-[#454137] dark:text-[#d8d6ca]">{p.name}</Text>
        <Text class="flex-1 text-sm text-[#302d26] dark:text-white">
          {p.value} / {p.goal} 字
        </Text>
        <Text class="text-xs text-[#655e52] dark:text-[#c8d6d3]">
          {percent()}%
        </Text>
      </View>
      <View class="h-1.5 rounded bg-[#e5e2d9] dark:bg-[#38504f]">
        <View
          class={
            p.ai
              ? "h-1.5 rounded bg-[#b65437] dark:bg-[#fea889]"
              : "h-1.5 rounded bg-[#35665b] dark:bg-[#90cbbd]"
          }
          style={{ width: (percent() + "%") as `${number}%` }}
        />
      </View>
    </View>
  );
}
export function HomePanel(p: Props) {
  const summary = computed(p.app.backups.overview),
    prefs = p.app.desk.prefs;
  const share = () =>
    summary().today
      ? Math.round((summary().todayAI * 100) / summary().today)
      : 0;
  const unknown = () =>
    summary().todayGross -
    summary().todayAI -
    summary().todayKeys -
    summary().todayPasted;
  const showNote = computed<boolean>(
    () => p.app.appearance.homeShown("灵感速记") && !p.app.palette.visible(),
  );
  return (
    <View class="gap-5">
      <View class="gap-4 p-4 bg-[#f4f2eb] dark:bg-[#1b3333] rounded-lg">
        <View class="flex-row items-center gap-2">
          <Text class="text-base font-bold flex-1 text-[#25221c] dark:text-[#faf7ef]">
            今日净增 {summary().today} 字
          </Text>
          <Text class="text-xs text-[#6b6257] dark:text-[#c8d6d3]">
            全部作品 · 连续 {summary().streak} 天
          </Text>
        </View>
        <Goal
          name="其他输入"
          value={summary().today - summary().todayAI}
          goal={prefs().otherDaily}
        />
        <Goal
          name="模型采纳"
          value={summary().todayAI}
          goal={prefs().modelDaily}
          ai
        />
        <Text class="text-xs text-[#696356] dark:text-[#c8d6d3]">
          今日累计输入 {summary().todayGross} 字 · 手写 {summary().todayKeys} ·
          粘贴 {summary().todayPasted}
        </Text>
        <Text class="text-xs text-[#696356] dark:text-[#c8d6d3]">
          来源未明 {unknown()} 字 · 模型采纳占净增 {share()}%
        </Text>
      </View>
      {showNote() ? (
        <View class="p-4 bg-[#f4f2eb] dark:bg-[#1b3333] rounded-lg">
          <HomeNote app={p.app} inline />
        </View>
      ) : null}
    </View>
  );
}
