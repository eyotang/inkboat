import { interfaceFont } from "../ui/typography";
import { Image, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { Action, dark, feedback } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import { characters, petSizes } from "../core/pets";
import { themes } from "../core/skin";

export function PetSettings(p: { app: ApplicationState }) {
  const { app } = p;
  const { assets, ready, prefs, change, error, resetPosition } = app.panes.pet;
  const colors = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const width = signal(640);
  const ink = "text-sm text-[#322920] dark:text-[#efe8db]";
  const small = "text-xs text-[#685f54] dark:text-[#d1c6bb]";
  const card =
    "items-center flex-row p-5 min-h-[91px] gap-4 rounded-lg border border-[#998e783b]";
  const heading = (number: string, title: string) => (
    <View class="flex-row items-center gap-2">
      <View
        class="rounded-md w-5 h-5 items-center justify-center"
        style={{ backgroundColor: colors().accent + "13" }}
      >
        <Text class="font-bold text-xs" style={{ color: colors().accent }}>
          {number}
        </Text>
      </View>
      <Text
        class="font-bold text-base"
        style={{ fontFamily: interfaceFont, color: colors().ink }}
      >
        {title}
      </Text>
    </View>
  );
  const toggle = (
    id: string,
    key: "enabled" | "bubbles" | "reducedMotion",
    label: string,
    description: string,
  ) => (
    <Button
      testID={id}
      accessibilityLabel={label}
      selected={prefs()[key]}
      disabled={!ready()}
      class={card + feedback}
      style={{
        backgroundColor: colors().surface,
        opacity: ready() ? 1 : 0.65,
        boxShadow: "0px 8px 24px #3329190f",
      }}
      onPress={() => change({ [key]: !prefs()[key] })}
    >
      <View class="gap-1.5 flex-1">
        <Text class={ink}>{label}</Text>
        <Text class={small} style={{ lineHeight: 20 }}>
          {description}
        </Text>
      </View>
      <View
        class="w-10 h-5 rounded-full justify-center px-0.5"
        style={{
          backgroundColor: prefs()[key] ? colors().accent : "#999692",
          alignItems: prefs()[key] ? "flex-end" : "flex-start",
        }}
      >
        <View class="w-4 h-4 rounded-full bg-white" />
      </View>
    </Button>
  );
  const choice = (item: (typeof characters)[number]) => {
    const selected = () => prefs().character === item.id;
    return (
      <Button
        testID={"pet-" + item.id}
        selected={selected()}
        disabled={!ready()}
        accessibilityLabel={item.name}
        class={
          "flex-1 border rounded-lg items-center py-[18px] px-2 gap-2 hover:opacity-85" +
          feedback
        }
        style={{
          backgroundColor: selected()
            ? colors().accent + "1c"
            : colors().surface,
          borderColor: selected() ? colors().accent : "#998e7844",
        }}
        onPress={() => change({ character: item.id })}
      >
        <Image
          src={assets()?.[item.id].portrait}
          class="w-full h-[118px]"
          style={{
            objectFit: "contain",
            imageRendering: item.id === "robot" ? "pixelated" : "auto",
          }}
        />
        <Text class={ink}>{item.name}</Text>
        <Text class={small}>{item.style}</Text>
        {selected() ? (
          <Text
            class="absolute top-2 right-3 font-bold"
            style={{ color: dark() ? "#ffb68c" : colors().accent }}
          >
            ✓
          </Text>
        ) : null}
      </Button>
    );
  };
  const columns = () => (width() >= 568 ? 4 : width() >= 224 ? 2 : 1);
  return (
    <View class="gap-6" onLayout={(e) => width.set(e.bounds.size.width)}>
      <View class="gap-3">
        {heading("1", "桌面陪伴")}
        {toggle(
          "petEnabled",
          "enabled",
          "显示桌宠",
          "独立显示在桌面，可自由拖动。右键菜单可以隐藏。",
        )}
        {error() ? (
          <Text class="text-sm text-[#bd302c] dark:text-[#ffa599]">
            {error()}
          </Text>
        ) : null}
      </View>
      <View class="gap-4">
        {heading("2", "选择伙伴")}
        {Array.from({ length: characters.length / columns() }, (_, i) => (
          <View class="flex-row gap-4">
            {characters.slice(i * columns(), (i + 1) * columns()).map(choice)}
          </View>
        ))}
      </View>
      <View class="gap-3.5">
        {heading("3", "显示与互动")}
        <View
          class={card}
          style={{
            backgroundColor: colors().surface,
            flexDirection: width() < 476 ? "column" : "row",
            alignItems: width() < 476 ? "stretch" : "center",
          }}
        >
          <View class={width() < 476 ? "gap-1.5" : "gap-1.5 flex-1"}>
            <Text class={ink}>桌宠大小</Text>
            <Text class={small}>调整角色大小，不改变桌面缩放。</Text>
          </View>
          <View class="flex-row flex-wrap gap-2">
            {petSizes.map((size, i) => (
              <Action
                label={["小", "标准", "大"][i]}
                compact={width() < 400}
                selected={prefs().size === size}
                disabled={!ready()}
                run={() => change({ size })}
              />
            ))}
          </View>
        </View>
        {toggle(
          "petBubbles",
          "bubbles",
          "状态气泡",
          "显示码字目标与任务提示，点击可回到对应页面。",
        )}
        {toggle(
          "petMotion",
          "reducedMotion",
          "减少动态效果",
          "保留状态姿势，停止循环动作。专注模式会自动安静陪伴。",
        )}
        <View class="flex-row">
          <Action
            label="重置到桌面右下角"
            disabled={!prefs().enabled}
            run={resetPosition}
          />
        </View>
      </View>
    </View>
  );
}
