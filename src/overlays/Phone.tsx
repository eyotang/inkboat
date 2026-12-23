import { interfaceFont } from "../ui/typography";
import {
  Scroll,
  View,
  Text,
  computed,
  signal,
  effect,
  fontScale,
  type ScrollRef,
} from "nsh";
import { Button, Slider } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { chapterWords } from "../core/wordCount";
import { previewWidth } from "../core/writingPanels";
import { fontStep } from "../core/paperLayout";
import { themes, mix } from "../core/skin";
import { Glyph } from "../ui/Glyph";
import { dark, feedback } from "../ui/Action";
import { BookIcon } from "./BookArt";
import { PhoneStatus, screens, ScreenIcon, type Shape } from "./PhoneFrame";

type Props = { app: ApplicationState; docked?: boolean };
const serif = interfaceFont;
const tone = (app: ApplicationState) =>
  dark() ? "dark" : app.panes.prefs().paperTone;
const palette = (app: ApplicationState) => themes[tone(app)];
const selectedFill = {
  new: "#f1e3df",
  yellow: "#f0dccb",
  green: "#e2e8dd",
  dark: "#3a2922",
};

function Header(p: { app: ApplicationState; size: string }) {
  const theme = () => palette(p.app),
    hover = signal(false);
  return (
    <View
      testID="phoneHeader"
      class="h-[52px] pl-4 pr-2 flex-row items-center justify-between border-b"
      style={{
        borderColor: theme().divider,
        backgroundColor: theme().bar + "8c",
      }}
      onMouseEnter={() => hover.set(true)}
      onMouseLeave={() => hover.set(false)}
    >
      <View class="gap-[2px]">
        <Text
          style={{
            fontSize: 15,
            fontWeight: 600,
            fontFamily: serif,
            color: theme().ink,
          }}
        >
          预览
        </Text>
        <Text
          style={{ fontSize: 11, fontFamily: serif, color: theme().secondary }}
        >
          {p.size}
        </Text>
      </View>
      <View class="flex-row items-center">
        {hover() ? (
          <Button
            class={"size-7 items-center justify-center" + feedback}
            accessibilityLabel="独立预览"
            onPress={() =>
              p.app.panes.show("phone", () => <Phone app={p.app} />)
            }
          >
            <Text style={{ fontSize: 17, color: theme().secondary }}>↗</Text>
          </Button>
        ) : null}
        <Button
          class={"size-7 items-center justify-center" + feedback}
          accessibilityLabel="收起预览"
          testID="writingPanelClose"
          onPress={p.app.writingPanels.close}
        >
          <BookIcon icon="close" size={14} color={theme().secondary} />
        </Button>
      </View>
    </View>
  );
}

function Controls(p: {
  app: ApplicationState;
  size: string;
  width: number;
  compact: boolean;
  drag: (width: number | null) => void;
}) {
  const m = p.app.panes;
  const theme = () => palette(p.app);
  const label = () => ({
    fontSize: 12,
    fontFamily: serif,
    color: theme().secondary,
  });
  function chip(value: Shape | number) {
    const hover = signal(false);
    const active = () =>
      typeof value === "string" ? value === m.prefs().shape : value === p.width;
    const lit = () => active() || hover();
    const ink = () => (lit() ? theme().ink : theme().secondary);
    return (
      <Button
        class={
          "items-center justify-center flex-row flex-1 gap-[5px] rounded-md border" +
          feedback
        }
        testID={"phone-" + value}
        accessibilityLabel={String(value)}
        selected={active()}
        style={{
          height: typeof value === "string" ? 30 : 28,
          backgroundColor: lit() ? "transparent" : theme().input,
          backgroundImage: lit()
            ? "linear-gradient(90deg, " +
              selectedFill[tone(p.app)] +
              ", transparent)"
            : undefined,
          borderColor: lit() ? theme().accent : theme().inputBorder,
        }}
        onMouseEnter={() => hover.set(true)}
        onMouseLeave={() => hover.set(false)}
        onPress={() =>
          typeof value === "string" ? m.shape(value) : m.width(value)
        }
      >
        {typeof value === "string" && !p.compact ? (
          <ScreenIcon shape={value} color={ink()} />
        ) : null}
        <Text style={{ fontSize: 12, color: ink() }}>{value}</Text>
      </Button>
    );
  }
  return (
    <View
      testID="phoneControls"
      class="px-4 pt-[14px] pb-3 border-t"
      style={{
        borderColor: theme().divider,
        backgroundColor: theme().bar + "59",
      }}
    >
      <View class="flex-row items-center gap-2 mb-[14px]">
        <View class="w-[60px]">
          <Text style={label()}>屏幕形态</Text>
        </View>
        {chip("刘海屏")}
        {chip("灵动岛")}
        {chip("挖孔屏")}
      </View>
      <View
        testID="phoneSize"
        class="flex-row items-center justify-between mb-2"
        style={{ minHeight: 18.5 }}
      >
        <Text style={label()}>手机宽度</Text>
        <Text
          style={{
            fontFamily: serif,
            fontWeight: 600,
            fontSize: 13,
            color: theme().ink,
          }}
        >
          {p.size}
        </Text>
      </View>
      <Slider
        testID="phoneWidth"
        accessibilityLabel="手机宽度"
        min={320}
        max={430}
        step={5}
        value={p.width}
        trackClass="h-8 justify-center"
        indicatorClass="h-[6px] rounded-full"
        indicatorStyle={{ backgroundColor: theme().divider }}
        rangeClass="h-[6px] rounded-full"
        rangeStyle={{ backgroundColor: theme().accent }}
        thumbClass="w-5 h-5 bg-white rounded-full border-2"
        thumbStyle={{ borderColor: theme().accent }}
        onChange={(e) => {
          if (typeof e.value === "number") p.drag(previewWidth(e.value));
        }}
        onChangeEnd={(e) => {
          if (typeof e.value === "number") m.width(previewWidth(e.value));
          p.drag(null);
        }}
      />
      <View class="flex-row items-center gap-2 mt-[10px]">
        {[320, 375, 390, 430].map(chip)}
      </View>
    </View>
  );
}

// Text may ceil each paragraph to whole points. Keep the next baseline
// on the fractional line grid instead of accumulating rounding per paragraph.
function ReaderText(p: {
  app: ApplicationState;
  index?: number;
  text: string;
}) {
  const title = p.index === undefined;
  const prefs = p.app.panes.prefs;
  const size = () => (title ? 21 : prefs().fontSize);
  const leading = () => (title ? 21 * 1.35 : (size() * fontStep(prefs())) / 10);
  const measured = signal(0);
  function correction() {
    const line = leading(),
      height = measured();
    const delta = Math.round(height / line) * line - height;
    return Math.abs(delta) < 1 ? delta : 0;
  }
  // Only UI labels scale with the application, not the reading viewport.
  return (
    <Text
      testID={title ? "phoneTitle" : "phoneParagraph-" + p.index}
      onLayout={(e) => measured.set(e.bounds.size.height)}
      style={{
        fontFamily: p.app.fonts.family() || undefined,
        fontSize: size() / fontScale(),
        lineHeight: leading() / fontScale(),
        fontWeight: title || prefs().fontBold ? 700 : 400,
        textIndent: !title && prefs().firstLineIndent ? "2em" : 0,
        color: prefs().fontColor || palette(p.app).ink,
        marginBottom: (title ? 24 : 0) + correction(),
      }}
    >
      {p.text}
    </Text>
  );
}

export function Phone(p: Props) {
  const { app } = p,
    { b, c } = app.session,
    m = app.panes;
  const prefs = m.prefs,
    shape = () => prefs().shape as Shape;
  const theme = () => palette(app);
  const available = signal(520),
    height = signal(0),
    stack = signal(0),
    drag = signal<number | null>(null);
  const width = () => drag() ?? prefs().phoneWidth;
  const size = () => width() + "px / " + width() * 2 + "稿";
  // The original side panel clips the device when dragged narrower. Keep
  // the selected line width so resizing the sidebar cannot change the wraps.
  const display = () =>
    p.docked ? width() : Math.max(160, Math.min(available() - 36, width()));
  const screenHeight = () => Math.round((display() * 812) / 375);
  const readerHeight = () => screenHeight() - screens[shape()].status - 34;
  const progress = signal(0);
  const chapter = computed(c);
  const paragraphs = computed<{ text: string; index: number }[]>((last) =>
    c()
      .body.split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((text, index) =>
        last?.[index]?.text === text ? last[index] : { text, index },
      ),
  );
  const family = () => app.fonts.family() || undefined;
  // UI scaling changes labels, never the simulated phone's reading size.
  const points = (n: number) => n / fontScale();
  const small = () => ({
    fontSize: 11,
    fontFamily: serif,
    color: theme().secondary,
  });
  let scroll: ScrollRef | undefined;
  const synced = m.scroll.connect(p.docked ? "preview" : "standalone", (y) =>
    scroll?.scrollTo({ y, animated: false }),
  );
  effect(() => {
    chapter();
    progress.set(0);
    synced.reset();
  });
  return (
    <View class="flex-1">
      {p.docked ? <Header app={app} size={size()} /> : null}
      <Scroll
        class="flex-1"
        testID="phoneStage"
        scrollbar={false}
        onLayout={(e) => {
          available.set(e.bounds.size.width);
          height.set(e.bounds.size.height);
        }}
      >
        <View
          style={{
            paddingTop: 24 + Math.max(0, (height() - 56 - stack()) / 2),
            paddingBottom: 32,
          }}
        >
          <View onLayout={(e) => stack.set(e.bounds.size.height)}>
            <View
              class="items-center pt-[22px] pb-4"
              style={{
                backgroundColor: theme().bar + "59",
                backgroundImage:
                  "radial-gradient(circle at top, " +
                  theme().accent +
                  "14, transparent 34%)",
              }}
            >
              <View
                testID="phoneShell"
                class="p-[9px] rounded-[34px]"
                style={{
                  width: display() + 18,
                  height: screenHeight() + 18,
                  backgroundColor: dark() ? "#0f1116" : "#22242b",
                  boxShadow: dark()
                    ? "0px 18px 52px #00000080"
                    : "0px 18px 46px #00000038",
                }}
              >
                <View
                  testID="phoneScreen"
                  class="flex-1 overflow-hidden rounded-[27px]"
                  style={{
                    backgroundColor: mix(
                      theme().paper,
                      dark() ? "#0f1116" : "#ffffff",
                      dark() ? 0.16 : 0.14,
                    ),
                  }}
                >
                  <PhoneStatus shape={shape()} color={theme().secondary} />
                  <Scroll
                    class="flex-1"
                    testID="phoneReader"
                    scrollbar={false}
                    onLayout={(e) => synced.viewport(e.bounds.size.height)}
                    ref={(r) => {
                      scroll = r;
                    }}
                    onScroll={(e) =>
                      progress.set(Math.round(synced.changed(e) * 100))
                    }
                  >
                    <View
                      testID="phonePage"
                      class="pt-6 px-[26px] pb-[18px]"
                      onLayout={(e) => synced.content(e.bounds.size.height)}
                    >
                      {b().chapters.length ? (
                        <ReaderText
                          app={app}
                          text={c().title || "未命名章节"}
                        />
                      ) : null}
                      {paragraphs().length ? (
                        <View testID="phoneText" class="gap-[18px] mb-[18px]">
                          <Each of={paragraphs()} key={(item) => item.index}>
                            {(item) => (
                              <ReaderText
                                app={app}
                                index={item().index}
                                text={item().text}
                              />
                            )}
                          </Each>
                        </View>
                      ) : (
                        <View
                          testID="phoneEmpty"
                          class="items-center justify-center gap-[10px]"
                          style={{ height: Math.max(260, readerHeight() - 42) }}
                        >
                          <Glyph
                            name="note"
                            size={24}
                            color={theme().secondary}
                          />
                          <Text
                            testID="phoneText"
                            style={{
                              color: theme().secondary,
                              fontFamily: family(),
                              fontSize: points(13),
                            }}
                          >
                            {b().chapters.length
                              ? "当前章节暂无正文"
                              : "请选择章节开始预览"}
                          </Text>
                        </View>
                      )}
                    </View>
                  </Scroll>
                  <View
                    testID="phoneFooter"
                    class="h-[34px] flex-row items-center justify-between px-[18px] border-t"
                    style={{
                      borderColor: dark() ? "#ffffff14" : theme().ink + "14",
                    }}
                  >
                    <Text style={small()}>
                      {chapterWords(c(), prefs()).toLocaleString()} 字
                    </Text>
                    <Text testID="phoneProgress" style={small()}>
                      {progress()}%
                    </Text>
                  </View>
                </View>
              </View>
            </View>
            <Controls
              app={app}
              width={width()}
              size={size()}
              drag={(v) => drag.set(v)}
              compact={available() < 360 * fontScale()}
            />
          </View>
        </View>
      </Scroll>
    </View>
  );
}
