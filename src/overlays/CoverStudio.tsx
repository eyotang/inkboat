import { interfaceFont } from "../ui/typography";
import {
  Canvas,
  Image,
  Text,
  View,
  signal,
  windowSize,
  createAnimatedValue,
} from "nsh";
import { Button } from "nsh/base";
import { Action, dark, feedback } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import { paintText } from "../state/coverRender";
import { moveLayer, sizeLabel } from "../core/cover";
import {
  Binding,
  GenerationFields,
  LayoutFields,
  heading,
  muted,
} from "./CoverFields";

type Props = { app: ApplicationState };
function Mockup(p: Props & { width: number; zoom: boolean }) {
  const m = p.app.cover,
    l = m.layout;
  const w = () => p.width,
    h = () => Math.round((w() * m.size()[1]) / m.size()[0]);
  const layers = () => m.composing() && (l().titleEnabled || l().authorEnabled);
  function drag(part: "title" | "author" | "resize") {
    const x = createAnimatedValue(0),
      y = createAnimatedValue(0);
    return {
      pan: { x, y },
      transform: [{ translateX: x }, { translateY: y }],
      end: (e: {
        cancelled: boolean;
        translation: { x: number; y: number };
      }) => {
        x.set(0);
        y.set(0);
        if (!e.cancelled)
          m.updateLayout(
            moveLayer(l(), part, e.translation.x / w(), e.translation.y / h()),
          );
      },
    };
  }
  const title = drag("title"),
    author = drag("author"),
    resize = drag("resize");
  return (
    <View
      style={{ width: w(), height: h() }}
      class="overflow-hidden rounded-lg border border-[#bba99377] bg-[#fffdf7] dark:bg-[#373129] shadow-lg items-center justify-center"
    >
      {m.art() ? (
        <Image
          class="absolute inset-0"
          testID="coverPreview"
          src={m.preview()}
          style={{ objectFit: "cover" }}
          onError={m.failed}
        />
      ) : layers() ? (
        <View class="absolute inset-0 bg-[#625c51]" />
      ) : (
        <View class="items-center gap-3">
          <Canvas
            style={{ width: 32, height: 28 }}
            draw={(cx) => {
              cx.strokeStyle = dark() ? "#c6bbaa" : "#998a78";
              cx.lineWidth = 1.6;
              cx.beginPath();
              cx.roundRect(2, 2, 28, 24, 4);
              cx.stroke();
              cx.beginPath();
              cx.arc(11, 10, 2.4, 0, Math.PI * 2);
              cx.stroke();
              cx.beginPath();
              cx.moveTo(3, 22);
              cx.lineTo(11, 16);
              cx.lineTo(15, 19);
              cx.lineTo(22, 12);
              cx.lineTo(29, 20);
              cx.stroke();
            }}
          />
          <Text class={muted}>
            {m.busy() ? "正在处理" : "生成后将在这里预览"}
          </Text>
        </View>
      )}
      {layers() ? (
        <Canvas
          class="absolute inset-0"
          draw={(cx, size) => {
            cx.save();
            cx.translate(title.pan.x, title.pan.y);
            paintText(cx, size.width, size.height, {
              ...l(),
              authorEnabled: false,
            });
            cx.restore();
            cx.translate(author.pan.x, author.pan.y);
            paintText(cx, size.width, size.height, {
              ...l(),
              titleEnabled: false,
            });
          }}
        />
      ) : null}
      {layers() && !p.zoom && l().titleEnabled ? (
        <View
          testID="coverTitleLayer"
          class="absolute border border-[#e9b993b0]"
          style={{
            transform: title.transform,
            left: w() * (l().titleX - l().boxWidth / 2),
            top: h() * (l().titleY - l().boxHeight / 2),
            width: w() * l().boxWidth,
            height: h() * l().boxHeight,
          }}
          pan={title.pan}
          onPanEnd={title.end}
        >
          <View
            testID="coverResize"
            class="absolute bottom-0 right-0 w-4 h-4 bg-[#af4e34] border border-white rounded-full"
            style={{ transform: resize.transform }}
            pan={resize.pan}
            onPanEnd={resize.end}
          />
        </View>
      ) : null}
      {layers() && !p.zoom && l().authorEnabled ? (
        <View
          testID="coverAuthorLayer"
          class="absolute border border-[#e9b993a0]"
          style={{
            transform: author.transform,
            width: w() * 0.55,
            height: 30,
            left: w() * (l().authorX - 0.275),
            top: h() * l().authorY - 15,
          }}
          pan={author.pan}
          onPanEnd={author.end}
        />
      ) : null}
    </View>
  );
}
function Stage(p: Props & { width: number }) {
  const { app } = p,
    m = app.cover;
  const history = signal(false),
    zoom = signal(false);
  const viewWidth = () =>
    Math.max(170, Math.min(p.width - 46, zoom() ? 480 : 244));
  return (
    <View
      class="gap-4 p-4 rounded-lg bg-[#ebe7dd88] dark:bg-[#27221f88]"
      style={{
        minHeight: Math.max(500, Math.min(658, windowSize().height - 156)),
      }}
    >
      <Canvas
        class="absolute inset-0"
        draw={(cx, s) => {
          cx.fillStyle = dark() ? "#c0b39d24" : "#86694e20";
          for (let i = 12; i < s.width; i += 24)
            for (let j = 12; j < s.height; j += 24) cx.fillRect(i, j, 1.5, 1.5);
        }}
      />
      <View class="flex-row items-center gap-2">
        <Text
          class={"rounded-full border border-[#ac9b8850] px-3 py-1 " + muted}
        >
          {m.composing() ? "排版预览" : "画面预览"}
        </Text>
        <View class="flex-1" />
        <Text class={muted}>{sizeLabel(m.size())}</Text>
        <Action compact label="选择封面" run={m.pick} disabled={m.busy()} />
      </View>
      <View class="flex-1 justify-center items-center py-4 gap-5">
        <Mockup app={app} width={viewWidth()} zoom={zoom()} />
        <Text class={"text-center " + muted}>
          {m.composing()
            ? m.layout().titleEnabled || m.layout().authorEnabled
              ? m.preview()
                ? "拖动封面上的文字可调整位置"
                : "可先排版，再选择或生成底图"
              : "当前为纯画面，未叠加标题或作者名"
            : "此处只预览 AI 生成的原图"}
        </Text>
      </View>
      <View class="flex-row gap-1.5 justify-center flex-wrap">
        {m.composing() ? (
          <Action compact label="恢复原图" run={m.reset} />
        ) : null}
        <Action
          compact
          label="历史"
          selected={history()}
          run={() => {
            history.set(!history());
            void m.history.load();
          }}
        />
        <Action
          compact
          label="下载"
          disabled={!m.preview() || m.busy()}
          run={() => void m.save(true)}
        />
        <Action
          compact
          label={zoom() ? "缩小预览" : "预览大图"}
          disabled={!m.preview()}
          run={() => zoom.set(!zoom())}
        />
        <Action
          compact
          label="应用封面"
          tone="primary"
          disabled={!m.composing() || !m.preview() || !m.target() || m.busy()}
          run={() => void m.save()}
        />
      </View>
      {m.preview() ? (
        <Action
          compact
          label="丢弃预览"
          run={() => {
            m.clear();
            zoom.set(false);
          }}
        />
      ) : null}
      {history() ? (
        <View class="gap-2 p-3 rounded-lg border border-[#ae937d69] bg-[#fffefa] dark:bg-[#312c27]">
          <View class="flex-row items-center gap-2">
            <Text class={"flex-1 " + heading}>
              封面记录 · 最近 {m.history.rows().length} 张
            </Text>
            <Action
              compact
              label="关闭封面记录"
              run={() => history.set(false)}
            />
          </View>
          {!m.history.rows().length ? (
            <Text class={muted}>暂无封面记录</Text>
          ) : null}
          {m.history.rows().map((item) => (
            <Button
              class={
                "flex-row gap-2 items-center p-2 rounded hover:bg-[#8c68441b]" +
                feedback
              }
              onPress={() => {
                m.restore(item);
                history.set(false);
              }}
            >
              <Image
                src={item.url}
                style={{ width: 42, height: 63, objectFit: "cover" }}
              />
              <View class="flex-1 gap-1">
                <Text class={"line-clamp-1 " + heading}>{item.title}</Text>
                <Text class={muted}>
                  {new Date(item.time).toLocaleString()}
                </Text>
              </View>
            </Button>
          ))}
        </View>
      ) : null}
      {m.history.notice() ? (
        <Text class={muted}>{m.history.notice()}</Text>
      ) : null}
    </View>
  );
}
export function CoverStudio(p: Props) {
  const { app } = p,
    m = app.cover;
  const width = signal(0);
  const split = () => width() >= 660;
  const sidebar = () => Math.min(460, Math.round(width() * 0.5));
  return (
    <View
      class="gap-3"
      onLayout={(e) => width.set(Math.round(e.bounds.size.width))}
    >
      <View class="flex-row gap-3 items-center">
        <Text
          class="font-bold text-lg text-[#382d23] dark:text-[#faf2e6]"
          style={{ fontFamily: interfaceFont }}
        >
          AI 封面工坊
        </Text>
        <View class="flex-1" />
        <Text
          class={"line-clamp-1 " + muted}
          style={{ maxWidth: Math.max(130, windowSize().width * 0.32) }}
        >
          {m.target()?.name || "不绑定书籍"}
        </Text>
      </View>
      <View
        class={
          split()
            ? "flex-row rounded-xl border border-[#97866855] overflow-hidden"
            : "gap-3"
        }
      >
        <View
          class="bg-[#fffefaeb] dark:bg-[#352f2af0] rounded-lg"
          style={{ width: split() ? sidebar() : undefined }}
        >
          <View class="flex-row border-b border-[#ad97825e]">
            {["AI 生图配置", "文字排版与应用"].map((label, i) => (
              <Button
                class={
                  "flex-1 h-12 items-center justify-center hover:bg-[#90765c12]" +
                  feedback
                }
                selected={m.composing() === !!i}
                onPress={() => {
                  m.change();
                  m.composing.set(!!i);
                }}
              >
                <Text
                  class={
                    m.composing() === !!i
                      ? "text-sm font-bold text-[#983b28] dark:text-[#ffbca2]"
                      : heading
                  }
                >
                  {label}
                </Text>
                {m.composing() === !!i ? (
                  <View class="absolute bottom-0 w-20 h-[3px] rounded bg-[#a4432f] dark:bg-[#ed9b7d]" />
                ) : null}
              </Button>
            ))}
          </View>
          <View class="gap-2 px-4 py-3">
            <Binding app={app} />
            {m.composing() ? (
              <LayoutFields app={app} />
            ) : (
              <GenerationFields app={app} />
            )}
            {m.message() ? (
              <Text class="text-sm text-[#90442e] dark:text-[#ffc7ad]">
                {m.message()}
              </Text>
            ) : null}
          </View>
        </View>
        <View
          style={{
            width: split() ? Math.max(1, width() - sidebar() - 2) : undefined,
          }}
        >
          <Stage
            app={app}
            width={Math.max(200, width() - (split() ? sidebar() + 2 : 0))}
          />
          {!split() && m.message() ? (
            <Text class={heading}>{m.message()}</Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}
