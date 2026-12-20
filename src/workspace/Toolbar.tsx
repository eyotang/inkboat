import { launch } from "../overlays/launch";
import type { ApplicationState } from "../state/application";
import { View, Text, Image, windowSize } from "nsh";
import { Button } from "nsh/base";
import { dark } from "../ui/Action";
import { Glyph, type IconName } from "./Glyph";
import horizontal from "../../assets/brand/inkboat-horizontal.svg";
import horizontalDark from "../../assets/brand/inkboat-horizontal-reverse.svg";
import small from "../../assets/brand/inkboat-mark-small.svg";
import smallDark from "../../assets/brand/inkboat-mark-small-reverse.svg";

function Tool(p: {
  name: string;
  icon: IconName;
  run: () => void;
  active?: boolean;
}) {
  return (
    <Button
      onPress={() => p.run()}
      class={
        p.active
          ? "flex-row items-center gap-1 rounded-md bg-[#f6e5dc] dark:bg-[#49362e] py-2"
          : "flex-row items-center gap-1 rounded-md hover:bg-[#eeebe3] dark:hover:bg-[#314847] active:opacity-70 py-2"
      }
      style={{ paddingHorizontal: windowSize().width >= 850 ? 10 : 4 }}
    >
      {windowSize().width >= 820 ? <Glyph name={p.icon} size={16} /> : null}
      <Text
        class={
          p.active
            ? "text-sm text-[#9b3323] dark:text-[#ffb39b]"
            : "text-sm text-[#4a463d] dark:text-[#eae5d9]"
        }
      >
        {p.name}
      </Text>
    </Button>
  );
}
export function Toolbar(p: { app: ApplicationState }) {
  const app = p.app,
    nav = app.navigation,
    { typesetting, panel, drawer, shelf, wide, section, drawerClosed, toggle } =
      nav;
  const compact = () => windowSize().width < 640;
  const hideDetail = () => {
    if (app.palette.visible()) app.palette.toggle();
  };
  const typeset = () => {
    drawer.set(false);
    panel.set(false);
    section.set("");
    typesetting.set(app.session.c());
  };
  const icons = ["sliders", "search", "clock"] as const;
  return (
    <View
      class="flex-row items-center border-b border-[#e5e1d7] bg-[#fffefa] dark:bg-[#162c2d] dark:border-[#365252] gap-1"
      style={{ paddingHorizontal: compact() ? 10 : 18, height: 52 }}
    >
      {shelf() ? (
        <View class="flex-1 flex-row items-center gap-3">
          <Image
            accessibilityLabel="砚舟"
            src={dark() ? horizontalDark : horizontal}
            style={{ width: 96, height: 36 }}
          />
          <View class="flex-1" />
          <Button
            class="flex-row items-center gap-2 rounded-lg bg-[#f3f1eb] dark:bg-[#274141] hover:bg-[#ebe8df] dark:hover:bg-[#375452] px-3 py-2"
            style={{
              width: compact() ? 82 : Math.min(438, windowSize().width * 0.34),
            }}
            onPress={() => {
              hideDetail();
              app.palette.toggle();
            }}
          >
            <Glyph name="search" size={15} />
            {windowSize().width >= 850 ? (
              <View class="flex-1 flex-row items-center">
                <Text class="flex-1 text-sm text-[#6f695e] dark:text-[#dbe1df]">
                  搜索作品或功能
                </Text>
                <Text class="text-xs text-[#756f64] dark:text-[#c2d1cd]">
                  ⌘ K
                </Text>
              </View>
            ) : (
              <Text class="text-sm text-[#6f695e] dark:text-[#dbe1df]">
                {windowSize().width >= 620 ? "搜索  ⌘K" : "搜索"}
              </Text>
            )}
          </Button>
          <View class="flex-1" />
          {!app.session.failed() && app.session.status().length <= 6 ? (
            <View class="flex-row items-center gap-1">
              <View class="w-1.5 h-1.5 rounded-full bg-[#568278]" />
              <Text class="text-xs text-[#706a5f] dark:text-[#c8d6d3]">
                {app.session.status()}
              </Text>
            </View>
          ) : null}
          <Tool
            name="设置"
            icon="sliders"
            run={() => launch(app, "设置", true)}
          />
          <Button
            class="flex-row items-center gap-1 bg-[#a83e29] hover:bg-[#90301f] active:opacity-80 rounded-lg py-2 px-3"
            onPress={() => {
              hideDetail();
              app.manuscript.newBook();
            }}
          >
            <Glyph name="plus" size={16} color="#ffffff" />
            <Text class="text-sm text-white">新建作品</Text>
          </Button>
        </View>
      ) : (
        <View class="flex-1 flex-row items-center">
          <Button
            class="flex-row gap-1 items-center rounded-md py-2 px-1 hover:bg-[#ebe8df] dark:hover:bg-[#314847]"
            onPress={nav.leave}
          >
            <Image
              src={dark() ? smallDark : small}
              style={{
                width: compact() ? 16 : 22,
                height: compact() ? 16 : 22,
              }}
            />
            <Text class="text-sm text-[#504c44] dark:text-[#d8d6ca]">书架</Text>
          </Button>
          <Tool
            name="目录"
            icon="contents"
            active={nav.visible()}
            run={() => {
              if (wide()) {
                drawer.set(false);
                drawerClosed.set(!drawerClosed());
              } else drawer.set(!drawer());
            }}
          />
          <View class="flex-1" />
          {!panel() && !nav.richVisible() ? (
            <View class="flex-row">
              <Tool name="排版" icon="type" run={typeset} />
              <Tool
                name="素材"
                icon="layers"
                active={section() === "参考"}
                run={() =>
                  section() === "参考"
                    ? section.set("")
                    : app.cards.show(app.cards.kind())
                }
              />
              <Tool name="专注" icon="focus" run={app.desk.concentrate} />
            </View>
          ) : null}
          {app.appearance.menus.map((name, i) =>
            app.appearance.shown(i) ? (
              <Tool
                name={name}
                icon={icons[i]}
                active={section() === name}
                run={() => toggle(name)}
              />
            ) : null,
          )}
          <Tool
            name="工具"
            icon="tools"
            active={panel()}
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
