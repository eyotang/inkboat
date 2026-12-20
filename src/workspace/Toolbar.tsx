import { launch } from "../overlays/launch";
import type { ApplicationState } from "../state/application";
import { View, Text, Image, windowSize } from "nsh";
import { Button } from "nsh/base";
import { Action, dark } from "../ui/Action";
import horizontal from "../../assets/brand/inkboat-horizontal.svg";
import horizontalDark from "../../assets/brand/inkboat-horizontal-reverse.svg";
import small from "../../assets/brand/inkboat-mark-small.svg";
import smallDark from "../../assets/brand/inkboat-mark-small-reverse.svg";
export function Toolbar(p: { app: ApplicationState }) {
  const {
    typesetting,
    panel,
    drawer,
    shelf,
    wide,
    section,
    drawerClosed,
    toggle,
  } = p.app.navigation;
  return (
    <View class="flex-row items-center px-3 h-14 border-b border-[#e8e5dc] dark:border-[#365252] gap-1">
      {shelf() ? (
        <Image
          accessibilityLabel="砚舟"
          src={dark() ? horizontalDark : horizontal}
          style={{ width: (40 * 3330) / 1254, height: 40 }}
        />
      ) : (
        <View class="flex-row gap-1 items-center">
          <Button
            class="flex-row items-center gap-1 py-2"
            onPress={p.app.navigation.leave}
          >
            <Image
              src={dark() ? smallDark : small}
              style={{
                width:
                  windowSize().width < 640
                    ? 16
                    : windowSize().width < 1100
                      ? 20
                      : 24,
                height:
                  windowSize().width < 640
                    ? 16
                    : windowSize().width < 1100
                      ? 20
                      : 24,
              }}
            />
            <Text class="text-sm text-[#504c44] dark:text-[#d8d6ca]">书架</Text>
          </Button>
          <Action
            label="目录"
            run={() => {
              if (wide()) {
                drawer.set(false);
                drawerClosed.set(!drawerClosed());
              } else drawer.set(!drawer());
            }}
          />
        </View>
      )}
      <View class="flex-1" />
      {shelf() ? (
        <View class="flex-row items-center gap-2">
          {!p.app.session.failed() && p.app.session.status().length <= 6 ? (
            <Text class="text-xs text-[#756e62] dark:text-[#c8d6d3]">
              {p.app.session.status()}
            </Text>
          ) : null}
          <Action
            label={windowSize().width >= 620 ? "搜索  ⌘K" : "搜索"}
            run={p.app.palette.toggle}
          />
          <Action label="设置" run={() => launch(p.app, "设置", true)} />
          <Action label="新建作品" run={p.app.manuscript.newBook} />
        </View>
      ) : (
        <View class="flex-row gap-2">
          {p.app.appearance.menus.map((name, i) =>
            p.app.appearance.shown(i) ? (
              <Action label={name} run={() => toggle(name)} />
            ) : null,
          )}
          <Action
            label="工具"
            run={() => {
              drawer.set(false);
              typesetting.set(null);
              panel.set(!panel());
              section.set("");
            }}
          />
        </View>
      )}
    </View>
  );
}
