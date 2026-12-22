import {
  View,
  Text,
  Scroll,
  computed,
  effect,
  signal,
  fontScale,
  windowSize,
  type ScrollRef,
} from "nsh";
import { Button } from "nsh/base";
import { feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { colors, serif, tiny, type ListenProps } from "./ListenControls";
import { listenLayout } from "../core/listenLayout";

function NoticeButton(
  p: ListenProps & { label: string; run: () => void; primary?: boolean },
) {
  const tone = () => colors(p.app);
  return (
    <Button
      class={
        "px-5 h-[38px] items-center justify-center rounded-md border hover:opacity-80" +
        feedback
      }
      style={{
        borderColor: p.primary ? tone().accent : tone().ink + "35",
        backgroundColor: p.primary ? tone().accent : tone().surface,
      }}
      onPress={p.run}
    >
      <Text
        style={{
          ...serif,
          fontSize: 13,
          color: p.primary ? "#ffffff" : tone().ink,
        }}
      >
        {p.label}
      </Text>
    </Button>
  );
}
function Message(p: ListenProps & { chapters: () => void }) {
  const app = p.app,
    r = app.reading,
    tone = () => colors(app);
  const noBook = () => !app.session.b().chapters.length;
  const stopped = () => r.message().includes("连续多章");
  return (
    <View class="flex-1 items-center justify-center">
      <View
        testID="listenNotice"
        class="items-center gap-2 py-[31px] px-6 border rounded-xl"
        style={{
          width: Math.min(420, windowSize().width - 36),
          backgroundColor: tone().surface + "dc",
          borderColor: tone().ink + "1f",
          boxShadow: "0px 14px 40px #241f1b13",
        }}
      >
        <Glyph
          name={r.failed() ? "triangleExclamation" : "fileLines"}
          size={26}
          color={tone().accent}
        />
        <Text
          class="font-bold"
          style={{ ...serif, fontSize: 18, lineHeight: 25, color: tone().ink }}
        >
          {r.failed()
            ? "这一章暂时听不了"
            : noBook()
              ? "这本书还没有章节"
              : stopped()
                ? "已暂停自动播放"
                : "这一章还没有正文"}
        </Text>
        <Text
          class="text-center"
          style={{
            ...serif,
            fontSize: 12,
            lineHeight: 20.4,
            color: tone().secondary,
          }}
        >
          {r.failed() || stopped()
            ? r.message()
            : noBook()
              ? "先创建章节并写入正文，再回来听书。"
              : r.hasNext()
                ? "写完再来听，或者先听下一章。"
                : "写完这一章后再来听。"}
        </Text>
        <View class="flex-row items-center gap-2 mt-3">
          {r.failed() ? (
            <NoticeButton
              app={app}
              primary
              label="重试"
              run={() => r.toggle()}
            />
          ) : r.hasNext() ? (
            <NoticeButton
              app={app}
              primary
              label="下一章"
              run={() => r.select(r.chapterIndex() + 1)}
            />
          ) : null}
          <NoticeButton
            app={app}
            label={r.failed() ? "换一章" : "打开目录"}
            run={p.chapters}
          />
        </View>
      </View>
    </View>
  );
}
export function Transcript(p: ListenProps & { chapters: () => void }) {
  const { app } = p,
    r = app.reading,
    tone = () => colors(app);
  const width = () =>
    Math.min(760, windowSize().width - Math.max(40, windowSize().width * 0.1));
  const pad = () => Math.min(56, Math.max(22, windowSize().width * 0.04));
  const size = () => Math.max(18, Math.min(22, windowSize().width * 0.0155));
  const titleSize = () => Math.min(34, Math.max(24, windowSize().width * 0.03));
  const titleHeight = () => 1.35 * titleSize() * fontScale();
  const bodyTop = () =>
    pad() + 16.5 * fontScale() + 4 + titleHeight() + 19 + 26;
  const layout = computed(() =>
    listenLayout(r.chapter().body, r.starts(), width(), size() * fontScale()),
  );
  let scroll: ScrollRef | undefined;
  const offset = signal(0),
    height = signal(0);
  const rows = computed(() => {
    const all = layout().rows;
    if (all.length < 200) return all;
    const min = offset() - bodyTop() - windowSize().height;
    let lo = 0,
      hi = all.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (all[mid].top < min) lo = mid + 1;
      else hi = mid;
    }
    return all.slice(
      lo,
      lo +
        Math.ceil((3 * windowSize().height) / (size() * fontScale() * 2)) +
        2,
    );
  });
  const heading = () => r.heading() && r.cursor() === 0;
  const start = (i: number) => r.seek(i + Number(r.heading()), true);
  let visibleChapter: number | undefined;
  effect(() => {
    const h = height(),
      index = r.cursor(),
      current = r.chapterIndex(),
      point = layout().positions[r.index()] ?? 0;
    const top =
      index === 0
        ? 0
        : Math.max(0, bodyTop() + point + size() * fontScale() - h / 2);
    if (!h) return;
    const timer = setTimeout(() => {
      // 切章先展示章首，即使从下一章退回末句。同章跳句和恢复断点才跟随。
      const changed =
        visibleChapter !== undefined && visibleChapter !== current;
      visibleChapter = current;
      scroll?.scrollTo({ y: changed ? 0 : top, animated: false });
    }, 16);
    return () => clearTimeout(timer);
  });
  const active = (i: number) => !heading() && i === r.index();
  const highlight = (on: boolean, header = false) =>
    on
      ? {
          backgroundColor: tone().accent + (header ? "24" : "29"),
          boxShadow: "inset 3px 0px 0px " + tone().accent,
        }
      : {};
  return (
    <View class="flex-1">
      {!r.total() || r.failed() ? (
        <Message app={app} chapters={p.chapters} />
      ) : (
        <Scroll
          testID="listenTranscript"
          class="flex-1"
          ref={(ref) => {
            scroll = ref;
          }}
          onLayout={(e) => height.set(e.bounds.size.height)}
          onScroll={(e) => {
            if (layout().rows.length >= 200) offset.set(e.offset.y);
          }}
        >
          <View
            testID="transcriptInner"
            class="self-center"
            style={{
              width: width(),
              marginTop: pad(),
              marginBottom: 128 + size() * fontScale() * 1.15,
            }}
          >
            <View
              testID="transcriptHeader"
              class="border-b pb-[18px] gap-1 mb-[26px]"
              style={{ borderColor: tone().ink + "1f" }}
            >
              <Text
                testID="transcriptEyebrow"
                style={{
                  ...serif,
                  fontSize: 12,
                  lineHeight: 16,
                  letterSpacing: 2.16,
                  color: tone().accent,
                }}
              >
                {r.finished() && r.hasNext()
                  ? "本章已听完 · 播放将继续下一章"
                  : r.playing()
                    ? r.cloud.loading()
                      ? "语音合成中"
                      : r.waiting()
                        ? "准备下一章"
                        : "正在朗读"
                    : "已暂停 · 点击句子可从那里继续"}
              </Text>
              <Button
                testID="listenHeading"
                accessibilityLabel="从头朗读本章"
                class={"rounded hover:bg-[#a5826714]" + feedback}
                style={{
                  ...highlight(heading(), true),
                  minHeight: titleHeight(),
                }}
                selected={heading()}
                onPress={() => r.seek(0, true)}
              >
                <Text
                  class="font-semibold"
                  style={{
                    ...serif,
                    fontSize: titleSize(),
                    letterSpacing: 0.02 * titleSize(),
                    lineHeight: titleSize() * 1.35,
                    color: tone().ink,
                  }}
                >
                  {r.chapter().title || "未命名章节"}
                </Text>
              </Button>
            </View>
            <View testID="listenBody" style={{ height: layout().height }}>
              {rows().map((row) => (
                <View
                  class="absolute flex-row items-center left-0 right-0"
                  style={{
                    top: row.top,
                    paddingLeft: row.indent,
                    height: size() * 2 * fontScale(),
                  }}
                >
                  {row.pieces.map((piece) => (
                    <Button
                      testID={
                        piece.first ? "listenSentence" + piece.index : undefined
                      }
                      class={
                        "rounded px-px justify-center hover:bg-[#a582671c]" +
                        feedback
                      }
                      selected={active(piece.index)}
                      onPress={() => start(piece.index)}
                      style={{
                        ...highlight(active(piece.index)),
                        height: (size() + 8) * fontScale(),
                      }}
                    >
                      <Text
                        style={{
                          ...serif,
                          fontSize: size(),
                          color:
                            tone().ink + (r.index() > piece.index ? "9e" : ""),
                        }}
                      >
                        {piece.text}
                      </Text>
                    </Button>
                  ))}
                </View>
              ))}
            </View>
          </View>
        </Scroll>
      )}
      {r.finished() && !r.playing() && !r.failed() ? (
        <View
          class="absolute self-center flex-row gap-3 items-center border rounded-lg py-3 px-3.5"
          style={{
            bottom: tiny() ? 22 : 132,
            backgroundColor: tone().surface,
            borderColor: tone().accent + "40",
            boxShadow: "0px 14px 40px #00000020",
          }}
        >
          <Glyph
            name={r.hasNext() ? "check" : "featherPointed"}
            color={tone().accent}
          />
          <View class="gap-0.5">
            <Text
              class="font-bold"
              style={{ ...serif, fontSize: 13, color: tone().ink }}
            >
              {r.hasNext() ? "本章听完" : "全书听完"}
            </Text>
            {!tiny() ? (
              <Text style={{ ...serif, fontSize: 11, color: tone().secondary }}>
                {r.hasNext()
                  ? "点击继续，将从下一章开头播放。"
                  : "已到最后一章的最后一句。"}
              </Text>
            ) : null}
          </View>
          <NoticeButton
            app={app}
            label={r.hasNext() ? "继续下一章" : "重听第一章"}
            run={r.toggle}
          />
        </View>
      ) : null}
    </View>
  );
}
