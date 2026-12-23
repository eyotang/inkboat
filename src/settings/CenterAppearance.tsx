import { Text, View, fontScale, signal, windowSize } from "nsh";
import { Button, Select, Slider } from "nsh/base";
import { themes, type PaletteName } from "../core/skin";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import {
  CenterOption,
  centerColors,
  centerSerif as serif,
  type CenterProps,
} from "./CenterParts";
import { FontImport } from "./FontImport";
const fontPresets = [
  ["@song", "宋体"],
  ["", "系统黑体"],
  ["@fang", "仿宋"],
  ["@wenkai", "霞鹜文楷"],
] as const;
const widths = [
  [52, "窄"],
  [60, "标准"],
  [72, "宽"],
] as const;
const alignment = [
  ["left", "左对齐", "alignLeft"],
  ["center", "居中", "alignCenter"],
  ["justify", "两端对齐", "alignJustify"],
] as const;
const palettes = [
  ["new", "清爽通透，专注创作"],
  ["yellow", "信笺雅致，书香古韵"],
  ["green", "自然柔和，舒缓护眼"],
  ["dark", "深色沉浸，静谧专注"],
] as const;
type App = CenterProps["app"];
function Preview(p: { app: App; palette: PaletteName }) {
  const kind = p.palette,
    ink = themes[kind].ink;
  const colors = () => centerColors(p.app);
  return (
    <View
      class="h-[84px] overflow-hidden rounded-[7px] border"
      style={{
        borderColor: colors().border,
        backgroundColor:
          kind === "dark"
            ? colors().surface
            : { new: "#fbfaf6", yellow: "#ffffde", green: "#edf2ee" }[kind],
        backgroundImage:
          "linear-gradient(90deg, " +
          (kind === "dark"
            ? colors().ink + "42"
            : {
                new: themes.new.accent + "29",
                yellow: "#d0806333",
                green: "#445b5729",
              }[kind]) +
          ", transparent)",
      }}
    >
      <View
        class="absolute w-[100px] h-[100px] -right-5 -top-[34px]"
        style={{
          backgroundImage:
            "radial-gradient(circle, " +
            (kind === "dark"
              ? colors().accent
              : { new: themes.new.accent, yellow: "#ae6d31", green: "#526c69" }[
                  kind
                ]) +
            "33, transparent 68%)",
        }}
      />
      <View
        class="absolute top-3 bottom-3 left-3.5 w-[42px] rounded-lg"
        style={{
          backgroundColor: themes[kind].paper + "c7",
          backgroundImage:
            "linear-gradient(180deg, " + ink + "2e, transparent)",
        }}
      />
      {["29", "1a", "14"].map((alpha, i) => (
        <View
          class="absolute left-[90px] w-1.5 h-[22px] rounded-sm"
          style={{ top: 34 + 16 * i, backgroundColor: ink + alpha }}
        />
      ))}
      {["#a6503b", "#a77639", "#48624d"].map((color, i) => (
        <View
          class="absolute top-2.5 w-[5px] h-[5px] rounded-full opacity-75"
          style={{ left: 14 + i * 10, backgroundColor: color }}
        />
      ))}
    </View>
  );
}

function Range(p: {
  app: App;
  id: string;
  label: string;
  min: number;
  max: number;
  value: number;
  step: number;
  change: (n: number) => void;
}) {
  const colors = () => centerColors(p.app);
  return (
    <Slider
      class="flex-1"
      testID={"settings-" + p.id}
      accessibilityLabel={p.label}
      min={p.min}
      max={p.max}
      step={p.step}
      value={p.value}
      onChange={(e) => {
        if (typeof e.value === "number") p.change(Number(e.value.toFixed(2)));
      }}
      trackClass="h-8 justify-center"
      indicatorClass="rounded-full h-1.5"
      indicatorStyle={{ backgroundColor: colors().border }}
      rangeClass="rounded-full h-1.5"
      rangeStyle={{ backgroundColor: colors().accent }}
      thumbClass="h-5 w-5 rounded-full border-2 focus-visible:ring-2"
      thumbStyle={{ backgroundColor: "#ffffff", borderColor: colors().accent }}
    />
  );
}

export function CenterAppearance(p: CenterProps) {
  const { app, draft } = p,
    value = draft.value;
  const colors = () => centerColors(app);
  const fonts = app.fonts;
  const importing = signal(false);
  const selected = () =>
    value().theme === "dark" || (value().theme === "system" && dark())
      ? "dark"
      : value().paperTone;
  const setTheme = (palette: PaletteName) =>
    draft.change(
      palette === "dark"
        ? { theme: "dark" }
        : { theme: "light", paperTone: palette },
    );
  const narrow = () => windowSize().width <= 820 || p.width() < 620;
  const tileWidth = () =>
    windowSize().width > 1180 && p.width() >= 710
      ? (p.width() - 48) / 4
      : p.width() >= 316
        ? (p.width() - 16) / 2
        : p.width();
  const width = () => (narrow() ? p.width() : (p.width() - 14) / 2);
  const buttonWidth = (max: number) => {
    const columns = narrow() || width() < 326 ? 2 : max;
    return (width() - 34 - 10 * (columns - 1)) / columns;
  };
  const text = (size: number) => ({
    ...serif,
    color: colors().ink,
    fontSize: size,
  });
  const card = (w: number) => ({
    width: w,
    borderColor: colors().border,
    backgroundColor: colors().surface,
    boxShadow: "0px 10px 28px " + colors().ink + "14",
  });
  const block = "p-4 border rounded-lg min-h-[96px]";
  const heading = (index: number, title: string) => (
    <View class="flex-row items-center mb-3 gap-2.5">
      <View
        class="w-5 h-5 rounded-md items-center justify-center"
        style={{ backgroundColor: colors().accent + "12" }}
      >
        <Text
          class="font-bold text-xs"
          style={{ ...serif, color: colors().accent }}
        >
          {index}
        </Text>
      </View>
      <Text class="font-bold leading-[22px]" style={text(16)}>
        {title}
      </Text>
    </View>
  );
  const label = (title: string) => (
    <Text class="font-bold leading-[18px]" style={text(13)}>
      {title}
    </Text>
  );
  const selectedImport = () =>
    fonts.imported().find((row) => row.id === value().fontId);
  return (
    <View class="gap-6">
      <View>
        {heading(1, "主题风格")}
        <View class="flex-row flex-wrap gap-4">
          {palettes.map(([name, description]) => (
            <Button
              testID={"settings-theme-" + name}
              class={
                "min-h-[182px] p-3.5 border rounded-lg gap-2 hover:opacity-90" +
                feedback
              }
              style={{
                width: tileWidth(),
                backgroundColor: colors().surface,
                borderColor:
                  selected() === name ? colors().accent : colors().border,
                boxShadow:
                  selected() === name
                    ? "0px 12px 28px " + colors().accent + "24"
                    : undefined,
              }}
              accessibilityLabel={themes[name].name}
              selected={selected() === name}
              onPress={() => setTheme(name)}
            >
              <Preview app={app} palette={name} />
              <Text
                class="mt-1 font-bold"
                style={{ fontSize: 15, color: colors().ink }}
              >
                {themes[name].name}
              </Text>
              <Text class="text-xs" style={{ color: colors().muted }}>
                {description}
              </Text>
              {selected() === name ? (
                <View
                  class="absolute right-2.5 top-2.5 items-center justify-center rounded-full w-6 h-6"
                  style={{ backgroundColor: colors().accent }}
                >
                  <Glyph name="tick" size={12} color="#ffffff" />
                </View>
              ) : null}
            </Button>
          ))}
        </View>
      </View>
      <View>
        {heading(2, "界面字号")}
        <View class={block} style={card(p.width())}>
          {label("界面文字大小")}
          <Text
            class="leading-[21px] mt-[9px] mb-3"
            style={{ ...serif, color: colors().muted, fontSize: 13 }}
          >
            调整菜单、侧栏、工具栏和弹窗的文字大小，正文字号保持独立。
          </Text>
          <View class="flex-row gap-4 items-center max-w-[520px]">
            <Range
              app={app}
              id="uiFontSize"
              label="界面文字大小"
              min={12}
              max={20}
              step={1}
              value={value().uiFontSize}
              change={(uiFontSize) => draft.change({ uiFontSize })}
            />
            <Text class="text-right min-w-14" style={text(16)}>
              {value().uiFontSize}px
            </Text>
            <Button
              testID="settings-ui-default"
              class={
                "h-[30px] w-[50px] items-center justify-center rounded border hover:opacity-80" +
                feedback
              }
              style={{
                borderColor: colors().edge,
                backgroundColor:
                  value().uiFontSize === 14
                    ? colors().ink + "10"
                    : colors().control,
              }}
              disabled={value().uiFontSize === 14}
              onPress={() => draft.change({ uiFontSize: 14 })}
            >
              <Text
                class="text-xs"
                style={{
                  ...serif,
                  color:
                    value().uiFontSize === 14 ? colors().muted : colors().ink,
                }}
              >
                默认
              </Text>
            </Button>
          </View>
          <View
            class="mt-3 rounded-md py-3 px-4"
            style={{ backgroundColor: colors().control }}
          >
            <Text
              testID="settings-font-preview"
              style={{
                ...text(value().uiFontSize / fontScale()),
                lineHeight: (value().uiFontSize * 1.7) / fontScale(),
              }}
            >
              界面文字预览 · 砚舟，让写作更舒适
            </Text>
          </View>
        </View>
      </View>
      <View>
        {heading(3, "阅读与排版")}
        <View class="flex-row flex-wrap gap-3.5">
          <View class={block} style={card(width())}>
            <View class="flex-row items-center gap-2 justify-between mb-[9px]">
              {label("正文字体")}
              <Button
                testID="settings-font-add"
                class={
                  "flex-row gap-1.5 items-center h-6 px-1 rounded-md hover:bg-[#99867518]" +
                  feedback
                }
                disabled={fonts.busy()}
                onPress={() => importing.set(true)}
              >
                <Glyph name="plus" size={11} color={colors().accent} />
                <Text
                  class="text-xs"
                  style={{ ...serif, color: colors().accent }}
                >
                  导入字体
                </Text>
              </Button>
            </View>
            <View class="flex-row flex-wrap gap-2.5">
              {fontPresets.map(([fontId, label]) => (
                <CenterOption
                  label={label}
                  fontFamily={fonts.previewFamily(fontId)}
                  active={value().fontId === fontId}
                  width={buttonWidth(4)}
                  testID={"settings-font-" + (fontId.slice(1) || "system")}
                  run={() => draft.change({ fontId })}
                />
              ))}
            </View>
            {fonts.imported().length ? (
              <View
                class="mt-2.5 rounded-md border"
                style={{
                  borderColor: colors().border,
                  backgroundColor: colors().subtle,
                }}
              >
                <Select
                  accessibilityLabel="已导入字体"
                  cover={false}
                  placement="bottom"
                  align="start"
                  items={fonts
                    .imported()
                    .map((row) => ({ value: row.id, title: row.label }))}
                  value={selectedImport()?.id ?? null}
                  placeholder="已导入字体"
                  onChange={(e) => {
                    if (e.value) draft.change({ fontId: e.value });
                  }}
                  popupClass="p-1 rounded-lg border border-[#cec6bc] bg-[#fffefa] dark:bg-[#352f29] dark:border-[#776e62] shadow-lg"
                  popupStyle={{
                    minWidth: Math.max(120, width() - 34),
                    maxHeight: 210,
                  }}
                  itemClass="flex-row items-center h-8 px-3 rounded text-sm text-[#302820] dark:text-[#faf7ef] focus:bg-[#f3e6de] dark:focus:bg-[#594531] selected:font-bold"
                  trigger={
                    <View
                      testID="settings-font-imported"
                      class="h-9 px-3 flex-row gap-2 items-center"
                    >
                      <Text
                        class="flex-1 line-clamp-1 text-sm"
                        style={{
                          ...serif,
                          color: selectedImport()
                            ? colors().ink
                            : colors().muted,
                        }}
                      >
                        {selectedImport()?.label || "已导入字体"}
                      </Text>
                      <Glyph name="down" size={11} color={colors().muted} />
                    </View>
                  }
                />
              </View>
            ) : null}
          </View>
          <View class={block} style={card(width())}>
            {label("正文字号")}
            <View class="mt-[9px] min-h-[34px] flex-row items-center gap-3">
              <Text style={text(16)}>A-</Text>
              <Range
                app={app}
                id="fontSize"
                label="正文字号"
                min={14}
                max={22}
                step={1}
                value={value().fontSize}
                change={(fontSize) => draft.change({ fontSize })}
              />
              <Text class="font-bold" style={text(16)}>
                {value().fontSize}px
              </Text>
            </View>
            <Text
              testID="settings-body-preview"
              class="mt-2 line-clamp-1"
              allowFontScaling={false}
              style={{
                color: colors().ink,
                fontFamily: fonts.previewFamily(value().fontId),
                fontSize: value().fontSize,
                lineHeight: value().fontSize * 1.6,
              }}
            >
              {selectedImport() && !fonts.previewFamily(value().fontId)
                ? "保存后应用导入字体"
                : "江上灯明，风吹一叶舟。"}
            </Text>
          </View>
          <View class={block} style={card(width())}>
            {label("行宽选择")}
            <View class="mt-[9px] flex-row flex-wrap gap-2.5">
              {widths.map(([contentWidth, label]) => (
                <CenterOption
                  label={label}
                  active={value().contentWidth === contentWidth}
                  run={() => draft.change({ contentWidth })}
                  testID={"settings-width-" + contentWidth}
                  width={buttonWidth(3)}
                />
              ))}
            </View>
          </View>
          <View class={block} style={card(width())}>
            {label("行距")}
            <View class="mt-[9px] min-h-[34px] flex-row items-center gap-3">
              <Glyph name="list" size={16} color={colors().ink} />
              <Range
                app={app}
                id="lineRatio"
                label="行距"
                min={1.4}
                max={2.2}
                step={0.05}
                value={value().lineRatio}
                change={(lineRatio) => draft.change({ lineRatio })}
              />
              <Text class="font-bold" style={text(16)}>
                {value().lineRatio.toFixed(2)}
              </Text>
            </View>
          </View>
          <View class={block} style={card(width())}>
            {label("正文对齐方式")}
            <View class="mt-[9px] flex-row flex-wrap gap-2.5">
              {alignment.map(([alignMode, label, icon]) => (
                <CenterOption
                  label={label}
                  icon={icon}
                  active={value().alignMode === alignMode}
                  run={() => draft.change({ alignMode })}
                  testID={"settings-align-" + alignMode}
                  width={buttonWidth(4)}
                />
              ))}
            </View>
          </View>
        </View>
      </View>
      {importing() ? (
        <FontImport
          app={app}
          submit={draft.importFont}
          close={() => importing.set(false)}
        />
      ) : null}
    </View>
  );
}
