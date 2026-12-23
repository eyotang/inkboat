import { interfaceFont } from "../ui/typography";
import { View, Text, computed, signal, windowSize, fontScale } from "nsh";
import { Button, Slider, Select, Tooltip } from "nsh/base";
import { Glyph, type IconName } from "../ui/Glyph";
import { dark, feedback } from "../ui/Action";
import { themes } from "../core/skin";
import { rateOptions, sleepOptions } from "../core/reading";
import { chapterWords } from "../core/wordCount";
import type { ApplicationState } from "../state/application";

export type ListenProps = { app: ApplicationState };
export type Sheet = "目录" | "朗读设置";
export const colors = (app: ApplicationState) =>
  themes[dark() ? "dark" : app.desk.prefs().paperTone];
export const serif = { fontFamily: interfaceFont };
export const compact = () => windowSize().width <= 760 * fontScale();
const stacked = () => windowSize().width <= 480 * fontScale();
const smallTools = () =>
  tiny() || (!compact() && windowSize().width < 860 * fontScale());
export const tiny = () => windowSize().width < 550 * fontScale();
export function ListenIcon(
  p: ListenProps & {
    id?: string;
    label: string;
    name: IconName;
    run: () => void;
    disabled?: boolean;
    size?: number;
    symbol?: number;
    primary?: boolean;
  },
) {
  const scale = () => p.size ?? (tiny() ? 32 : 40);
  return (
    <Button
      testID={p.id}
      accessibilityLabel={p.label}
      disabled={p.disabled}
      onPress={p.run}
      tooltip={
        <Tooltip class="rounded bg-[#423c34] px-2 py-1">
          <Text class="text-xs text-white">{p.label}</Text>
        </Tooltip>
      }
      class={
        "items-center justify-center hover:bg-[#99836720] disabled:opacity-40 hover:opacity-80" +
        feedback
      }
      style={{
        width: scale(),
        height: scale(),
        borderRadius: p.primary ? scale() / 2 : 7,
        ...(p.primary
          ? {
              backgroundColor: colors(p.app).accent,
              boxShadow: "0px 10px 22px #81322038",
            }
          : {}),
      }}
    >
      <Glyph
        name={p.name}
        size={p.symbol ?? 14}
        color={p.primary ? "#ffffff" : colors(p.app).ink}
      />
    </Button>
  );
}
export function ListenSelect(
  p: ListenProps & {
    id: string;
    label: string;
    value: string;
    choices: readonly string[];
    run: (value: string) => void;
    icon?: IconName;
    width?: number;
    height?: number;
  },
) {
  const color = () => colors(p.app);
  return (
    <Select
      accessibilityLabel={p.label}
      value={p.value}
      items={p.choices.map((item) => ({ title: item, value: item }))}
      onChange={(e) => {
        if (e.value) p.run(e.value);
      }}
      cover={false}
      placement={p.icon ? "top" : "bottom"}
      align="start"
      offset={10}
      popupClass="py-[8px] rounded-lg border border-[#95867044] shadow-lg bg-[#fbfaf6] dark:bg-[#302e29]"
      popupStyle={{ minWidth: Math.max(130, p.width ?? 125), maxHeight: 234 }}
      itemClass="flex-row items-center px-5 h-[34px] text-[13px] text-[#383026] dark:text-[#f3ede1] focus:bg-[#9e89662c] selected:font-bold selected:text-[#893b2f] dark:selected:text-[#efb79a]"
      trigger={
        <View
          testID={p.id}
          class="flex-row items-center border rounded-lg px-2 gap-1"
          style={{
            width: p.width,
            height: p.height ?? 24,
            borderColor: color().ink + "38",
            backgroundColor: color().surface + "b0",
          }}
        >
          {p.icon ? (
            <Glyph name={p.icon} size={11} color={color().secondary} />
          ) : null}
          <Text
            class="line-clamp-1 flex-1"
            style={{ ...serif, fontSize: p.icon ? 12 : 13, color: color().ink }}
          >
            {p.value}
          </Text>
          <Glyph name="angleDown" color={color().secondary} size={11} />
        </View>
      }
    />
  );
}
export function Player(p: ListenProps & { open: (sheet: Sheet) => void }) {
  const { app } = p,
    { b, data } = app.session,
    r = app.reading,
    c = r.chapter;
  const tone = () => colors(app);
  const dragging = signal<number | null>(null);
  const progress = () =>
    r.finished() ? 1 : r.cursor() / Math.max(1, r.total());
  const weights = computed(() =>
    b().chapters.map((ch) => Math.max(1, chapterWords(ch, data().preferences))),
  );
  const total = () => {
    const i = r.chapterIndex(),
      all = weights();
    return Math.round(
      (100 *
        (all.slice(0, i).reduce((s, n) => s + n, 0) +
          (all[i] ?? 0) * progress())) /
        (all.reduce((s, n) => s + n, 0) || 1),
    );
  };
  const status = () =>
    r.playing()
      ? r.waiting()
        ? "准备下一章"
        : r.cloud.loading()
          ? "准备语音"
          : "正在朗读"
      : r.failed()
        ? "播放出错"
        : r.finished()
          ? r.hasNext()
            ? "本章听完"
            : "全书听完"
          : r.total()
            ? "已暂停"
            : "暂无正文";
  const elapsed = () =>
    Math.floor(r.seconds() / 60) +
    ":" +
    String(r.seconds() % 60).padStart(2, "0");
  const small = () => ({ ...serif, fontSize: 11, color: tone().secondary });
  const level = () =>
    r.cloud.enabled()
      ? r.cloud.settings().speed
      : +(app.desk.prefs().rate / 180).toFixed(2);
  const speed = () =>
    Array.from(new Set([...rateOptions, level()]))
      .sort((a, b) => a - b)
      .map((x) => x + "x");
  const chapter = () => (
    <View
      testID={compact() ? "playerChapter" : undefined}
      class={stacked() ? "items-center gap-0.5" : "items-start gap-0.5"}
      style={{
        maxWidth: stacked()
          ? windowSize().width - 20
          : compact()
            ? Math.max(54, windowSize().width - (tiny() ? 260 : 346))
            : windowSize().width * 0.27,
      }}
    >
      <Button
        accessibilityLabel="目录"
        class={"flex-row items-center gap-2 hover:opacity-70" + feedback}
        onPress={() => p.open("目录")}
      >
        <Glyph name="list" size={13} color={tone().accent} />
        <Text
          class="line-clamp-1 shrink"
          style={{
            ...serif,
            fontSize: 16,
            lineHeight: 21.5,
            color: tone().ink,
          }}
        >
          {c().title || "选择章节"}
        </Text>
      </Button>
      <Text class="line-clamp-1" style={{ ...small(), lineHeight: 15 }}>
        {c().volume}
      </Text>
    </View>
  );
  const tools = () => (
    <View
      testID={compact() ? "playerTools" : undefined}
      class="flex-row items-center gap-1.5 justify-end"
    >
      <ListenSelect
        app={app}
        id="playerRate"
        label="语速"
        icon="gaugeHigh"
        width={smallTools() ? 78 : 100}
        value={level() + "x"}
        choices={speed()}
        run={(v) => r.rate(Math.round(180 * parseFloat(v)))}
      />
      <ListenIcon
        app={app}
        label="音色与朗读设置"
        name="microphoneLines"
        run={() => p.open("朗读设置")}
      />
      <ListenSelect
        app={app}
        id="playerTimer"
        label="睡眠定时"
        icon="moon"
        width={smallTools() ? 102 : 138}
        value={r.sleep()}
        choices={sleepOptions}
        run={(v) => {
          const mode = sleepOptions.find((s) => s === v);
          if (mode) r.setSleep(mode);
        }}
      />
    </View>
  );
  return (
    <View
      testID="listenPlayer"
      class="border-t"
      style={{
        paddingHorizontal: stacked()
          ? 10
          : Math.max(18, Math.min(34, windowSize().width * 0.03)),
        paddingTop: stacked() ? 8 : 10,
        paddingBottom: stacked() ? 10 : 14,
        backgroundColor: tone().surface + "c9",
        borderColor: tone().ink + "1f",
      }}
    >
      <View
        testID="listenTime"
        class={
          stacked()
            ? "flex-row gap-[7px] items-center h-[15px]"
            : "flex-row gap-3 items-center h-[15px]"
        }
      >
        <Text style={{ ...small(), width: stacked() ? 62 : 70 }}>
          {status()}
        </Text>
        <Slider
          accessibilityLabel="章节内朗读进度"
          testID="listenProgress"
          class="flex-1"
          trackClass="h-4 justify-center"
          indicatorClass="h-1 rounded-full bg-[#86858540]"
          rangeClass="h-1 rounded-full bg-[#7a3028]"
          thumbClass="w-4 h-4 rounded-full bg-[#7a3028] focus-visible:ring-2"
          disabled={r.total() < 2}
          min={0}
          max={Math.max(1, r.total() - 1)}
          value={dragging() ?? r.cursor()}
          step={1}
          onChange={(e) => {
            if (typeof e.value === "number") dragging.set(e.value);
          }}
          onChangeEnd={(e) => {
            dragging.set(null);
            if (typeof e.value === "number") r.seek(e.value);
          }}
        />
        <Text class="text-center" style={{ ...small(), minWidth: 42 }}>
          {r.total() ? r.cursor() + 1 + " / " + r.total() : "—"}
        </Text>
      </View>
      {compact() ? (
        <View
          class={
            stacked()
              ? "mt-1 items-center"
              : "mt-1 flex-row items-center justify-between"
          }
        >
          {chapter()}
          {!stacked() ? tools() : null}
        </View>
      ) : null}
      <View
        testID="listenMainControls"
        class={
          compact()
            ? "flex-row items-center mt-1.5 justify-center"
            : "flex-row items-center mt-1 justify-center"
        }
      >
        {!compact() ? (
          <View
            testID="playerChapter"
            class="flex-1 items-start mr-[18px] h-[39.5px]"
          >
            {chapter()}
          </View>
        ) : null}
        <View
          testID="playerButtons"
          class={
            stacked()
              ? "flex-row items-center gap-[5px]"
              : "flex-row items-center gap-2"
          }
        >
          <ListenIcon
            app={app}
            name="backwardFast"
            label="上一章"
            disabled={!r.hasPrevious()}
            run={() => r.select(r.chapterIndex() - 1)}
          />
          <ListenIcon
            app={app}
            name="backwardStep"
            label="上一句"
            disabled={!r.total() || (!r.cursor() && !r.hasPrevious())}
            run={() => r.step(-1)}
          />
          <ListenIcon
            app={app}
            id="playListen"
            name={r.playing() ? "pause" : "play"}
            primary
            label={r.playing() ? "暂停" : "播放"}
            size={tiny() ? 44 : 52}
            symbol={18}
            disabled={!r.total()}
            run={r.toggle}
          />
          <ListenIcon
            app={app}
            name="forwardStep"
            label="下一句"
            disabled={
              !r.total() || (r.cursor() + 1 >= r.total() && !r.hasNext())
            }
            run={() => r.step(1)}
          />
          <ListenIcon
            app={app}
            name="forwardFast"
            label="下一章"
            disabled={!r.hasNext()}
            run={() => r.select(r.chapterIndex() + 1)}
          />
        </View>
        {!compact() ? (
          <View testID="playerTools" class="flex-1 items-end ml-[18px]">
            {tools()}
          </View>
        ) : null}
      </View>
      {stacked() ? <View class="mt-1.5 items-center">{tools()}</View> : null}
      {!compact() ? (
        <View
          testID="playerFooter"
          class="flex-row items-center gap-4 mt-0.5 h-[15px]"
        >
          <Text class="line-clamp-1 shrink" style={small()}>
            {b().name || "听书"}
          </Text>
          {r.seconds() || r.sleep() === "本章结束后" ? (
            <Text style={small()}>
              {r.seconds() ? "定时剩余 " + elapsed() : "本章结束后暂停"}
            </Text>
          ) : r.message().startsWith("定时已到") ? (
            <Text style={small()}>{r.message()}</Text>
          ) : null}
          <View class="flex-1" />
          <Text style={small()}>
            本章 {Math.round(progress() * 100)}% · 全书 {total()}%
          </Text>
        </View>
      ) : null}
    </View>
  );
}
