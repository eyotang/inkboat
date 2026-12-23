import { interfaceFont } from "../ui/typography";
import { chapterCounts, wordCountLabel } from "../core/wordCount";
import { directoryWidth } from "./Directory";
import { Canvas, View, Text, computed, fontScale, windowSize } from "nsh";
import { Button, Tooltip } from "nsh/base";
import { launch } from "../state/commands";
import { dark, feedback } from "../ui/Action";
import { expandedDesk, type ToolbarProps } from "./Toolbar";
import { colors } from "./Skin";
import { Glyph } from "../ui/Glyph";
import { writingAnchor } from "./WritingStyle";
import { InlineListen } from "./InlineListen";
import { formatWords } from "../core/writingPlan";

export function StatusBar(
  p: ToolbarProps & { words: string; chapterWords: number },
) {
  const app = p.app,
    { session, navigation, desk } = app;
  const progress = app.writingPlan.progress;
  const full = () =>
    expandedDesk() &&
    !navigation.panel() &&
    !navigation.richVisible() &&
    !desk.focus();
  const available = () =>
    windowSize().width -
    (p.sideWidth?.() ?? 0) -
    48 -
    (navigation.visible() ? directoryWidth(app) : 0);
  const controlScale = () => Math.max(1, fontScale());
  const small = () =>
    (!!p.sideWidth?.() || controlScale() > 1) &&
    available() < 700 * controlScale();
  const risk = computed(() =>
    desk.sensitive().total ? desk.sensitive().total + " 处" : "正常",
  );
  const detail = computed(() =>
    desk
      .sensitive()
      .matches.map((m) => m.word + " · " + m.typeLabel + " · " + m.count + "次")
      .join("；"),
  );
  const automatic = () => app.copilot.enabled() || app.completion.enabled();
  const completion = () =>
    app.continuation.busy() || app.copilot.message() === "正在续写"
      ? "AI思考中..."
      : automatic()
        ? "AI 助手已开"
        : "AI 助手已关";
  const plan = () =>
    "计划：剩 " +
    (!progress().available
      ? "—"
      : !progress().target
        ? "未设置"
        : formatWords(progress().remaining) + " 字");
  const roomy = () => full() && available() >= 860 * controlScale();
  const saveColor = () => (dark() ? "#eeb878" : "#a36b24");
  const localOnly = () => full() && session.status() === "已保存";
  const pill =
    "h-[22px] rounded-full border border-[#9e92884a] bg-[#9d93830c] flex-row items-center px-2 gap-1 hover:bg-[#9e92881e]" +
    feedback;
  const style = () => ({
    color: colors(app).secondary,
    fontSize: 12,
    fontFamily: interfaceFont,
  });
  return (
    <View
      testID="writingStatus"
      class="flex-row h-8 items-center border-t border-[#988e7e40] px-2.5 gap-2"
      style={{
        backgroundColor: colors(app).status,
        borderColor: colors(app).divider,
        paddingHorizontal: small() ? 3 : roomy() ? 16 : 10,
        gap: small() ? 1 : 8,
      }}
    >
      {!expandedDesk() || desk.focus() ? (
        <Text style={style()}>{p.words}</Text>
      ) : null}
      {!session.failed() && small() ? (
        <View class="pl-1" role="status" accessibilityLabel={session.status()}>
          <Glyph name="hardDrive" size={12} color={saveColor()} />
        </View>
      ) : null}
      {!session.failed() && !small() ? (
        <View
          class="flex-row gap-1 items-center"
          role="status"
          accessibilityLabel={localOnly() ? session.status() : undefined}
        >
          {expandedDesk() ? (
            <Glyph name="hardDrive" size={12} color={saveColor()} />
          ) : null}
          <Text
            style={{
              ...style(),
              color:
                full() && session.status() === "已保存"
                  ? saveColor()
                  : colors(app).secondary,
              numberOfLines: 1,
              maxWidth: full() ? 114 : windowSize().width * 0.36,
            }}
          >
            {localOnly() ? "本地保存" : session.status()}
          </Text>
        </View>
      ) : null}
      <View class="flex-1" />
      {full() ? (
        <View
          class="flex-row items-center"
          testID="writingStatusRight"
          style={{ gap: small() ? 3 : roomy() ? 10 : 7, top: -1 }}
        >
          <Button
            class={pill}
            accessibilityLabel="本地保存"
            style={{
              height: Math.max(24, Math.ceil(18 * controlScale())),
              gap: 6,
              width: roomy() ? 88 * controlScale() : undefined,
              justifyContent: "center",
            }}
            disabled={!app.manuscript.canSave()}
            onPress={app.manuscript.save}
          >
            <Glyph name="sync" size={12} />
            {small() ? null : (
              <Text style={{ fontSize: 12, color: colors(app).secondary }}>
                本地保存
              </Text>
            )}
          </Button>
          <Button
            ref={(ref) => writingAnchor(app, "AI 补全设置", ref)}
            testID="completionStatus"
            accessibilityLabel={completion()}
            selected={automatic()}
            class={pill}
            style={{
              height: Math.max(22, Math.ceil(18 * controlScale())),
              paddingHorizontal: small() ? 5 : 12,
              gap: 6,
              backgroundColor: colors(app).surface,
              borderColor: automatic() ? colors(app).accent : "#9e92884a",
              width: small() ? 42 : (roomy() ? 123 : 113) * controlScale(),
            }}
            disabled={app.closing.composing() || app.workflow.actionLocked()}
            onPress={() => {
              if (app.closing.flush()) p.menu.set("AI 补全设置");
            }}
          >
            <Glyph
              name="wand"
              size={12}
              color={automatic() ? colors(app).ink : colors(app).secondary}
            />
            {small() ? null : (
              <Text
                class="flex-1"
                style={{
                  fontSize: 12,
                  color: automatic() ? colors(app).ink : colors(app).secondary,
                  numberOfLines: 1,
                }}
              >
                {completion()}
              </Text>
            )}
            <Canvas
              style={{ width: 8, height: 6 }}
              draw={(cx) => {
                cx.strokeStyle = colors(app).secondary;
                cx.lineWidth = 1.3;
                cx.beginPath();
                cx.moveTo(0.5, 4.5);
                cx.lineTo(4, 1);
                cx.lineTo(7.5, 4.5);
                cx.stroke();
              }}
            />
          </Button>
          <InlineListen app={app} />
          <Button
            class={pill}
            testID="writingPlanEntry"
            accessibilityLabel={plan()}
            selected={app.writingPlan.visible()}
            disabled={app.closing.composing()}
            style={{
              height: 28,
              gap: 8,
              paddingLeft: roomy() ? 10 : 6,
              paddingRight: roomy() ? 14 : 6,
              justifyContent: "center",
              width:
                roomy() && progress().available && progress().target
                  ? (119 + formatWords(progress().remaining).length * 6) *
                    controlScale()
                  : undefined,
            }}
            onPress={() => {
              if (app.closing.flush()) app.writingPlan.toggle();
            }}
          >
            <Canvas
              testID="dailyProgress"
              style={{ width: 18, height: 18 }}
              draw={(cx) => {
                cx.strokeStyle = colors(app).secondary + "70";
                cx.lineWidth = 1.5;
                cx.beginPath();
                cx.arc(9, 9, 7, 0, 2 * Math.PI);
                cx.stroke();
                if (!progress().percent) return;
                cx.strokeStyle = colors(app).accent;
                cx.lineWidth = 2;
                cx.beginPath();
                cx.arc(
                  9,
                  9,
                  7,
                  -Math.PI / 2,
                  (progress().percent / 50 - 0.5) * Math.PI,
                );
                cx.stroke();
              }}
            />
            {small() ? null : progress().available && progress().target ? (
              <View class="flex-row items-center gap-1">
                <Text style={style()}>计划：剩</Text>
                <Text
                  style={{
                    fontSize: 12,
                    color: colors(app).ink,
                    fontWeight: "bold",
                  }}
                >
                  {formatWords(progress().remaining)} 字
                </Text>
              </View>
            ) : (
              <Text style={style()}>{plan()}</Text>
            )}
          </Button>
          <View class="h-3.5 w-px bg-[#9e92884a]" />
          <Button
            class={
              "flex-row items-center gap-1 h-[22px] hover:bg-[#9e92881e]" +
              feedback
            }
            testID="sensitiveStatus"
            style={{ minWidth: roomy() ? 83 : undefined }}
            accessibilityLabel="敏感词"
            tooltip={
              <Tooltip class="rounded bg-[#423c34] px-2 py-1 max-w-[348px]">
                <Text class="text-xs text-white line-clamp-8">
                  {detail() || "敏感词：" + risk()}
                </Text>
              </Tooltip>
            }
            onPress={() => {
              if (app.find.pending() || app.find.busy() || !app.closing.flush())
                return;
              if (app.find.visible()) app.find.close();
              desk.check();
              p.menu.set("敏感词");
            }}
          >
            <Glyph name="shield" size={12} color={colors(app).secondary} />
            <Text
              class={small() ? "hidden" : ""}
              testID="sensitiveCount"
              style={style()}
            >
              敏感词:{" "}
              <Text
                style={{
                  color: !detail()
                    ? colors(app).secondary
                    : colors(app).danger.fill,
                  fontWeight: detail() ? 700 : 400,
                }}
              >
                {risk()}
              </Text>
            </Text>
          </Button>
          <View class="h-3.5 w-px bg-[#9e92884a]" />
          <Button
            testID="statusWordCount"
            style={{
              minWidth: roomy()
                ? 45.5 + 5.6 * String(p.chapterWords).length
                : undefined,
            }}
            class={
              "flex-row gap-1 items-center h-[22px] hover:bg-[#9e92881e]" +
              feedback
            }
            accessibilityLabel={
              "本章" +
              (desk.prefs().wordCountMode === "all" && desk.prefs().spaces
                ? "含空白"
                : wordCountLabel(desk.prefs().wordCountMode)) +
              "：" +
              p.chapterWords
            }
            tooltip={
              <Tooltip class="rounded bg-[#423c34] px-2 py-1">
                <Text class="text-xs text-white">
                  含标点：{chapterCounts(session.c()).wordCount} 字
                </Text>
                <Text class="text-xs text-white">
                  不含标点：{chapterCounts(session.c()).textWordCount} 字
                </Text>
              </Tooltip>
            }
            onPress={() => {
              if (app.closing.flush()) launch(app, "码字统计");
            }}
          >
            <Glyph name="alignLeft" size={11} />
            <Text testID="statusChapterCount" style={style()}>
              本章: {p.chapterWords}
            </Text>
          </Button>
        </View>
      ) : null}
    </View>
  );
}
