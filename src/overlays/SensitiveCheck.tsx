import { interfaceFont } from "../ui/typography";
import { View, Text, Scroll, cleanup, computed, signal, windowSize } from "nsh";
import { Button, Input } from "nsh/base";
import {
  adjacentSensitive,
  scanSensitiveText,
  type SensitiveMatch,
  type SensitiveRange,
} from "../core/lexicon";
import { themes } from "../core/skin";
import type { ApplicationState } from "../state/application";
import { Lexicon } from "../settings/Lexicon";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";

const serif = { fontFamily: interfaceFont };
const row = "flex-row items-center";
const button =
  "h-7 px-2.5 items-center justify-center rounded disabled:opacity-40 hover:bg-[#91837424]" +
  feedback;
const ink = "text-[13px] text-[#302920] dark:text-[#f5eee0]";
const muted = "text-xs text-[#655c51] dark:text-[#cbc1b3]";
const rule = "border-[#96897738]";
export function SensitiveCheck(p: {
  app: ApplicationState;
  close: () => void;
}) {
  const { app } = p,
    { desk, session, closing } = app;
  const theme = () => themes[dark() ? "dark" : desk.prefs().paperTone];
  const chapter = computed(session.c),
    body = computed(() => session.c().body);
  const report = computed(() => {
    chapter();
    return scanSensitiveText(body(), desk.dictionary());
  });
  const selection = signal<{
    report: ReturnType<typeof report>;
    hit: SensitiveRange;
  } | null>(null);
  const hit = () =>
    selection()?.report === report() ? selection()!.hit : null;
  const manage = signal(false),
    notice = signal("");
  const blocked = () =>
    closing.composing() ||
    !session.ready() ||
    !!app.find.pending() ||
    !!app.find.busy();
  const next = (dir: 1 | -1, item?: SensitiveMatch) => {
    const current = report();
    if (blocked() || !closing.flush() || report() !== current) return;
    if (item && !current.matches.includes(item)) return;
    const from = hit(),
      start = item && from?.word !== item.word ? null : from;
    const found = adjacentSensitive(
      body(),
      item ? [item] : current.matches,
      start,
      dir,
    );
    if (
      !found ||
      !session.c().body.startsWith(found.word, found.start) ||
      !app.manuscript.locate(found.word, found.start)
    ) {
      notice.set("位置已变化，请重新检测本章");
      return;
    }
    notice.set("");
    selection.set({ report: current, hit: found });
  };
  function find() {
    if (blocked()) return;
    const target =
      hit() ?? adjacentSensitive(body(), report().matches, null, 1);
    if (target && app.find.showMatch(target.word, target.start)) p.close();
    else notice.set("位置已变化，请重新检测本章");
  }
  let composing = false;
  function setComposing(value: boolean) {
    composing = value;
    closing.composing.set(value);
  }
  cleanup(() => {
    if (composing) closing.composing.set(false);
  });
  function switchMode() {
    if (blocked()) return;
    notice.set("");
    manage.set(!manage());
  }
  const canLocate = () => !!report().total && !blocked();
  const width = () => Math.min(manage() ? 464 : 388, windowSize().width - 32);
  const context = computed(() => {
    const current = hit();
    if (!current) return "";
    const text = body();
    let a = Math.max(0, current.start - 10),
      b = Math.min(text.length, current.end + 10);
    if (a > 0 && /[\uDC00-\uDFFF]/.test(text[a])) a--;
    if (b < text.length && /[\uDC00-\uDFFF]/.test(text[b])) b++;
    return (
      "第 " +
      text.slice(0, current.start).split("\n").length +
      " 行 · " +
      (a ? "…" : "") +
      text.slice(a, current.start).replace(/\s+/g, " ") +
      "「" +
      current.word +
      "」" +
      text.slice(current.end, b).replace(/\s+/g, " ") +
      (b < text.length ? "…" : "")
    );
  });
  return (
    <View class="absolute inset-0">
      <Button
        class="absolute inset-0"
        accessibilityLabel="关闭敏感词检查"
        onPress={p.close}
      />
      <View
        testID="writingPopover"
        class={"absolute border rounded-lg shadow-lg " + rule}
        style={{
          bottom: 42,
          right: Math.min(62, windowSize().width - width() - 16),
          width: width(),
          backgroundColor: theme().surface,
        }}
      >
        <View class={row + " h-12 gap-2 px-4 border-b " + rule}>
          <Glyph name="shield" size={14} color={theme().accent} />
          <Text class={ink + " font-bold flex-1 text-[15px]"} style={serif}>
            {manage() ? "敏感词库" : "敏感词检查"}
          </Text>
          <Button
            class={button}
            testID="sensitiveManage"
            disabled={blocked()}
            onPress={switchMode}
          >
            <Text class={muted} style={serif}>
              {manage() ? "返回检测" : "管理词库"}
            </Text>
          </Button>
          <Button
            class={button + " bg-[#97846e15]"}
            disabled={closing.composing()}
            onPress={p.close}
          >
            <Text style={{ ...serif, fontSize: 13, color: theme().ink }}>
              完成
            </Text>
          </Button>
        </View>
        {manage() ? (
          <Scroll style={{ height: Math.min(586, windowSize().height - 112) }}>
            <View class="p-3">
              <Lexicon app={app} compact composing={setComposing} />
            </View>
          </Scroll>
        ) : (
          <View testID="sensitivePanel" class="px-4 pt-3 pb-3.5 gap-2.5">
            <View class={row + " gap-1"}>
              <Text
                class={ink + " flex-1 font-bold"}
                testID="sensitiveSummary"
                style={{
                  ...serif,
                  color: report().total
                    ? dark()
                      ? "#ffb49d"
                      : "#a43524"
                    : theme().ink,
                }}
              >
                {report().total
                  ? "本章 " +
                    report().total +
                    " 处 · " +
                    report().matches.length +
                    " 个词"
                  : "本章未命中"}
              </Text>
              <Button
                testID="sensitivePrevious"
                class={button}
                disabled={!canLocate()}
                onPress={() => next(-1)}
              >
                <Text class={ink} style={serif}>
                  上一处
                </Text>
              </Button>
              <Button
                testID="sensitiveNext"
                class={button}
                disabled={!canLocate()}
                onPress={() => next(1)}
              >
                <Text class={ink} style={serif}>
                  下一处
                </Text>
              </Button>
            </View>
            {report().total ? (
              <Scroll
                style={{ maxHeight: Math.min(220, windowSize().height - 354) }}
              >
                <View class="gap-1">
                  <Each of={report().matches} key={(item) => item.word}>
                    {(item) => (
                      <Button
                        class={
                          row +
                          " rounded gap-2 px-2 py-2 hover:bg-[#8a785416]" +
                          feedback
                        }
                        testID={"sensitiveHit-" + item().word}
                        disabled={blocked()}
                        selected={hit()?.word === item().word}
                        style={{
                          backgroundColor:
                            hit()?.word === item().word
                              ? theme().accent + "19"
                              : undefined,
                        }}
                        onPress={() => next(1, item())}
                      >
                        <Text
                          class={ink + " flex-1 line-clamp-1"}
                          style={serif}
                        >
                          {item().word +
                            " × " +
                            item().count +
                            " · 首见第 " +
                            item().line +
                            " 行"}
                        </Text>
                        <Text class={muted} style={serif}>
                          {item().typeLabel}
                        </Text>
                        <Glyph
                          name="right"
                          size={9}
                          color={theme().secondary}
                        />
                      </Button>
                    )}
                  </Each>
                </View>
              </Scroll>
            ) : null}
            <Text
              testID="sensitiveContext"
              class={muted + " leading-[18px] line-clamp-2"}
              style={serif}
            >
              {notice() ||
                context() ||
                (report().total
                  ? "点击词条定位，重复点击查看该词的下一处。"
                  : "检查使用本机词库，结果仅供校对参考。")}
            </Text>
            <View class={"gap-2 pt-3 border-t " + rule}>
              <Text class={muted} style={serif}>
                {desk.dictionary().quotedTerms
                  ? "自定义敏感词库 · 用英文双引号保留短语"
                  : "自定义敏感词库 · 以空格或逗号分隔"}
              </Text>
              <Input
                class={
                  "h-14 p-2 rounded border bg-[#fffefa] dark:bg-[#302d27] " +
                  rule
                }
                testID="writingTerms"
                multiline
                value={desk.prefs().terms}
                style={{ ...serif, color: theme().ink, fontSize: 14 }}
                onCompositionChange={(e) => setComposing(e.composing)}
                onChange={(e) => {
                  notice.set("");
                  desk.terms(e.value);
                }}
              />
            </View>
            <View class={row + " gap-2 justify-end"}>
              <Button
                testID="sensitiveFind"
                class={button + " h-8 border " + rule}
                disabled={!canLocate()}
                onPress={find}
              >
                <Text class={ink} style={serif}>
                  查找替换
                </Text>
              </Button>
              <Button
                testID="sensitiveRescan"
                class={button + " h-8 bg-[#79382d] hover:bg-[#63231a]"}
                disabled={blocked()}
                onPress={() => {
                  if (!closing.flush()) return;
                  notice.set("");
                  selection.set(null);
                  desk.check();
                }}
              >
                <Text class="text-[13px] text-white font-bold" style={serif}>
                  检测本章
                </Text>
              </Button>
            </View>
          </View>
        )}
      </View>
    </View>
  );
}
