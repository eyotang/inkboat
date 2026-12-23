import { interfaceFont } from "../ui/typography";
import { icons, shortLabels } from "../ui/navigation";
import { Scroll, Text, View, fontScale, windowSize } from "nsh";
import { Button } from "nsh/base";
import { additionalLinks, sideGroups, sideFooter } from "../core/home";
import { homeGroups, type Feature } from "../core/palette";
import type { ApplicationState } from "../state/application";
import { launch } from "../state/commands";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { colors } from "./Skin";
import { AgentLogo } from "../ui/AgentLogo";

export const rail = (app: ApplicationState) =>
  app.layout === "desktop" || windowSize().width > 1024;
export const railWidth = (app: ApplicationState) => (rail(app) ? 240 : 0);
export const short = () => windowSize().height < 570;
export const inset = (app: ApplicationState) =>
  app.layout === "desktop"
    ? 16
    : windowSize().width <= 640
      ? 8
      : windowSize().width <= 768
        ? 12
        : 16;
export const contentWidth = (app: ApplicationState) =>
  windowSize().width - railWidth(app) - (rail(app) ? 40 : 2 * inset(app));
export const columns = (app: ApplicationState) => contentWidth(app) >= 876;
export const activePage = (app: ApplicationState) =>
  (app.palette.fromHome() && app.palette.detail()) || app.navigation.homePage();
export function HomeRail(p: { app: ApplicationState; close?: () => void }) {
  const app = p.app;
  const shown = app.appearance.homeShown;
  const extras = () =>
    app.layout !== "desktop" || app.session.data().preferences.desktopExtras;
  const groups = () =>
    sideGroups.map((g) => g.filter(shown)).filter((g) => g.length);
  const selected = (name: Feature) =>
    (activePage(app) || "首页") === name ||
    (name === "工作流建书" && activePage(app) === "工作流历史");
  const color = (name: Feature) =>
    selected(name)
      ? dark()
        ? "#ffb39b"
        : colors(app).accent
      : colors(app).secondary;
  const entry = (name: Feature) => (
    <Button
      class={
        "flex-row items-center gap-3 pl-3 pr-2 rounded-r-lg " +
        (selected(name) ? "" : "hover:bg-[#867b6917]") +
        feedback
      }
      style={{
        height: short() ? 33 : Math.max(48, Math.ceil(21 * fontScale() + 20)),
        borderLeftWidth: 3,
        backgroundImage: selected(name)
          ? "linear-gradient(90deg, " +
            colors(app).accent +
            (dark() ? "45" : "1c") +
            ", transparent)"
          : undefined,
        borderColor: selected(name) ? color(name) : "transparent",
      }}
      testID={(p.close ? "nav-" : rail(app) ? "rail-" : "shortcut-") + name}
      accessibilityLabel={name}
      selected={selected(name)}
      onPress={() => {
        p.close?.();
        if ((activePage(app) || "首页") !== name) launch(app, name, true);
      }}
    >
      <View
        class="items-center"
        style={{ width: Math.max(20, Math.round(18 * fontScale())) }}
      >
        <Glyph
          name={icons[name]}
          size={Math.round((selected(name) ? 18 : 16) * fontScale())}
          color={color(name)}
        />
      </View>
      <Text
        class={selected(name) ? "font-bold" : ""}
        style={{ color: color(name), fontFamily: interfaceFont, fontSize: 15 }}
      >
        {shortLabels[name] || name}
      </Text>
    </Button>
  );
  return rail(app) || p.close ? (
    <View
      testID={p.close ? "homeDrawer" : "homeRail"}
      class={p.close ? "flex-1" : "border-r border-[#84342942]"}
      style={{
        width: p.close ? undefined : railWidth(app),
        paddingHorizontal: p.close ? 14 : 16,
        paddingVertical: short() ? 12 : p.close ? 22 : 24,
      }}
    >
      <View
        class="flex-row items-center gap-3 px-3"
        style={{
          height: Math.max(43, Math.ceil(36 * fontScale() + 7)),
          marginBottom: short() ? 12 : 32,
        }}
      >
        <AgentLogo size={42} />
        <View class="flex-1 gap-0.5">
          <Text
            class="font-bold"
            style={{
              fontSize: 23,
              fontFamily: interfaceFont,
              color: colors(app).ink,
            }}
          >
            砚舟
          </Text>
          <View
            class="h-px"
            style={{
              backgroundImage: "linear-gradient(90deg, #92443487, transparent)",
            }}
          />
          <Text
            class="text-xs"
            style={{
              fontFamily: interfaceFont,
              fontSize: 11,
              color: colors(app).secondary,
            }}
          >
            AI创作平台
          </Text>
        </View>
      </View>
      <Scroll class="flex-1" testID={p.close ? "drawer-scroll" : "rail-scroll"}>
        <View class="pr-2 pb-3">
          {groups().map((g, i) => (
            <View class="gap-1">
              {i ? (
                <View
                  class="mx-4 h-px border-t border-[#99443354]"
                  style={{
                    marginVertical: short() ? 6 : 14,
                    borderStyle: "dashed",
                  }}
                />
              ) : null}
              {g.map(entry)}
            </View>
          ))}
          {extras() && additionalLinks.some(shown) ? (
            <View
              class={
                groups().length
                  ? "mt-4 pt-3 border-t border-[#99443330] gap-1"
                  : "gap-1"
              }
            >
              {additionalLinks.filter(shown).map(entry)}
            </View>
          ) : null}
        </View>
      </Scroll>
      <View class="border-t border-[#9985745c] pt-4 px-4 gap-1">
        {sideFooter.filter(shown).map(entry)}
      </View>
    </View>
  ) : (
    <View
      class="gap-3 rounded-xl p-3"
      style={{ backgroundColor: colors(app).surface }}
    >
      {homeGroups
        .map((g) => ({ title: g.title, items: g.items.filter(shown) }))
        .filter((g) => g.items.length)
        .map((g) => (
          <View class="flex-row items-start gap-2">
            <Text class="text-xs pt-2" style={{ color: colors(app).secondary }}>
              {g.title}
            </Text>
            <View class="flex-1 flex-row flex-wrap">{g.items.map(entry)}</View>
          </View>
        ))}
    </View>
  );
}
