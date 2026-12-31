import { interfaceFont } from "../ui/typography";
import { icons, shortLabels } from "../ui/navigation";
import { Scroll, Text, View, fontScale, windowSize } from "nsh";
import { Button, Tooltip } from "nsh/base";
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
export const railWidth = (app: ApplicationState) =>
  rail(app) ? 56 : 0;

const iconButton =
  "w-9 h-9 items-center justify-center rounded-lg hover:bg-[#80786e20] dark:hover:bg-[#e2d7c51f]" +
  feedback;

function hint(app: ApplicationState, label: string) {
  // Detach the trigger to clear both visible hints and pending hover timers.
  if (app.closing.warning()) return undefined;
  return (
    <Tooltip
      placement="right"
      offset={10}
      delay={260}
      class="rounded-md bg-[#35332f] px-2.5 py-1.5 shadow-sm"
    >
      <Text testID="rail-hint" class="text-xs text-white">
        {label}
      </Text>
    </Tooltip>
  );
}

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
  function navigate(name: Feature) {
    p.close?.();
    if ((activePage(app) || "首页") !== name) launch(app, name, true);
  }
  const hasUpdate = (name: Feature) =>
    name === "检查更新" && (app.updates?.release()?.delta ?? 0) > 0;
  const updateHint = () => app.updates?.phase() === "ready" ? "可安装" :
    app.updates?.phase() === "downloading" ? "下载中" : "有新版本";
  const tool = (name: Feature) => (
    <Button
      testID={"rail-" + name}
      accessibilityLabel={name}
      tooltip={hint(app, hasUpdate(name) ? name + " · " + updateHint() : name)}
      selected={selected(name)}
      onPress={() => navigate(name)}
      class={iconButton}
      style={{
        backgroundColor: selected(name)
          ? colors(app).accent + (dark() ? "3d" : "1a")
          : undefined,
      }}
    >
      <Glyph name={icons[name]} size={18} color={color(name)} />
      {hasUpdate(name) ? (
        <View testID="update-badge" class="absolute right-1 top-1 w-2 h-2 rounded-full"
          style={{ backgroundColor: dark() ? "#ffb39b" : colors(app).accent }} />
      ) : null}
    </Button>
  );
  const separator = () => (
    <View
      class="w-6 h-px my-1.5"
      style={{ backgroundColor: colors(app).secondary + "35" }}
    />
  );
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
      testID={(p.close ? "nav-" : "shortcut-") + name}
      accessibilityLabel={name}
      selected={selected(name)}
      onPress={() => navigate(name)}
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
        {shortLabels[name] || name}{hasUpdate(name) ? " · " + updateHint() : ""}
      </Text>
    </Button>
  );
  return !p.close && rail(app) ? (
    <View
      testID="homeRail"
      class="items-center border-r py-2"
      style={{
        width: railWidth(app),
        backgroundColor: colors(app).paper + "99",
        borderColor: colors(app).secondary + "2b",
      }}
    >
      <View class="h-10 items-center justify-center">
        <AgentLogo size={32} />
      </View>
      <Button
        testID="搜索作品或功能"
        accessibilityLabel="搜索作品或功能"
        tooltip={hint(app, "全局搜索")}
        class={iconButton}
        onPress={app.palette.toggleSearch}
      >
        <Glyph name="search" size={18} color={colors(app).secondary} />
      </Button>
      {separator()}
      <Scroll class="flex-1 w-full" testID="rail-scroll">
        <View class="items-center gap-1">
          {groups().map((group, i) => (
            <View class="items-center gap-1">
              {i ? separator() : null}
              {group.map(tool)}
            </View>
          ))}
          {extras() && additionalLinks.some(shown) ? (
            <View class="items-center gap-1">
              {separator()}
              {additionalLinks.filter(shown).map(tool)}
            </View>
          ) : null}
        </View>
      </Scroll>
      {separator()}
      <View class="items-center gap-1">
        {sideFooter.filter(shown).map(tool)}
      </View>
    </View>
  ) : p.close ? (
    <View
      testID="homeDrawer"
      class="flex-1 px-3.5"
      style={{ paddingVertical: short() ? 8 : 22 }}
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
      <Scroll class="flex-1" testID="drawer-scroll">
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
