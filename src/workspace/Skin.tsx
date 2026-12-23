import { interfaceFont } from "../ui/typography";
import grain from "../../assets/desk/paper-grain.png";
import { Canvas, View, Text, Image, Scroll, windowSize, fontScale } from "nsh";
import { Button } from "nsh/base";
import { Glyph } from "../ui/Glyph";
import { dark, feedback } from "../ui/Action";
import {
  skins,
  themes,
  skinOpacity,
  previewFilters,
  type PaletteName,
  type Skin,
} from "../core/skin";
import type { ApplicationState } from "../state/application";
import { skinImage } from "../overlays/Wallpaper";
const selected = (app: ApplicationState) =>
  dark() ? "dark" : app.desk.prefs().paperTone;
export const colors = (app: ApplicationState) => themes[selected(app)];
export function Backdrop(p: { app: ApplicationState }) {
  const theme = () => colors(p.app);
  return (
    <View
      testID="deskBackdrop"
      class="absolute inset-0"
      style={{ backgroundColor: colors(p.app).paper, pointerEvents: "none" }}
    >
      <Image
        testID={
          p.app.skin.image() && p.app.desk.prefs().skin === "自定义背景"
            ? "customWallpaper"
            : "stockWallpaper"
        }
        class="absolute inset-0"
        src={skinImage(p.app)}
        style={{
          objectFit: "cover",
          opacity: skinOpacity(theme().opacity),
          filter: theme().filter,
        }}
      />
      <Canvas
        testID="paperGrain"
        class="absolute inset-0"
        style={{
          opacity: theme().grain,
          mixBlendMode: dark()
            ? "overlay"
            : selected(p.app) === "new"
              ? "normal"
              : "multiply",
        }}
        draw={(cx, size) => {
          for (let y = 0; y < size.height; y += 100)
            for (let x = 0; x < size.width; x += 100) {
              cx.drawImage(grain, x, y, 100, 100);
              cx.drawImage(grain, x, y, 100, 100);
            }
        }}
      />
    </View>
  );
}
export const themeIcons = {
  new: "drop",
  yellow: "scroll",
  green: "leaf",
  dark: "moon",
} as const;
export const currentThemeIcon = (app: ApplicationState) =>
  themeIcons[selected(app)];
export function SkinPicker(p: {
  app: ApplicationState;
  themesOnly: boolean;
  shelf?: boolean;
  writing?: { x: number; top: number };
  close: () => void;
}) {
  const app = p.app;
  const theme = () => colors(app);
  const accent = () => theme().accent;
  const top = () => p.writing?.top ?? (windowSize().height < 570 ? 53 : 79);
  const width = () =>
    p.writing
      ? Math.max(136, Math.round(58 + 78 * fontScale()))
      : p.themesOnly
        ? 136
        : 340;
  const left = () =>
    Math.max(
      6,
      Math.min(
        windowSize().width - width() - 6,
        (p.writing?.x ?? 0) - width() / 2,
      ),
    );
  const tile = (name: Skin) => (
    <Button
      class={"overflow-hidden rounded-lg border-2 hover:opacity-90" + feedback}
      style={{
        width: 151,
        height: 85,
        borderColor: app.desk.prefs().skin === name ? accent() : "transparent",
      }}
      testID={"skin-" + name}
      selected={app.desk.prefs().skin === name}
      disabled={app.skin.busy()}
      onPress={() => app.skin.select(name)}
    >
      <Image
        src={skinImage(app, name)}
        class="absolute inset-0"
        style={{ objectFit: "cover", filter: previewFilters[name] }}
      />
      <View
        class="absolute bottom-0 left-0 right-0 items-center justify-end h-[37px] pb-1.5"
        style={{
          backgroundImage: "linear-gradient(180deg, transparent, #000000cc)",
        }}
      >
        <Text class="text-white text-xs" style={{ fontFamily: interfaceFont }}>
          {name}
        </Text>
      </View>
      {app.desk.prefs().skin === name ? (
        <View
          class="absolute right-1 top-1 h-4 w-4 rounded-full items-center justify-center"
          style={{ backgroundColor: theme().accent }}
        >
          <Glyph name="tick" color="#fff" size={11} />
        </View>
      ) : null}
    </Button>
  );
  const group = (
    label: string,
    rows: readonly Skin[],
    icon: "mountainSun" | "rocket" | "image",
  ) => (
    <View class="gap-2">
      <View class="flex-row items-center pl-1 gap-1.5 h-[16.5px]">
        <Glyph name={icon} size={13} color={theme().secondary} />
        <Text
          class="text-xs font-bold"
          style={{ fontFamily: interfaceFont, color: theme().secondary }}
        >
          {label}
        </Text>
      </View>
      <View class="flex-row flex-wrap gap-3">{rows.map(tile)}</View>
    </View>
  );
  const reset = () => app.skin.select(skins[0]);
  const themeRow = (name: PaletteName) => (
    <Button
      class={
        "h-[34px] rounded-md items-center flex-row gap-2.5 pl-3 hover:bg-[#b4530915]" +
        feedback
      }
      testID={"palette-" + name}
      selected={selected(app) === name}
      style={{
        backgroundColor:
          selected(app) === name
            ? dark()
              ? "#b4530933"
              : "#b453090d"
            : undefined,
        height: Math.round(10 + 24 * fontScale()),
        paddingLeft: 16,
      }}
      onPress={() => {
        app.appearance.selectTheme(name);
        p.close();
      }}
    >
      <Glyph
        name={themeIcons[name]}
        size={14}
        color={selected(app) === name ? accent() : theme().secondary}
      />
      <Text
        class={selected(app) === name ? "text-sm font-bold" : "text-sm"}
        style={{
          fontFamily: interfaceFont,
          color: selected(app) === name ? accent() : theme().secondary,
        }}
      >
        {themes[name].name}
      </Text>
    </Button>
  );
  return (
    <View class="absolute inset-0" style={{ pointerEvents: "box-none" }}>
      {p.shelf ? (
        <Button
          class="absolute top-0 left-0 right-36"
          style={{ height: top() }}
          onPress={p.close}
          accessibilityLabel="收起外观菜单"
        />
      ) : null}
      <Button
        class="absolute left-0 right-0 bottom-0"
        style={{ top: p.shelf ? top() : 0 }}
        accessibilityLabel="关闭换肤"
        onPress={p.close}
      />
      <View
        class="absolute rounded-xl border border-[#998e783b]"
        testID={
          p.writing
            ? "writingThemeMenu"
            : p.themesOnly
              ? "shelfThemeMenu"
              : "skinPicker"
        }
        style={{
          top: top(),
          width: width(),
          ...(p.writing ? { left: left() } : { right: 0 }),
          maxHeight: windowSize().height - top() - 8,
          backgroundColor: theme().surface + "f7",
          borderColor: theme().divider,
          borderRadius: p.themesOnly ? 8 : 12,
          boxShadow: "0px 5px 22px #241f1b20",
        }}
      >
        {p.writing || p.shelf ? (
          <View
            class="absolute border-t border-l border-[#998e783b] h-2.5 w-2.5"
            style={{
              top: -5,
              left: p.writing
                ? p.writing.x - left() - 5
                : width() - (p.themesOnly ? 49 : 117),
              transform: "rotate(45deg)",
              backgroundColor: theme().surface,
            }}
          />
        ) : null}
        {p.themesOnly ? (
          <View class="px-1 py-1.5">
            {(Object.keys(themes) as PaletteName[]).map(themeRow)}
          </View>
        ) : (
          <View>
            <View class="flex-row items-center gap-2 px-4 border-b border-[#998e783b] h-[45px]">
              <Text
                class="font-bold flex-1 text-sm"
                style={{ fontFamily: interfaceFont, color: theme().ink }}
              >
                个性换肤
              </Text>
              <Button
                class={"hover:opacity-70 py-1.5" + feedback}
                onPress={reset}
              >
                <Text
                  class="text-xs"
                  style={{ fontFamily: interfaceFont, color: theme().secondary }}
                >
                  恢复默认
                </Text>
              </Button>
            </View>
            <Scroll
              testID="skinChoices"
              style={{
                height: Math.min(
                  400,
                  windowSize().height -
                    top() -
                    (app.skin.message() ? 170 : 120),
                ),
              }}
            >
              <View class="p-3 gap-4">
                {group("古韵东方", skins.slice(0, 5), "mountainSun")}
                {group("幻想次元", skins.slice(5), "rocket")}
              </View>
            </Scroll>
            <View class="p-3 border-t border-[#998e783b] gap-1">
              <Button
                class={
                  "items-center justify-center flex-row gap-2 rounded-md h-[38px] border hover:opacity-75" +
                  feedback
                }
                style={{
                  borderStyle: "dashed",
                  borderColor: accent(),
                  backgroundColor: theme().accent + "23",
                }}
                testID="customSkinPick"
                disabled={app.skin.busy()}
                onPress={() => void app.skin.choose()}
              >
                <Glyph name="plus" size={13} color={accent()} />
                <Text
                  class="text-xs font-bold"
                  style={{
                    color: dark() ? "#ffb39b" : accent(),
                    fontFamily: interfaceFont,
                  }}
                >
                  自定义背景图
                </Text>
              </Button>
              {app.skin.message() ? (
                <Text class="text-xs" style={{ color: theme().secondary }}>
                  {app.skin.message()}
                </Text>
              ) : null}
            </View>
          </View>
        )}
      </View>
    </View>
  );
}
