import { Canvas, Scroll, Text, View, signal, windowSize } from "nsh";
import {
  Button,
  ColorPicker,
  ColorSlider,
  ColorArea,
  ColorField,
  ColorSwatch,
  Slider,
  Tooltip,
} from "nsh/base";
import type { ApplicationState } from "../state/application";
import { fontStep, type FontDimension } from "../core/paperLayout";
import { feedback, dark } from "../ui/Action";
import { colors } from "./Skin";
import { RulerStyle } from "./Paper";

const control =
  "items-center justify-center border rounded-md h-8 hover:opacity-80" +
  feedback;
const rule = "border-t border-[#998e783b]";
const thumb =
  "size-3.5 border-2 border-white rounded-full focus-visible:ring-2";

function FontColor(p: { app: ApplicationState; close: () => void }) {
  const { desk } = p.app;
  const theme = () => colors(p.app);
  const selected = signal(desk.prefs().fontColor || theme().ink);
  const apply = (color: string) => {
    desk.color(color);
    p.close();
  };
  return (
    <ColorPicker
      class="gap-3"
      format="hex"
      defaultValue={selected()}
      onChange={(e) => selected.set(e.formatted)}
    >
      <ColorArea
        class="h-32"
        panelClass="rounded-md"
        thumbClass={thumb}
        fillThumb
        accessibilityLabel="饱和度与亮度"
      />
      <ColorSlider
        channel="hue"
        trackClass="h-3 rounded-full"
        thumbClass={thumb}
        fillThumb
        accessibilityLabel="色相"
      />
      <ColorSlider
        channel="alpha"
        trackClass="h-3 rounded-full bg-white"
        thumbClass={thumb}
        checkerboardColor="#cccccc"
        fillThumb
        accessibilityLabel="透明度"
      />
      <View class="flex-row justify-between">
        {[
          "#241f1b",
          "#7a3028",
          "#8b4a2f",
          "#52634f",
          "#37566c",
          "#8c77a1",
          "#ece7dc",
        ].map((color) => (
          <ColorSwatch
            class={
              "h-6 w-6 rounded-md border border-[#998e783b] selected:border-2" +
              feedback
            }
            color={color}
            testID={"swatch-" + color.slice(1)}
            selectedStyle={{ borderColor: theme().ink }}
          />
        ))}
      </View>
      <View class="flex-row items-center gap-2">
        <ColorField
          class="h-8 flex-1 px-2 rounded-md border border-[#97897270] text-xs dark:text-white"
          testID="fontColorField"
          accessibilityLabel="十六进制颜色"
          format="hex"
        />
        <Button
          class={control + " px-2 border-[#998e7880]"}
          onPress={() => apply("")}
        >
          <Text class="text-xs" style={{ color: theme().secondary }}>
            清除
          </Text>
        </Button>
        <Button
          class={control + " px-2 border-transparent"}
          style={{ backgroundColor: theme().accent }}
          onPress={() => apply(selected())}
        >
          <Text class="text-xs text-white">确定</Text>
        </Button>
      </View>
    </ColorPicker>
  );
}

function ColorsButton(p: { app: ApplicationState; open: () => void }) {
  return (
    <Button
      accessibilityLabel="字体颜色"
      testID="writingFontColor"
      class={control + " w-8"}
      onPress={p.open}
      style={inputStyle(p.app)}
    >
      <Canvas
        class="w-6 h-6 rounded-sm"
        draw={(cx) => {
          for (let i = 0; i < 4; i++)
            for (let j = 0; j < 4; j++) {
              cx.fillStyle = (i + j) % 2 ? "#ffffff" : "#cccccc";
              cx.fillRect(i * 6, j * 6, 6, 6);
            }
          const color = p.app.desk.prefs().fontColor;
          if (color) {
            cx.fillStyle = color;
            cx.fillRect(0, 0, 24, 24);
          } else {
            cx.strokeStyle = "#59564e";
            cx.lineWidth = 1.3;
            cx.beginPath();
            cx.moveTo(8, 8);
            cx.lineTo(16, 16);
            cx.moveTo(16, 8);
            cx.lineTo(8, 16);
            cx.stroke();
          }
        }}
      />
    </Button>
  );
}

function inputStyle(app: ApplicationState) {
  return {
    backgroundColor: dark() ? "#33312c" : "#fffefa",
    borderColor: colors(app).secondary + "65",
  };
}

function Dimension(p: {
  app: ApplicationState;
  name: string;
  field: FontDimension;
  min: number;
  max: number;
}) {
  const { desk } = p.app;
  const field = p.field,
    name = p.name;
  const theme = () => colors(p.app);
  const value = () =>
    field === "lineHeight" ? fontStep(desk.prefs()) : desk.prefs()[field];
  const label = () =>
    field === "lineHeight"
      ? (value() / 10).toFixed(1)
      : String(value()) + (field === "contentWidth" ? "%" : "");
  const set = (v: number) => {
    if (value() !== v) desk.size(field, v);
  };
  const step = (dir: number) => {
    // A 0.05 step saved by Settings may be between two toolbar ticks.
    const start = dir > 0 ? Math.floor(value()) : Math.ceil(value());
    set(start + dir * (field === "contentWidth" ? 5 : 1));
  };
  const action = (dir: number) => name + (dir > 0 ? "增大" : "减小");
  const tip = (dir: number) => (
    <Tooltip class="rounded bg-[#423c34] px-2 py-1">
      <Text class="text-xs text-white">{action(dir)}</Text>
    </Tooltip>
  );
  return (
    <View class="flex-row items-center gap-3 h-8 mb-3">
      <Button
        class={"w-9 h-8 justify-center hover:opacity-70" + feedback}
        tooltip={tip(-1)}
        accessibilityLabel={action(-1)}
        onPress={() => step(-1)}
      >
        <Text style={{ fontSize: 13, color: theme().secondary }}>
          {field === "contentWidth" ? "行宽" : name}
        </Text>
      </Button>
      <Slider
        class="flex-1"
        testID={"writing-" + field}
        accessibilityLabel={name}
        trackClass="h-8 justify-center"
        indicatorClass="h-1 rounded-full"
        indicatorStyle={{ backgroundColor: theme().ink + "1c" }}
        rangeClass="h-1 rounded-full"
        rangeStyle={{ backgroundColor: theme().accent }}
        thumbClass="w-4 h-4 border-2 rounded-full focus-visible:ring-2"
        thumbStyle={{
          borderColor: theme().accent,
          backgroundColor: theme().surface,
        }}
        value={value()}
        min={p.min}
        max={p.max}
        step={1}
        onChange={(e) => {
          if (typeof e.value === "number") set(e.value);
        }}
      />
      <Button
        class={"w-10 h-8 items-end justify-center hover:opacity-70" + feedback}
        tooltip={tip(1)}
        accessibilityLabel={action(1)}
        onPress={() => step(1)}
      >
        <Text
          class="text-xs"
          accessibilityLabel={name + " · " + label()}
          style={{ color: theme().secondary }}
        >
          {label()}
        </Text>
      </Button>
    </View>
  );
}

export function WritingFontPanel(p: {
  app: ApplicationState;
  openImport: () => void;
  top: number;
  left: number;
  close: () => void;
}) {
  const { app } = p;
  const { desk, fonts } = app;
  const theme = () => colors(app);
  const menu = signal<"" | "fonts" | "colors">("");
  const hide = () => menu.set("");
  const plain = () => desk.plainDraft();
  function paragraph(
    label: string,
    name: string,
    selected: () => boolean,
    onPress: () => void,
  ) {
    return (
      <Button
        class={
          "h-9 flex-row items-center justify-between hover:opacity-80" +
          feedback
        }
        accessibilityLabel={name}
        selected={selected()}
        onPress={onPress}
      >
        <Text style={{ fontSize: 13, color: theme().secondary }}>{label}</Text>
        <View
          class="w-10 h-5 rounded-full justify-center px-0.5"
          style={{
            backgroundColor: selected()
              ? theme().accent
              : inputStyle(app).borderColor,
          }}
        >
          <View
            class="w-4 h-4 rounded-full bg-white"
            style={{ alignSelf: selected() ? "flex-end" : "flex-start" }}
          />
        </View>
      </Button>
    );
  }
  const chrome = () => ({
    backgroundColor: theme().surface,
    boxShadow: "0px 4px 16px #241f1b18",
  });
  const panel = "absolute rounded-xl border border-[#998e783b]";
  const maxHeight = () => windowSize().height - p.top - 10;
  async function pick(id: string) {
    hide();
    await fonts.select(id);
  }
  return (
    <View class="absolute inset-0">
      <Button
        class="absolute inset-0"
        accessibilityLabel="关闭弹窗"
        onPress={p.close}
      />
      <View
        testID="writingPopover"
        class={panel}
        style={{
          ...chrome(),
          left: p.left,
          top: p.top,
          width: 320,
          maxHeight: maxHeight(),
        }}
      >
        <Scroll style={{ maxHeight: maxHeight() - 2 }}>
          <View class="p-3">
            <View class="flex-row items-center gap-2 mb-3 h-8">
              <Text
                class="w-10"
                style={{ fontSize: 13, color: theme().secondary }}
              >
                字体
              </Text>
              <Button
                class={
                  "flex-1 flex-row h-8 px-3 items-center border rounded hover:opacity-80" +
                  feedback
                }
                style={inputStyle(app)}
                accessibilityLabel="选择字体"
                testID="writingFontFamily"
                disabled={fonts.busy()}
                onPress={() => menu.set("fonts")}
              >
                <Text
                  class="flex-1 line-clamp-1"
                  style={{ fontSize: 14, color: theme().ink }}
                  accessibilityLabel={
                    "正文字体 · " + (fonts.family() || "系统")
                  }
                >
                  {fonts.label()}
                </Text>
                <Canvas
                  class="w-3 h-3"
                  draw={(cx) => {
                    cx.strokeStyle = theme().secondary + "c8";
                    cx.beginPath();
                    cx.moveTo(1, 4);
                    cx.lineTo(6, 9);
                    cx.lineTo(11, 4);
                    cx.stroke();
                  }}
                />
              </Button>
              <Button
                class={control + " w-8"}
                accessibilityLabel="字体加粗"
                testID="writingFontBold"
                selected={desk.prefs().fontBold}
                onPress={desk.bold}
                style={
                  desk.prefs().fontBold
                    ? {
                        backgroundColor: theme().accent,
                        borderColor: theme().accent,
                      }
                    : inputStyle(app)
                }
              >
                <Text
                  class="font-bold text-sm"
                  style={{
                    color: desk.prefs().fontBold ? "#fff" : theme().ink,
                  }}
                >
                  B
                </Text>
              </Button>
              <ColorsButton app={app} open={() => menu.set("colors")} />
            </View>
            {fonts.message() ? (
              <Text class="mb-2 text-xs" style={{ color: theme().secondary }}>
                {fonts.message()}
              </Text>
            ) : null}
            <Dimension
              app={app}
              field="fontSize"
              name="字号"
              min={12}
              max={28}
            />
            <Dimension
              app={app}
              field="lineHeight"
              name="行高"
              min={14}
              max={30}
            />
            <Dimension
              app={app}
              field="contentWidth"
              name="宽度"
              min={30}
              max={100}
            />
            <View class={"py-2 " + rule}>
              {paragraph(
                "段间自动空1行",
                "排版稿段间自动空1行",
                () => desk.prefs().paragraphGap,
                desk.paragraphGap,
              )}
              {paragraph(
                "首行缩进2字符",
                "首行缩进",
                () => desk.prefs().firstLineIndent,
                desk.indent,
              )}
            </View>
            <RulerStyle app={app} />
            <View class={"group flex-row items-center gap-2 mt-5 pt-4 " + rule}>
              <View class="flex-row flex-1 items-center gap-2 opacity-0 group-hover:opacity-100 focus-within:opacity-100">
                <Button
                  class={control + " px-2"}
                  style={inputStyle(app)}
                  selected={plain()}
                  disabled={app.closing.composing()}
                  onPress={() => desk.plainDraft.update((v) => !v)}
                >
                  <Text
                    class="text-xs"
                    style={{
                      color: plain() ? theme().accent : theme().secondary,
                    }}
                  >
                    纯文本输入
                  </Text>
                </Button>
                <Button class={"p-2" + feedback} onPress={p.close}>
                  <Text class="text-xs" style={{ color: theme().secondary }}>
                    完成
                  </Text>
                </Button>
              </View>
              <Button
                class={control + " px-4"}
                style={inputStyle(app)}
                disabled={fonts.busy()}
                onPress={() => {
                  desk.resetEditorPreferences();
                  void fonts.reset();
                }}
              >
                <Text style={{ fontSize: 13, color: theme().secondary }}>
                  重置为默认
                </Text>
              </Button>
            </View>
          </View>
        </Scroll>
      </View>
      {menu() ? (
        <View class="absolute inset-0">
          <Button
            class="absolute inset-0"
            accessibilityLabel="收起字体选项"
            onPress={hide}
          />
          <View
            class={panel}
            style={{
              ...chrome(),
              left: p.left + (menu() === "fonts" ? 61 : 28),
              top: p.top + 50,
              width: menu() === "fonts" ? 180 : 280,
            }}
          >
            {menu() === "fonts" ? (
              <Scroll style={{ maxHeight: maxHeight() - 56 }}>
                <View class="py-1.5 px-1">
                  {fonts.choices().map((face) => (
                    <Button
                      class={
                        "h-8 rounded-md justify-center px-3 hover:bg-[#867c721a]" +
                        feedback
                      }
                      accessibilityLabel={face.id ? face.label : "恢复系统字体"}
                      selected={face.id === fonts.selected()}
                      style={{
                        backgroundColor:
                          face.id === fonts.selected()
                            ? theme().accent + "12"
                            : undefined,
                      }}
                      onPress={() => void pick(face.id)}
                    >
                      <Text
                        class="line-clamp-1 text-sm"
                        style={{
                          fontFamily: fonts.previewFamily(face.id),
                          color:
                            face.id === fonts.selected()
                              ? theme().accent
                              : theme().secondary,
                        }}
                      >
                        {face.label}
                      </Text>
                    </Button>
                  ))}
                  <Button
                    class={
                      "mt-1 h-9 items-center justify-center " + rule + feedback
                    }
                    onPress={p.openImport}
                  >
                    <Text class="text-sm" style={{ color: theme().ink }}>
                      导入本机字体
                    </Text>
                  </Button>
                </View>
              </Scroll>
            ) : (
              <View class="p-3">
                <FontColor app={app} close={hide} />
              </View>
            )}
          </View>
        </View>
      ) : null}
    </View>
  );
}
