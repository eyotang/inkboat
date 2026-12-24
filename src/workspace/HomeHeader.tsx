import { interfaceFont } from "../ui/typography";
import { View, Text, windowSize } from "nsh";
import { Button } from "nsh/base";
import { Action, feedback } from "../ui/Action";
import { greeting, poems } from "../core/home";
import type { ApplicationState } from "../state/application";
import { launch } from "../state/commands";
import { Glyph, type IconName } from "../ui/Glyph";
import { activePage, rail, RailToggle, short } from "./HomeRail";
import { colors, currentThemeIcon } from "./Skin";
import brush from "../../assets/desk/MaShanZheng.ttf";

export function HomeHeader(p: {
  app: ApplicationState;
  openNavigation: () => void;
  pick: (kind: "theme" | "skin") => void;
}) {
  const app = p.app;
  const page = () => activePage(app);
  const title = greeting(new Date().getHours());
  const poem = "“ " + poems[Math.floor(Math.random() * poems.length)] + " ”";
  const subtitle = () =>
    page() === "工作流建书"
      ? "从灵感到正文的一站式建书流程"
      : page() === "工作流历史"
        ? "查看草稿、生成进度与自动生文任务"
        : page()
          ? ""
          : poem;
  const circle = (name: string, icon: IconName, run: () => void) => (
    <Button
      accessibilityLabel={name}
      testID={name}
      onPress={run}
      class={
        "items-center justify-center rounded-full border border-[#998e7838] hover:opacity-70" +
        feedback
      }
      style={{
        width: short() ? 32 : 40,
        height: short() ? 32 : 40,
        backgroundColor: colors(app).surface + "e0",
        boxShadow: "0px 4px 10px #241f1b0b",
      }}
    >
      <Glyph
        name={icon}
        size={icon === "shirt" ? 20 : 18}
        color={icon === "shirt" ? colors(app).ink : colors(app).secondary}
      />
    </Button>
  );
  return (
    <View
      class="group flex-row items-center"
      style={{
        height: short()
          ? 56
          : page()
            ? "工作流建书" === page()
              ? 78
              : page() === "工作流历史"
                ? 102
                : 88
            : 94.5,
        gap: short() ? 8 : rail(p.app) ? 16 : 12,
      }}
    >
      {rail(app) && app.navigation.railCollapsed() ? (
        <RailToggle app={app} />
      ) : null}
      {!rail(p.app) ? (
        <Button
          testID="打开导航"
          accessibilityLabel="打开导航"
          onPress={p.openNavigation}
          class={
            "items-center justify-center rounded-xl border border-[#998e7838] hover:opacity-70" +
            feedback
          }
          style={{
            width: 40,
            height: 40,
            backgroundColor: colors(app).surface + "e0",
          }}
        >
          <Glyph name="menuBars" size={16} color={colors(app).ink} />
        </Button>
      ) : null}
      <View class="flex-1 gap-1">
        <Text
          class={page() ? "line-clamp-1 font-bold" : "line-clamp-1"}
          style={{
            fontFamily: page() ? interfaceFont : brush,
            letterSpacing: page() ? 0 : 2,
            fontSize: short() ? 19 : rail(p.app) ? 24 : 21,
            color: colors(app).ink,
          }}
        >
          {page() || title}
        </Text>
        {!short() && subtitle() ? (
          <Text
            class="line-clamp-1"
            style={{
              fontSize: page() ? 12 : 13,
              fontFamily: interfaceFont,
              color: colors(app).secondary,
            }}
          >
            {subtitle()}
          </Text>
        ) : null}
      </View>
      <View
        class={
          (rail(p.app)
            ? "flex-row items-center gap-4"
            : "flex-row items-center gap-2") +
          (rail(p.app) && !short()
            ? " opacity-0 group-hover:opacity-100 focus-within:opacity-100"
            : "")
        }
      >
        {!app.session.failed() && app.session.status().length <= 6 ? (
          <Text class="text-xs" style={{ color: colors(app).secondary }}>
            {app.session.status()}
          </Text>
        ) : null}
        {page() ? (
          app.palette.fromHome() ? (
            <Action compact label="返回首页" run={app.palette.toggle} />
          ) : (
            <Action compact label="书架" run={app.navigation.leave} />
          )
        ) : null}
        {!rail(p.app) && !page() ? (
          <Action compact label="设置" run={() => launch(app, "设置", true)} />
        ) : null}
      </View>
      {(!rail(app) || app.navigation.railCollapsed()) &&
      (!page() || windowSize().width >= 680)
        ? circle("搜索作品或功能", "search", app.palette.toggleSearch)
        : null}
      {!page() || windowSize().width >= 680 ? (
        <View
          class={short() || !rail(p.app) ? "flex-row gap-2" : "flex-row gap-7"}
        >
          {circle("个性换肤", "shirt", () => p.pick("skin"))}
          {circle("切换主题", currentThemeIcon(app), () => p.pick("theme"))}
        </View>
      ) : null}
    </View>
  );
}
