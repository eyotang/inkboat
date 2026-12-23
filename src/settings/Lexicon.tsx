import { interfaceFont } from "../ui/typography";
import { TopCard } from "../ui/TopPrompt";
import { Overlay, cleanup, computed, signal, Text, View } from "nsh";
import { Button, Input, Select, Tooltip } from "nsh/base";
import { CenterTheme } from "./CenterParts";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import type { ApplicationState } from "../state/application";
import {
  builtinWords,
  lexiconWords,
  SENSITIVE_TYPE_LABELS as types,
} from "../core/lexicon";

const labels = Object.keys(types).map(Number);
const options = labels.map((value) => ({
  value: String(value),
  title: types[value],
}));
const groups = labels
  .map((type) => ({
    type,
    entries: builtinWords.filter((e) => e.type === type),
  }))
  .filter((g) => g.entries.length);
const ink = "text-sm text-[#302920] dark:text-[#eee8de]";
const muted = "text-[13px] text-[#665e51] dark:text-[#cfc6b8]";
const font = { fontFamily: interfaceFont };
const edge = "border border-[#9487754c]";
const card = "gap-2.5 rounded-lg " + edge + " bg-[#95857106]";
const chip =
  "flex-row items-center gap-1.5 min-h-[28px] rounded-full px-2.5 " +
  "border border-[#b8b1a7] bg-[#edeae4] dark:bg-[#36332e] dark:border-[#625d55]";
const tip = (text: string) => (
  <Tooltip class="rounded bg-[#423c34] px-2 py-1">
    <Text class="text-xs text-white">{text}</Text>
  </Tooltip>
);
const heading = (icon: "plus" | "user" | "openBook", title: string) => (
  <View class="flex-row items-center gap-2.5 min-h-[22px]">
    <Glyph name={icon} color={dark() ? "#e4a591" : "#7a3028"} size={16} />
    <Text
      class="font-bold text-base leading-[22px] text-[#241f1b] dark:text-[#eee8de]"
      style={font}
    >
      {title}
    </Text>
  </View>
);

export function Lexicon(p: {
  app: ApplicationState;
  compact?: boolean;
  composing?: (value: boolean) => void;
}) {
  const desk = p.app.desk,
    prefs = desk.prefs;
  const input = signal(""),
    type = signal(1),
    notice = signal(""),
    success = signal(false),
    composing = signal(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  function notify(text: string, ok = false) {
    success.set(ok);
    if (timer) clearTimeout(timer);
    notice.set(text);
    if (text) timer = setTimeout(() => notice.set(""), 3000);
  }
  cleanup(() => {
    if (timer) clearTimeout(timer);
  });
  const custom = computed(() => lexiconWords(desk.dictionary()));
  const excluded = computed(() => new Set(prefs().disabledTerms));
  const disabled = (word: string) => excluded().has(word);
  const disabledCount = computed(
    () => builtinWords.filter((e) => disabled(e.word)).length,
  );
  function category(word: string) {
    const entries = prefs().termTypes;
    const n = Object.hasOwn(entries, word)
      ? entries[word]
      : builtinWords.find((e) => e.word === word)?.type;
    return n ? types[n] : "其他";
  }
  const colors = CenterTheme();
  const padding = p.compact ? " p-3" : " p-5";
  const surface = () =>
    p.compact
      ? {}
      : {
          backgroundColor: colors().surface + "e6",
          borderColor: colors().border,
          boxShadow: "0px 8px 24px #3329190f",
        };
  function add() {
    if (composing() || !p.app.session.ready()) return;
    const word = input().trim();
    if (!word) return notify("请输入词条");
    if (word.length < 2) return notify("词条至少两个字：单字几乎必然整篇误报");
    const result = desk.addTerm(word, type());
    if (result.startsWith("已")) {
      input.set("");
      notify(
        result === "已恢复内置词"
          ? "「" + word + "」是内置词，已恢复启用"
          : "已添加「" + word + "」",
        true,
      );
    } else if (result === "该词已在内置词库") {
      const builtin = builtinWords.find((entry) => entry.word === word)!;
      notify("「" + word + "」已在内置词库（" + types[builtin.type] + "）");
    } else if (result === "该词已在自定义词库")
      notify("「" + word + "」已在自定义词里");
    else notify(result);
  }
  function toggle(word: string) {
    if (composing() || !p.app.session.ready()) return;
    const restored = disabled(word);
    desk.toggleBuiltin(word);
    notify((restored ? "已恢复" : "已停用") + "「" + word + "」", true);
  }
  function remove(word: string) {
    if (composing() || !p.app.session.ready() || !custom().includes(word))
      return;
    desk.removeTerm(word);
    notify("已删除「" + word + "」", true);
  }
  const choose = (
    <Select
      accessibilityLabel="词条分类"
      items={options}
      value={String(type())}
      onChange={(e) => {
        if (e.value != null) type.set(Number(e.value));
      }}
      cover={false}
      placement="bottom"
      align="start"
      popupStyle={{ minWidth: 128, maxHeight: 200 }}
      popupClass="p-1 rounded-lg border border-[#93837544] bg-[#fffefa] dark:bg-[#352f29] shadow-lg"
      itemClass="flex-row items-center h-8 px-3 rounded text-sm text-[#302820] dark:text-[#faf7ef] focus:bg-[#f3e6de] dark:focus:bg-[#594531] selected:font-bold"
      trigger={
        <View
          testID="lexiconType"
          class={
            "h-8 px-2.5 rounded flex-row items-center bg-[#fffefa] dark:bg-[#302d27] " +
            edge
          }
          style={{
            width: p.compact ? 104 : 180,
            height: p.compact ? 32 : 37,
            borderColor: colors().edge,
          }}
        >
          <Text style={font} class={"flex-1 " + ink}>
            {types[type()]}
          </Text>
          <Glyph name="down" size={10} />
        </View>
      }
    />
  );
  return (
    <View class={p.compact ? "gap-3" : "gap-6"} testID="sensitiveLexicon">
      <View class={card + padding} style={surface()}>
        {heading("plus", "添加自定义词")}
        <Text class={muted + " text-xs leading-[17px] -mt-0.5"} style={font}>
          收词建议：至少两个字，选正常剧情几乎不会用到的词——把「杀」「血」这类常用字加进来会整篇误报。
          涉政类词各平台标准不同，按你的目标平台要求添加。
        </Text>
        <View class="flex-row flex-wrap items-center gap-2.5">
          <Input
            testID="lexiconWord"
            class={
              "flex-1 h-8 border-b border-[#94877588] focus:border-[#7a3028] focus:border-b-2 text-sm text-[#302920] dark:text-[#eee8de] " +
              (p.compact ? "min-w-[124px]" : "min-w-[180px]")
            }
            placeholder="输入词条，回车添加"
            style={{ ...font, height: p.compact ? 32 : 34 }}
            maxLength={20}
            value={input()}
            onCompositionChange={(e) => {
              composing.set(e.composing);
              p.composing?.(e.composing);
            }}
            onChange={(e) => {
              input.set(e.value);
              notify("");
            }}
            submitBehavior="submit"
            onSubmit={add}
          />
          {choose}
          <Button
            testID="lexiconAdd"
            class={
              "h-8 px-4 rounded justify-center bg-[#79382d] hover:bg-[#652e26] dark:bg-[#a64c38] disabled:opacity-50" +
              feedback
            }
            style={
              p.compact
                ? {}
                : {
                    width: 70,
                    height: 37,
                    borderRadius: 6,
                    alignItems: "center",
                    boxShadow: "0px 4px 12px #44221026",
                  }
            }
            disabled={composing()}
            onPress={add}
          >
            <Text class="text-[13px] font-bold text-white" style={font}>
              添加
            </Text>
          </Button>
        </View>
      </View>
      <View class={card + padding} style={surface()}>
        <View class="group flex-row items-center justify-between flex-wrap gap-1">
          {heading("user", "自定义词（" + custom().length + "）")}
          {!p.compact ? (
            <Button
              class={
                "h-[22px] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 px-2 justify-center rounded hover:bg-[#9685711a]" +
                feedback
              }
              onPress={desk.check}
            >
              <Text class={muted} style={font}>
                检测本章
              </Text>
            </Button>
          ) : null}
        </View>
        {custom().length ? (
          <View class="flex-row flex-wrap gap-2">
            <Each of={custom()} key={(v) => v}>
              {(word) => (
                <View class={chip + " max-w-full pr-1"}>
                  <Text
                    class="text-[13px] text-[#241f1b] dark:text-[#eee8de] shrink line-clamp-1"
                    style={font}
                  >
                    {word()}
                  </Text>
                  <Text class={muted + " text-[11px]"} style={font}>
                    {category(word())}
                  </Text>
                  <Button
                    class={
                      "items-center justify-center h-6 w-4 rounded-full hover:bg-[#a435241c]" +
                      feedback
                    }
                    testID={"lexiconRemove-" + word()}
                    accessibilityLabel={
                      word() + " · " + category(word()) + " ×"
                    }
                    tooltip={tip("删除「" + word() + "」")}
                    onPress={() => remove(word())}
                  >
                    <Glyph name="close" size={10} />
                  </Button>
                </View>
              )}
            </Each>
          </View>
        ) : (
          <Text class={muted} style={font}>
            还没有自定义词。上方添加后立即对写作台生效。
          </Text>
        )}
        {!p.compact && desk.report() ? (
          <Text class={muted + " text-xs leading-[17px] -mt-0.5"} style={font}>
            {desk.report()}
          </Text>
        ) : null}
      </View>
      <View class={card + padding} style={surface()}>
        {heading(
          "openBook",
          "内置词库（启用 " +
            (builtinWords.length - disabledCount()) +
            " / 停用 " +
            disabledCount() +
            "）",
        )}
        <Text class={muted + " text-xs leading-[17px] -mt-0.5"} style={font}>
          点击词条可停用或恢复；觉得误报的词停掉即可，随时能恢复。
        </Text>
        {groups.map(({ type: n, entries }) => (
          <View class="gap-2.5 mt-1">
            <Button
              accessibilityLabel={types[n]}
              class={
                "flex-row items-center self-start rounded hover:bg-[#9685711a]" +
                feedback
              }
              onPress={() => type.set(n)}
            >
              <Text class={muted + " text-xs font-bold"} style={font}>
                {types[n]}
              </Text>
              <Text class={muted + " text-xs font-bold"} style={font}>
                （{entries.length}）
              </Text>
            </Button>
            <View class="flex-row flex-wrap gap-2">
              {entries.map(({ word }) => (
                <Button
                  class={chip + " hover:border-[#79382d]" + feedback}
                  style={{ opacity: disabled(word) ? 0.45 : 1 }}
                  accessibilityLabel={
                    disabled(word) ? "已停用 · " + word : word
                  }
                  selected={!disabled(word)}
                  tooltip={tip(
                    disabled(word) ? "已停用，点击恢复" : "点击停用",
                  )}
                  onPress={() => toggle(word)}
                >
                  <Text
                    class={ink + " text-[13px]"}
                    style={{
                      ...font,
                      textDecorationLine: disabled(word)
                        ? "line-through"
                        : "none",
                    }}
                  >
                    {word}
                  </Text>
                </Button>
              ))}
            </View>
          </View>
        ))}
      </View>
      {notice() ? (
        <Overlay
          class="absolute left-3 right-3 top-0 items-center"
          style={{ pointerEvents: "none" }}
        >
          <TopCard>
            <Text
              role="status"
              style={font}
              class={
                "text-[13px] rounded border px-3 py-2 " +
                (success()
                  ? "bg-[#f0f9eb] border-[#e1f3d8] text-[#477e30]"
                  : "bg-[#fdf6ec] border-[#faecd8] text-[#935d16]")
              }
            >
              {notice()}
            </Text>
          </TopCard>
        </Overlay>
      ) : null}
    </View>
  );
}
