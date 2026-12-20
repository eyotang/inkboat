import { View, Text, windowSize, computed } from "nsh";
import { Button } from "nsh/base";
import { Glyph } from "./Glyph";
import { launch } from "../overlays/launch";
import { HomeNote } from "../overlays/HomeNote";
import { shortcuts } from "../core/palette";
import type { ApplicationState } from "../state/application";

type Props = { app: ApplicationState };
export function QuickTools(p: Props) {
  const visible = () => shortcuts.filter(p.app.appearance.homeShown);
  const tiles = {
    工作流建书: ["write", "大纲与设定", "#f6e9df", "#ab4b31"],
    竞品拆书: ["study", "章节与节奏", "#e2eee9", "#2a675e"],
    封面制作: ["image", "设计作品封面", "#e5ebf3", "#405e87"],
    灵感速记: ["note", "随手记灵感", "#f6efd9", "#896317"],
  } as const;
  const short = () => windowSize().height < 570;
  return visible().length ? (
    <View
      class="rounded-xl bg-[#fffefa] dark:bg-[#1b3333] border border-[#e7e3d9] dark:border-[#355051] gap-3"
      style={{ padding: short() ? 12 : 18 }}
    >
      <View class="flex-row gap-2 items-center">
        <Glyph name="tools" />
        <Text class="text-base font-bold text-[#312e26] dark:text-[#faf7ef]">
          常用工具
        </Text>
      </View>
      <View class="flex-row gap-2">
        {visible().map((label) => (
          <Button
            class="flex-1 items-center rounded-lg gap-2 py-2 hover:bg-[#f4f1e9] dark:hover:bg-[#284341] active:opacity-70"
            onPress={() => launch(p.app, label, true)}
          >
            <View
              class="items-center justify-center rounded-xl"
              style={{
                backgroundColor: tiles[label][2],
                width: short() ? 33 : 44,
                height: short() ? 33 : 44,
              }}
            >
              <Glyph
                name={tiles[label][0]}
                size={short() ? 19 : 24}
                color={tiles[label][3]}
              />
            </View>
            <Text class="text-sm font-bold text-[#36342f] dark:text-[#f5f1e8]">
              {label}
            </Text>
            {!short() && windowSize().width >= 630 ? (
              <Text class="text-xs text-[#716b61] dark:text-[#c5d8d1]">
                {tiles[label][1]}
              </Text>
            ) : null}
          </Button>
        ))}
      </View>
    </View>
  ) : null;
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
      <View class="gap-4 p-5 bg-[#fffefa] dark:bg-[#1b3333] border border-[#e7e3d9] dark:border-[#355051] rounded-xl">
        <View class="flex-row items-center gap-2">
          <Glyph name="bars" />
          <Text class="text-base font-bold flex-1 text-[#25221c] dark:text-[#faf7ef]">
            今日净增 {summary().today} 字
          </Text>
          <Text class="text-xs text-[#6b6257] dark:text-[#c8d6d3]">
            连续 {summary().streak} 天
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
        <View class="p-5 bg-[#fffefa] dark:bg-[#1b3333] border border-[#e7e3d9] dark:border-[#355051] rounded-xl">
          <HomeNote app={p.app} inline />
        </View>
      ) : null}
    </View>
  );
}
