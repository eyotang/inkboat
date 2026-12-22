import { Text, View, windowSize } from "nsh";
import { additionalLinks, sideGroups, sideFooter } from "../core/home";
import { homeItems, type Feature } from "../core/palette";
import { icons, shortLabels as labels } from "../ui/navigation";
import {
  CenterCard,
  CenterOption,
  CenterSwitch,
  centerSerif,
  centerColors,
  type CenterProps,
} from "./CenterParts";

const panels = [...sideGroups, sideFooter.filter((n) => n !== "设置")];
const titles = ["创作", "资料与工具", "AI 工具", "其他"];
const more = homeItems.filter(
  (item) => !panels.some((group) => group.includes(item)),
);

export function CenterMenu(p: CenterProps) {
  const { app, draft } = p,
    value = draft.value;
  const width = () =>
    windowSize().width <= 820 || p.width() < 560
      ? p.width()
      : (p.width() - 18) / 2;
  const shown = (name: Feature) => !value().hiddenHome.includes(name);
  function toggle(name: Feature) {
    const hidden: Feature[] = value().hiddenHome;
    draft.change({
      hiddenHome: shown(name)
        ? [...hidden, name]
        : hidden.filter((v) => v !== name),
    });
  }
  const item = (name: Feature) => (
    <CenterSwitch
      label={labels[name] ?? name}
      icon={icons[name]}
      on={shown(name)}
      accessibilityLabel={"显示" + (labels[name] ?? name)}
      testID={"settings-menu-" + name}
      run={() => toggle(name)}
    />
  );
  return (
    <View>
      <Text
        class="mb-[18px] text-xs leading-[18px]"
        style={{ ...centerSerif, color: centerColors(app).muted }}
      >
        选择在侧边栏显示的入口。隐藏入口不影响已有内容，「设置」始终保留。
      </Text>
      <View class="flex-row flex-wrap gap-[18px]">
        {panels.map((group, i) => (
          <CenterCard
            title={titles[i]}
            minHeight={226}
            width={width()}
            testID={"settings-menu-group-" + i}
          >
            {group.map(item)}
          </CenterCard>
        ))}
        <CenterCard title="其他入口" width={width()}>
          {app.layout === "desktop" ? (
            <CenterSwitch
              label="显示砚舟附加侧栏和搜索入口"
              testID="settings-desktop-extras"
              on={value().desktopExtras}
              run={() =>
                draft.change({ desktopExtras: !value().desktopExtras })
              }
            />
          ) : null}
          {more
            .filter(
              (name) =>
                app.layout !== "desktop" ||
                value().desktopExtras ||
                !additionalLinks.includes(name),
            )
            .map(item)}
        </CenterCard>
        <CenterCard title="写作台" width={width()}>
          {app.appearance.menus.map((name, index) => (
            <CenterSwitch
              label={name + "入口"}
              testID={"settings-writing-menu-" + index}
              on={!(value().hiddenMenus & (1 << index))}
              run={() =>
                draft.change({
                  hiddenMenus: value().hiddenMenus ^ (1 << index),
                })
              }
            />
          ))}
          <View class="mt-4 gap-3 items-start">
            <Text
              class="text-xs leading-[18px]"
              style={{ color: centerColors(app).muted }}
            >
              隐藏后仍可用 ⌘K 查找功能。设置与搜索始终保留。
            </Text>
            <CenterOption
              label="恢复默认菜单"
              active={false}
              testID="settings-reset-menus"
              run={() =>
                draft.change({
                  hiddenHome: [],
                  hiddenMenus: 0,
                  desktopExtras: false,
                })
              }
              width={120}
            />
          </View>
        </CenterCard>
      </View>
    </View>
  );
}
