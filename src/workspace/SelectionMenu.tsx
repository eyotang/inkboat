import {
  Clipboard,
  Scroll,
  Text,
  View,
  computed,
  effect,
  keymap,
  signal,
  windowSize,
} from "nsh";
import { Button, Input } from "nsh/base";
import {
  selectionPlacement,
  type EditorFrame,
  type SelectionBox,
} from "../core/selectionPlacement";
import { bindSelection, quoteInAgent } from "../state/selectionRoutes";
import type { ApplicationState } from "../state/application";
import { dark, feedback } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";
import { draftHistory } from "./DraftHistory";
import { colors } from "./Skin";

type Panel = "AI润色" | "绑定" | "更多" | "";
type MenuProps = {
  app: ApplicationState;
  frame: () => EditorFrame;
  box: () => SelectionBox | undefined;
  collect: (tool: "妙笔" | "灵感") => void;
  dismiss: () => void;
  notify: (value: string) => void;
};
export function SelectionMenu(p: MenuProps) {
  const app = p.app,
    selection = app.assistant.selection;
  const theme = () => colors(app),
    accent = () => (dark() ? "#ffb39b" : theme().accent);
  const surface = () => ({
    backgroundColor: theme().surface,
    borderColor: theme().secondary + "32",
  });
  const panel = signal<Panel>(""),
    voices = signal(false),
    instruction = signal(""),
    composing = signal(false);
  const rewrite = app.inlineRewrite(draftHistory(app).beginFormatting);
  const generating = rewrite.running;
  const people = app.assistant.voices;
  const chosen = signal("");
  effect(() => {
    const text = rewrite.status() || app.wordLibrary.message();
    if (!text) return;
    p.notify(text);
    const timer = setTimeout(() => {
      p.notify("");
      rewrite.status.set("");
    }, 3100);
    return () => {
      clearTimeout(timer);
      p.notify("");
    };
  });
  let active: ReturnType<typeof selection.current> = null;
  effect(() => {
    const range = selection.current();
    if (
      range &&
      active?.chapter === range.chapter &&
      range.body === active.body &&
      range.start === active.start &&
      range.end === active.end
    )
      return;
    chosen.set("");
    active = range;
    panel.set("");
    voices.set(false);
    instruction.set("");
    composing.set(false);
    rewrite.discard();
  });
  function toggle(next: Panel) {
    if (composing()) return;
    rewrite.status.set("");
    chosen.set("");
    panel.set(next === panel() ? "" : next);
    voices.set(false);
  }
  function minimize() {
    toggle("");
    selection.hideMenu();
  }
  function escape() {
    if (app.remote.pending() || app.palette.visible() || composing()) return;
    if (rewrite.running()) rewrite.stop();
    else if (voices()) voices.set(false);
    else if (panel()) toggle("");
    else p.dismiss();
  }
  effect(() => {
    if (
      app.remote.pending() ||
      app.palette.visible() ||
      composing() ||
      (app.find.visible() && !panel())
    )
      return;
    return keymap.bind("escape", escape, { when: "always", overFocused: true });
  });
  const voiceHeight = () => (voices() ? (people().length ? 78 : 24) : 0);
  const dimensions = computed(() => {
    const ai = panel() === "AI润色";
    const width = generating() || ai ? 360 : 239;
    const panelHeight = ai
      ? 148 + voiceHeight()
      : panel() === "绑定"
        ? 136
        : panel() === "更多"
          ? 228
          : 0;

    const height = generating()
      ? rewrite.text()
        ? 183
        : 52
      : 38 + (panelHeight ? 8 + panelHeight : 0);
    const frame = p.frame();
    const box = p.box();
    const actual = Math.min(height, frame.height);
    const placement = selectionPlacement(
      frame,
      box ?? {
        first: { x: 0, y: 0, height: 0 },
        last: { x: 0, y: 0, height: 0 },
      },
      { width, height: actual },
      windowSize().width,
    );
    return {
      ...placement,
      width,
      height: actual,
      show: !!box && placement.visible && frame.width > 0,
      bodyHeight: Math.min(panelHeight, actual - 46),
    };
  });
  const row = (
    label: string,
    icon: IconName,
    run: () => void,
    mode: "tab" | "action" | "line",
    width?: number,
    selected?: () => boolean,
  ) => {
    const tab = mode === "tab",
      line = mode === "line";
    const on = () => selected?.() ?? (tab && panel() === label);
    return (
      <Button
        class={
          "flex-row items-center hover:bg-[#a865491c] " +
          (line
            ? "px-3 gap-3 rounded-lg"
            : "justify-center rounded-lg border") +
          feedback
        }
        style={{
          width,
          height: line ? 38 : 28,
          gap: line ? 12 : tab ? 6 : 5,
          borderColor: line
            ? undefined
            : theme().secondary + (tab ? "29" : "3b"),
          backgroundColor: on()
            ? accent() + "1c"
            : mode === "action"
              ? theme().paper + "b8"
              : undefined,
        }}
        selected={on()}
        accessibilityLabel={label}
        testID={"bubble-" + label}
        onPress={run}
      >
        <View
          class="items-center justify-center"
          style={{ width: line ? 18 : tab ? 14 : 13 }}
        >
          <Glyph
            name={icon}
            size={line ? 14 : tab ? 13 : 11}
            color={on() ? accent() : tab ? theme().ink : theme().secondary}
          />
        </View>
        <Text
          class="line-clamp-1"
          style={{
            fontSize: line ? 14 : tab ? 13 : 12,
            color: on() ? accent() : theme().ink,
            fontWeight: on() && tab ? 700 : 400,
          }}
        >
          {label}
        </Text>
      </Button>
    );
  };
  const tab = (label: Panel, icon: IconName, width: number) =>
    row(label, icon, () => toggle(label), "tab", width);
  const divider = () => (
    <View
      style={{
        width: 1,
        height: 18,
        backgroundColor: theme().secondary + "34",
      }}
    />
  );
  const line = (label: string, icon: IconName, run: () => void) =>
    row(label, icon, run, "line", 208);
  const action = (
    label: "润色" | "扩写" | "纠错" | "去AI味",
    icon: IconName,
    width = 64,
  ) =>
    row(
      label,
      icon,
      () => {
        if (!composing()) {
          voices.set(false);
          chosen.set(label);
          void rewrite.generate(label);
        }
      },
      "action",
      width,
      () => chosen() === label,
    );
  function submit() {
    if (!composing() && instruction().trim())
      void rewrite.generate({ instruction: instruction() });
  }
  function collect(tool: "妙笔" | "灵感") {
    if (!composing() && selection.current() && app.closing.flush()) {
      if (tool === "妙笔") toggle("");
      else minimize();
      p.collect(tool);
    }
  }
  function bind(mode: "故事线" | "时间线" | "新建") {
    const result = bindSelection(app, mode);
    if (result === true) minimize();
    else if (result) rewrite.status.set(result);
  }
  function ask() {
    const error = quoteInAgent(app);
    if (error) rewrite.status.set(error);
  }
  async function copy() {
    const range = selection.current();
    const text = range?.body.slice(range.start, range.end).trim();
    if (!text) return rewrite.status.set("请先选中需要复制的文本");
    let ok = false;
    try {
      ok = (await Clipboard.writeText(text)) !== "failed";
    } catch {}
    if (selection.current() !== range) return;
    toggle("");
    rewrite.status.set(ok ? "已复制片段" : "复制失败，请重试");
  }
  const pill = () => (
    <View
      class="absolute flex-row items-center justify-center rounded-full border shadow-lg"
      style={{
        ...surface(),
        boxShadow: "0px 10px 28px #241f1b2b",
        width: 239,
        height: 38,
        gap: 3,
        left: (dimensions().width - 239) / 2,
        top: dimensions().above ? dimensions().height - 38 : 0,
      }}
      testID="selectionMenu"
    >
      <View
        class="absolute"
        style={{
          width: 12,
          height: 12,
          top: dimensions().above ? 30 : -6,
          backgroundColor: theme().surface,
          transform: [{ rotate: "45deg" }],
          pointerEvents: "none",
        }}
      />
      {tab("AI润色", "wand", 83)}
      {divider()}
      {tab("绑定", "link", 64)}
      {divider()}
      {tab("更多", "ellipsis", 64)}
    </View>
  );
  const aiPanel = () => (
    <View class="gap-[7px] px-[10px] py-2">
      <View class="flex-row items-center gap-2 h-5">
        <Glyph name="wand" size={14} color={theme().ink} />
        <Text class="text-sm flex-1 font-bold" style={{ color: theme().ink }}>
          AI润色
        </Text>
        <Button
          class="w-5 h-5 items-center justify-center rounded hover:bg-[#95836224]"
          accessibilityLabel="收起润色面板"
          onPress={() => toggle("")}
        >
          <Glyph name="close" size={12} color={theme().secondary} />
        </Button>
      </View>
      <View class="flex-row gap-[7px]">
        {row("添加至对话", "commentDots", () => collect("妙笔"), "action", 104)}
        {action("润色", "wand")}
        {action("扩写", "penFancy")}
        {action("纠错", "check")}
      </View>
      <View class="flex-row gap-[7px]">
        {action("去AI味", "userPen", 76)}
        {row(
          "按人物口吻",
          "masksTheater",
          () => voices.set(!voices()),
          "action",
          100,
          voices,
        )}
      </View>
      {voices() ? (
        people().length ? (
          <Scroll class="h-[71px]" testID="bubbleVoices">
            <View class="flex-row flex-wrap gap-1.5">
              {people().map((card, index) => (
                <Button
                  testID={"bubble-person-" + index}
                  accessibilityLabel={card.title}
                  class="rounded-full border px-2.5 py-1 hover:bg-[#95836224]"
                  style={{
                    borderColor: theme().secondary + "42",
                    maxWidth: 331,
                  }}
                  onPress={() => {
                    if (!composing())
                      void rewrite.generate({ character: card });
                  }}
                >
                  <Text
                    class="text-xs line-clamp-1"
                    style={{ color: theme().ink }}
                  >
                    {card.title +
                      (card.character?.voice?.trim() ? "" : "（无指纹）")}
                  </Text>
                </Button>
              ))}
            </View>
          </Scroll>
        ) : (
          <Text
            class="text-xs"
            style={{ height: 17, color: theme().secondary }}
          >
            这本书还没有人物资料，先到“人物”里建一个。
          </Text>
        )
      ) : null}
      <View
        class="flex-row items-center border rounded-lg px-[10px] gap-2"
        style={{
          height: 34,
          backgroundColor: theme().paper + "bc",
          borderColor: theme().secondary + "38",
        }}
      >
        <Input
          class="flex-1 h-8"
          style={{
            fontSize: 13,
            color: theme().ink,
            placeholderColor: theme().secondary + "b8",
          }}
          placeholder="补充你的要求，例如：更口语化、更紧张、更简洁..."
          testID="bubbleInstruction"
          value={instruction()}
          onChange={(e) => instruction.set(e.value)}
          onCompositionChange={(e) => composing.set(e.composing)}
          onSubmit={submit}
        />
        <Button
          class="w-6 h-6 items-center justify-center"
          accessibilityLabel="提交划词指令"
          onPress={submit}
        >
          <Glyph name="paperPlane" size={13} color={theme().secondary} />
        </Button>
      </View>
    </View>
  );
  const list = () => (
    <View class="p-[10px]" style={{ gap: panel() === "更多" ? 4 : 0 }}>
      {panel() === "绑定"
        ? [
            line("绑定到故事线", "diagram", () => bind("故事线")),
            line("绑定到时间线", "timeline", () => bind("时间线")),
            line("新建关联节点", "plus", () => bind("新建")),
          ]
        : [
            line("加入常用词", "spellCheck", () => {
              app.wordLibrary.addSelection();
              toggle("");
            }),
            line("问 Agent", "agent", ask),
            line("加入灵感", "bulb", () => collect("灵感")),
            line("复制片段", "copy", () => void copy()),
            line("清除选择", "eraser", p.dismiss),
          ]}
    </View>
  );
  const decision = (label: string, run: () => void) => (
    <Button
      class={
        "h-7 px-2 rounded-lg justify-center border hover:bg-[#95836224]" +
        feedback
      }
      style={{ borderColor: accent() + "4d" }}
      accessibilityLabel={label}
      onPress={run}
    >
      <Text class="text-xs" style={{ color: accent() }}>
        {label}
      </Text>
    </Button>
  );
  const progress = () => (
    <View
      class="flex-1 rounded-xl border shadow-lg p-2.5 gap-2"
      testID="bubbleReview"
      style={surface()}
    >
      <View class="flex-row items-center gap-2">
        <Glyph name="wand" size={14} color={accent()} />
        <Text class="text-sm font-bold flex-1" style={{ color: theme().ink }}>
          AI 正在生成中...
        </Text>
        {decision("停止", rewrite.stop)}
      </View>
      {rewrite.text() ? (
        <Scroll class="flex-1">
          <Text
            testID="bubbleOutput"
            class="text-sm"
            style={{ color: theme().ink, lineHeight: 22 }}
          >
            {rewrite.text()}
          </Text>
        </Scroll>
      ) : null}
    </View>
  );
  return (
    <View
      class="absolute"
      testID="selectionOverlay"
      style={{
        left: dimensions().left,
        top: dimensions().top,
        width: dimensions().width,
        height: dimensions().height,
        display: dimensions().show || generating() ? "flex" : "none",
      }}
    >
      {generating()
        ? progress()
        : [
            panel() ? (
              <View
                class="absolute rounded-xl shadow-lg border overflow-hidden"
                style={{
                  ...surface(),
                  boxShadow: "0px 14px 34px #241f1b30",
                  height: dimensions().bodyHeight,
                  width: panel() === "AI润色" ? 360 : 230,
                  left: panel() === "AI润色" ? 0 : 4.5,
                  top: dimensions().above ? 0 : 46,
                }}
              >
                <Scroll class="flex-1">
                  {panel() === "AI润色" ? aiPanel() : list()}
                </Scroll>
              </View>
            ) : null,
            pill(),
          ]}
    </View>
  );
}

export function SelectionNotice(p: { message: string }) {
  return (
    <View
      testID="selectionNotice"
      class="absolute top-4 h-10 self-center flex-row items-center gap-2 rounded-md px-3.5 border border-[#bc995633] bg-[#f6efdf] dark:bg-[#473a2c]"
      style={{ pointerEvents: "none" }}
    >
      <Glyph
        name="circleExclamation"
        size={14}
        color={dark() ? "#ffcf8c" : "#986126"}
      />
      <Text class="text-sm text-[#986126] dark:text-[#ffcf8c]">
        {p.message}
      </Text>
    </View>
  );
}
