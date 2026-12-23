import { interfaceFont } from "../ui/typography";
import { ratioLabel, statLabel, type Stat } from "../core/calendar";
import { View, Text, computed, signal } from "nsh";
import { Button } from "nsh/base";
import { Glyph } from "../ui/Glyph";
import { launch } from "../state/commands";
import { QuickNote } from "../overlays/QuickNote";
import { shortcuts } from "../core/palette";
import { grouped, homeProgress, homeShare } from "../core/home";
import { recentBooks } from "../core/catalog";
import { feedback } from "../ui/Action";
import brush from "../../assets/desk/MaShanZheng.ttf";
import { contentWidth, columns, short, rail } from "./HomeRail";
import { colors } from "./Skin";
import type { ApplicationState } from "../state/application";

type Props = { app: ApplicationState };
export const card = "rounded-2xl border border-[#ddd9d1] dark:border-[#6a645a]";
export function QuickTools(p: Props) {
  const visible = () =>
    shortcuts.filter(
      (name) =>
        name === "工作流建书" ||
        name === "竞品拆书" ||
        p.app.appearance.homeShown(name),
    );
  const tiles = {
    工作流建书: ["wand", "大纲/人设/开篇", "#938f8530"],
    竞品拆书: ["scissors", "分析节奏与卖点", "#ba86302b"],
    封面制作: ["image", "AI 快速出图", "#ba86302b"],
    灵感速记: ["bulb", "随手记录灵感", "#55774d2a"],
  } as const;
  const width = () => contentWidth(p.app) - (columns(p.app) ? 344 : 0) - 40;
  const count = () =>
    Math.min(visible().length, Math.max(1, Math.floor((width() + 14) / 194)));
  const theme = () => colors(p.app);
  return (
    <View
      testID="homeTools"
      class={visible().length ? card + " gap-[14px]" : "hidden"}
      style={{
        padding: short() ? 12 : 18,
        backgroundColor: theme().surface + "e0",
        boxShadow: "0px 4px 10px #241f1b14",
      }}
    >
      <View
        class="flex-row gap-2 items-center"
        style={{ height: short() ? undefined : 23 }}
      >
        <Glyph name="tools" color={theme().ink} />
        <Text
          class="text-base font-bold"
          style={{ fontFamily: interfaceFont, color: theme().ink }}
        >
          常用工具
        </Text>
      </View>
      <View
        class={short() ? "flex-row gap-1" : "flex-row flex-wrap gap-[14px]"}
      >
        {visible().map((label) => (
          <Button
            class={
              (short() ? "flex-1 gap-1 py-2" : "flex-row gap-3 px-4 h-[76px]") +
              " items-center rounded-xl border border-[#98897155] hover:bg-[#97867316]" +
              feedback
            }
            style={
              short()
                ? {}
                : { width: Math.floor((width() + 14) / count()) - 14 }
            }
            testID={"quick-" + label}
            onPress={() =>
              launch(p.app, label === "灵感速记" ? "灵感素材" : label, true)
            }
          >
            <View
              class="items-center justify-center rounded-xl"
              style={{
                backgroundColor: tiles[label][2],
                width: short() ? 30 : 42,
                height: short() ? 30 : 42,
              }}
            >
              <Glyph
                name={tiles[label][0]}
                size={label === "工作流建书" ? 18 : 16}
                color={theme().ink}
              />
            </View>
            <View class={short() ? "gap-1" : ""}>
              <Text
                class="text-sm font-bold"
                style={{
                  fontSize: short() ? 14 : 16,
                  fontFamily: interfaceFont,
                  color: theme().ink,
                }}
              >
                {label === "工作流建书" && rail(p.app) ? "AI 一键建书" : label}
              </Text>
              {!short() ? (
                <Text
                  class="text-xs"
                  style={{ fontFamily: interfaceFont, color: theme().secondary }}
                >
                  {tiles[label][1]}
                </Text>
              ) : null}
            </View>
          </Button>
        ))}
      </View>
    </View>
  );
}
function Goal(p: Props & { value: Stat; goal: number; share?: string }) {
  const progress = () => homeProgress(p.value, p.goal);
  const percent = () => progress().percent;
  const ai = () => p.share !== undefined;
  const theme = () => colors(p.app);
  return (
    <View class="gap-1.5">
      <View class="flex-row gap-1.5 items-center h-[19px]">
        <Glyph
          name={ai() ? "bot" : "shield"}
          size={ai() ? 16 : 13}
          color={theme().secondary}
        />
        <Text
          class="text-[13px] font-bold flex-1"
          style={{ fontFamily: interfaceFont, color: theme().ink }}
        >
          {ai() ? "AI码字进度" : "古法码字进度"}
        </Text>
        <Text
          class="text-xs"
          style={{ fontFamily: interfaceFont, color: theme().secondary }}
        >
          {ai() ? "AI 产出" : "本地作品"}
        </Text>
      </View>
      <View class="flex-row items-end gap-2.5 h-8">
        <Text
          class="font-bold"
          style={{
            fontFamily: interfaceFont,
            fontSize: 30,
            lineHeight: 32,
            color: theme().ink,
          }}
        >
          {grouped(p.value)}
        </Text>
        <Text
          class="text-sm"
          style={{ fontFamily: interfaceFont, color: theme().secondary }}
        >
          / {grouped(progress().goal)} 字
        </Text>
      </View>
      <Text
        style={{ fontFamily: interfaceFont, lineHeight: 16 }}
        class={
          ai()
            ? "text-xs text-[#7a3028] dark:text-[#ffc0a6]"
            : "text-xs text-[#4c6a52] dark:text-[#b6d7aa]"
        }
      >
        {ai()
          ? "AI辅助生成占比 " + p.share
          : "已完成古法码字目标 " + (p.value === null ? "—" : percent() + "%")}
      </Text>
      <View class="h-1.5 rounded bg-[#241f1b20]">
        <View
          class={
            ai() ? "h-1.5 rounded bg-[#b65437]" : "h-1.5 rounded bg-[#528264]"
          }
          style={{ width: (percent() + "%") as `${number}%` }}
        />
      </View>
    </View>
  );
}
export function createFirstBook(app: ApplicationState) {
  launch(app, "我的作品", true);
  app.catalog.startBook();
}

export function HomePanel(p: Props) {
  let quickInput: import("nsh").InputRef | undefined;
  const summary = computed(p.app.backups.overview);
  const resume = () => {
    const library = p.app.session.data();
    const work = recentBooks(library)[0];
    if (!work) createFirstBook(p.app);
    else p.app.paper.open(work.index);
  };
  const details = signal(false);
  const prefs = p.app.desk.prefs;
  const share = () => ratioLabel(summary().todayAI, summary().today);
  const showNote = computed<boolean>(
    () => p.app.appearance.homeShown("灵感速记") && !p.app.palette.visible(),
  );
  return (
    <View class="grow gap-4">
      <View
        class={card + " gap-[15px] p-[18px]"}
        style={{
          backgroundColor: colors(p.app).surface + "e0",
          boxShadow: "0px 4px 10px #241f1b14",
        }}
      >
        <View
          class="absolute inset-0 overflow-hidden rounded-2xl"
          style={{ pointerEvents: "none" }}
        >
          <Text
            class="absolute"
            style={{
              fontFamily: brush,
              fontSize: 140,
              top: -28,
              right: -12,
              opacity: 0.05,
              color: colors(p.app).ink,
              pointerEvents: "none",
            }}
          >
            码字
          </Text>
        </View>
        <Goal
          app={p.app}
          value={summary().todayManual}
          goal={prefs().otherDaily}
        />
        <Goal
          app={p.app}
          value={summary().todayAI}
          goal={prefs().modelDaily}
          share={homeShare(summary().todayManual, summary().todayAI)}
        />
        <Button
          accessibilityLabel={details() ? "收起输入统计" : "查看输入统计"}
          onPress={() => details.set(!details())}
          class={
            "flex-row items-center gap-2 rounded-lg hover:bg-[#9f8e760d]" +
            feedback
          }
        >
          <View class="flex-row items-center gap-1 rounded-full px-2 h-6 border border-[#4c6a5222] bg-[#60826913]">
            <Glyph name="circleCheck" color="#4c6a52" size={12} />
            <Text
              class="text-xs text-[#41624a] dark:text-[#b9d7b8]"
              style={{ fontFamily: interfaceFont }}
            >
              连续创作 {summary().streak} 天
            </Text>
          </View>
          <View class="flex-1" />
          {details() || !columns(p.app) ? (
            <Text class="text-xs" style={{ color: colors(p.app).secondary }}>
              今日净增 {statLabel(summary().today)} 字
            </Text>
          ) : summary().todayGross ? (
            <Glyph name="down" size={11} color={colors(p.app).secondary} />
          ) : null}
        </Button>
        {summary().todayGross && (!columns(p.app) || details()) ? (
          <View class="gap-1">
            <Text class="text-xs" style={{ color: colors(p.app).secondary }}>
              今日累计输入 {summary().todayGross} 字 · 手写{" "}
              {summary().todayKeys} · 粘贴 {summary().todayPasted}
            </Text>
            <Text class="text-xs" style={{ color: colors(p.app).secondary }}>
              来源未明 {statLabel(summary().todayUnknown)} 字 · 模型采纳占净增{" "}
              {share()}
            </Text>
          </View>
        ) : null}
        <Button
          class={
            "flex-row items-center justify-center gap-2 rounded-lg h-10 hover:opacity-90" +
            feedback
          }
          style={{
            backgroundColor: colors(p.app).accent,
            backgroundImage:
              "linear-gradient(135deg, #ffffff33, transparent 50%)",
            boxShadow: "0px 8px 18px #1c191726",
          }}
          onPress={resume}
        >
          <Glyph name="nib" color="#fff" size={15} />
          <Text
            class="text-xs text-white font-bold"
            style={{ fontFamily: interfaceFont }}
          >
            进入写作模式
          </Text>
        </Button>
      </View>
      {showNote() ? (
        <View
          testID="homeNoteCard"
          class={card + " p-[18px] gap-3" + (columns(p.app) ? " grow" : "")}
          style={{
            backgroundColor: colors(p.app).surface + "e0",
            boxShadow: "0px 4px 10px #241f1b14",
          }}
        >
          <View class="flex-row items-center gap-2">
            <Button
              class={
                "flex-1 flex-row items-center gap-2 rounded-md hover:opacity-75" +
                feedback
              }
              testID="noteLibrary"
              onPress={() => launch(p.app, "灵感素材", true)}
            >
              <Glyph name="bookmark" size={16} color={colors(p.app).ink} />
              <Text
                class="text-base font-bold"
                style={{ fontFamily: interfaceFont, color: colors(p.app).ink }}
              >
                灵感速记
              </Text>
            </Button>
            <Button
              class={
                "items-center justify-center h-7 w-7 rounded-md hover:bg-[#9683681a]" +
                feedback
              }
              testID="addNote"
              accessibilityLabel="另记一条"
              onPress={() => {
                if (p.app.quickNote.add()) {
                  quickInput?.focus();
                  quickInput?.setSelection(0);
                }
              }}
            >
              <Glyph name="plus" size={16} color={colors(p.app).ink} />
            </Button>
          </View>
          <QuickNote
            app={p.app}
            attach={(r) => {
              quickInput = r;
            }}
          />
        </View>
      ) : null}
    </View>
  );
}
