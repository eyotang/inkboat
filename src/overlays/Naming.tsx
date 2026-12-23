import { interfaceFont } from "../ui/typography";
import {
  Clipboard,
  effect,
  keymap,
  Scroll,
  signal,
  Text,
  View,
  windowSize,
} from "nsh";
import { Button, Tooltip } from "nsh/base";
import { categories, nameCategories } from "../core/naming";
import { themes } from "../core/skin";
import type { ApplicationState } from "../state/application";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import {
  NamingConditions,
  NamingSettings,
  type NamingProps,
} from "./NamingForms";

const hover =
  "items-center justify-center rounded hover:bg-[#8a77551c]" + feedback;
function Categories(p: NamingProps & { row: boolean }) {
  const { m, tone } = p;
  return (
    <View
      class={
        p.row ? "flex-row h-10" : "w-20 pt-2.5 border-r border-[#92857033]"
      }
    >
      {nameCategories.map((id) => (
        <Button
          testID={"naming-category-" + id}
          class={
            (p.row ? "flex-1" : "h-12") +
            " items-center justify-center hover:bg-[#9285701f]" +
            feedback
          }
          disabled={m.composing()}
          selected={m.category() === id}
          style={{
            backgroundColor: m.category() === id ? tone().paper : undefined,
          }}
          onPress={() => m.select(id)}
        >
          {m.category() === id ? (
            <View
              class={
                p.row
                  ? "absolute bottom-0 h-[3px] w-6 rounded"
                  : "absolute left-0 h-6 w-[3px] rounded"
              }
              style={{ backgroundColor: tone().ink }}
            />
          ) : null}
          <Text
            style={{
              fontSize: 14,
              color: m.category() === id ? tone().ink : tone().secondary,
              fontWeight: m.category() === id ? 700 : 400,
            }}
          >
            {categories[id].label}
          </Text>
        </Button>
      ))}
    </View>
  );
}

function Results(p: NamingProps & { width: number }) {
  const { m, tone, app } = p;
  const columns = () => (p.width >= 360 ? 3 : 2);
  const gap = () => (p.width >= 360 ? 20 : 10);
  const pad = () => (p.width >= 360 ? 30 : 12);
  const cellWidth = () =>
    Math.floor((p.width - pad() * 2 - (columns() - 1) * gap()) / columns());
  async function copy(name: string) {
    const owner = app.session.b(),
      id = m.category();
    let note = "复制失败，请重试";
    try {
      const result = await Clipboard.writeText(name);
      if (result !== "failed")
        note = result === "written" ? "已复制：" + name : "已请求复制";
    } catch {}
    if (m.visible() && owner === app.session.b() && id === m.category())
      m.message.set(note);
  }
  return (
    <View
      class="flex-1"
      testID="namingResults"
      style={{ backgroundColor: tone().surface }}
    >
      <View
        class="absolute top-5 right-5"
        style={{
          opacity: 0.05,
          transform: [{ rotate: "-15deg" }],
          pointerEvents: "none",
        }}
      >
        <Glyph name="stamp" size={80} color={tone().ink} />
      </View>
      {m.results().length ? (
        <Scroll class="flex-1">
          <View
            class="flex-row flex-wrap"
            style={{ padding: pad(), gap: gap() }}
          >
            {m.results().map((name, index) => (
              <View
                class="group h-[60px] rounded-lg hover:bg-[#988e7e20]"
                style={{ width: cellWidth() }}
              >
                <Button
                  testID={"naming-insert-" + index}
                  accessibilityLabel={"插入" + name}
                  class={"flex-1 items-center justify-center" + feedback}
                  disabled={app.closing.composing() || app.session.failed()}
                  tooltip={
                    <Tooltip>
                      <Text>点击插入正文</Text>
                    </Tooltip>
                  }
                  onPress={() => m.insert(name)}
                >
                  <Text
                    class="line-clamp-2"
                    style={{
                      color: tone().ink,
                      fontSize: 18,
                      fontWeight: 500,
                      fontFamily: app.fonts.family() || "STKaiti",
                      letterSpacing: 2,
                      textAlign: "center",
                    }}
                  >
                    {name}
                  </Text>
                </Button>
                <Button
                  testID={"naming-copy-" + index}
                  accessibilityLabel={"复制" + name}
                  class={"absolute top-0 right-0 w-5 h-5 " + hover}
                  tooltip={
                    <Tooltip>
                      <Text>复制</Text>
                    </Tooltip>
                  }
                  onPress={() => void copy(name)}
                >
                  <Glyph name="copy" size={12} color={tone().secondary} />
                </Button>
              </View>
            ))}
          </View>
        </Scroll>
      ) : (
        <View
          class="flex-1 items-center justify-center gap-4"
          style={{ opacity: 0.3 }}
        >
          <Glyph name="paperPlane" size={48} color={tone().secondary} />
          <Text class="text-base" style={{ color: tone().secondary }}>
            {m.loading() === m.category() ? "生成中..." : "点击生成获取灵感"}
          </Text>
        </View>
      )}
    </View>
  );
}

export function Naming(p: { app: ApplicationState }) {
  const { app } = p,
    m = app.naming;
  const tone = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const props = { app, m, tone };
  const width = () => Math.min(800, windowSize().width - 24);
  const height = () => Math.min(607, Math.floor(windowSize().height * 0.95));
  const row = () => width() < 690;
  const narrow = () => width() < 568;
  const formWidth = () =>
    narrow()
      ? width() - 2
      : row()
        ? Math.min(320, Math.floor(width() / 2))
        : 320;
  const resultWidth = () =>
    width() - 2 - (narrow() ? 0 : formWidth() + (row() ? 0 : 80));
  const page = signal<"条件" | "结果">("条件");
  const origin = signal<{ x: number; y: number } | null>(null);
  const place = () => ({
    left: Math.min(
      windowSize().width - width(),
      Math.max(
        0,
        origin()?.x ?? Math.round((windowSize().width - width()) / 2),
      ),
    ),
    top: Math.min(
      windowSize().height - height(),
      Math.max(
        0,
        origin()?.y ?? Math.round((windowSize().height - height()) / 2),
      ),
    ),
  });
  let start: ReturnType<typeof place> | undefined;
  let grab = { x: 0, y: 0 };
  effect(() => {
    if (app.remote.pending()) return;
    return keymap.bind(
      {
        escape: () => {
          if (m.settings()) m.dismiss();
          else m.close();
        },
      },
      { when: "always", overFocused: true },
    );
  });
  effect(() => {
    if (narrow()) page.set(m.results().length ? "结果" : "条件");
  });
  return (
    <View
      class="absolute overflow-hidden rounded-lg shadow-xl border border-[#91816840]"
      testID="namingPanel"
      style={{
        ...place(),
        width: width(),
        height: height(),
        backgroundColor: tone().surface,
      }}
    >
      <View class="flex-row items-center px-[14px] h-[45px] gap-2 border-b border-[#92857033]">
        <View
          class="flex-1 flex-row items-center gap-3 h-full"
          testID="namingDrag"
          style={{ cursor: "move" }}
          onPanStart={(e) => {
            start = place();
            grab = { x: e.origin.x - start.left, y: e.origin.y - start.top };
          }}
          onMouseMove={(e) => {
            if (start && e.pressedButton === "left")
              origin.set({
                x: e.pagePosition.x - grab.x,
                y: e.pagePosition.y - grab.y,
              });
          }}
          onPanEnd={(e) => {
            if (start)
              origin.set({
                x: start.left + (e.cancelled ? 0 : e.translation.x),
                y: start.top + (e.cancelled ? 0 : e.translation.y),
              });
            start = undefined;
          }}
        >
          <View
            class="w-1 h-4 rounded-full"
            style={{ backgroundColor: tone().accent }}
          />
          <Text
            style={{
              fontFamily: interfaceFont,
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: 1.8,
              color: tone().ink,
            }}
          >
            快速取名
          </Text>
        </View>
        {narrow() && !m.settings()
          ? (["条件", "结果"] as const).map((key) => (
              <Button
                class={hover + " h-7 px-1"}
                selected={page() === key}
                disabled={m.composing()}
                onPress={() => page.set(key)}
              >
                <Text
                  style={{
                    fontSize: 13,
                    color: page() === key ? tone().ink : tone().secondary,
                  }}
                >
                  {key}
                </Text>
              </Button>
            ))
          : null}
        <Button
          testID="namingSettings"
          accessibilityLabel="取名设置"
          class={hover + " w-6 h-6"}
          tooltip={
            <Tooltip>
              <Text>取名模型、提示词和温度</Text>
            </Tooltip>
          }
          disabled={m.busy() || app.closing.composing()}
          selected={m.settings()}
          onPress={() => (m.settings() ? m.dismiss() : m.configure())}
        >
          <Glyph name="gear" size={13} color={tone().secondary} />
        </Button>
        <Button
          testID="namingClose"
          accessibilityLabel="关闭取名器"
          class={hover + " w-6 h-6"}
          disabled={app.closing.composing()}
          onPress={m.close}
        >
          <Glyph name="close" size={12} color={tone().secondary} />
        </Button>
      </View>
      {row() && !(narrow() && m.settings()) ? (
        <Categories {...props} row />
      ) : null}
      <View class="flex-1 flex-row" style={{ backgroundColor: tone().paper }}>
        {narrow() && (page() === "结果" || m.settings()) ? null : (
          <View
            class="flex-row border-r border-[#92857033]"
            style={{ width: formWidth() + (row() ? 0 : 80) }}
          >
            {row() ? null : <Categories {...props} row={false} />}
            <NamingConditions {...props} />
          </View>
        )}
        {narrow() && page() === "条件" && !m.settings() ? null : (
          <View class="flex-1" style={{ backgroundColor: tone().surface }}>
            {m.settings() ? (
              <NamingSettings {...props} />
            ) : (
              <Results {...props} width={resultWidth()} />
            )}
            {m.message() ? (
              <Text
                class="line-clamp-2 text-xs px-4 py-2"
                style={{ color: tone().secondary }}
              >
                {m.message()}
              </Text>
            ) : null}
          </View>
        )}
      </View>
      {narrow() && page() === "条件" && !m.settings() && m.message() ? (
        <Text
          class="line-clamp-2 text-xs px-4 py-2"
          style={{ color: tone().secondary }}
        >
          {m.message()}
        </Text>
      ) : null}
    </View>
  );
}
