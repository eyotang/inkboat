import { interfaceFont } from "../ui/typography";
import { View, Text, context, type JSX } from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import type { createSettingsDraft } from "../state/settingsDraft";
import { themes } from "../core/skin";
import { dark, feedback } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";

export type CenterProps = {
  app: ApplicationState;
  draft: ReturnType<typeof createSettingsDraft>;
  width: () => number;
};
export const centerColors = (app?: ApplicationState) => {
  const night = dark();
  const palette =
    themes[night ? "dark" : (app?.desk.prefs().paperTone ?? "new")];
  return {
    ink: palette.ink,
    muted: palette.secondary,
    accent: night ? "#e4a591" : palette.accent,
    border: night ? "#ffffff1f" : "#624f3c22",
    surface: palette.surface,
    bg: palette.paper,
    subtle: night ? "#ffffff0c" : "#8567450a",
    control: night ? "#2f2c28" : "#fffefa",
    edge: night ? "#675e52" : "#bdb5ab",
    fill: palette.accent,
  };
};
export const CenterTheme = context<() => ReturnType<typeof centerColors>>(() =>
  centerColors(),
);
export const centerSerif = { fontFamily: interfaceFont };
export function CenterCard(p: {
  title: string;
  icon?: IconName;
  children?: JSX.Element;
  width?: number;
  testID?: string;
  minHeight?: number;
}) {
  const c = CenterTheme();
  return (
    <View
      testID={p.testID}
      class="rounded-lg border p-5"
      style={{
        backgroundColor: c().surface + "e6",
        borderColor: c().border,
        boxShadow: "0px 8px 24px #3329190f",
        width: p.width,
        minHeight: p.minHeight,
      }}
    >
      {p.title ? (
        <View class="flex-row items-center gap-2.5 min-h-[22px]">
          {p.icon ? <Glyph name={p.icon} color={c().fill} size={16} /> : null}
          <Text
            class="font-bold text-base leading-[22px]"
            style={{ ...centerSerif, color: c().ink }}
          >
            {p.title}
          </Text>
        </View>
      ) : null}
      {p.children}
    </View>
  );
}
export function CenterSwitch(p: {
  label: string;
  hint?: string;
  icon?: IconName;
  on: boolean;
  run: () => void;
  testID?: string;
  accessibilityLabel?: string;
  disabled?: boolean;
  roomy?: boolean;
  line?: boolean;
}) {
  const c = CenterTheme();
  return (
    <Button
      testID={p.testID}
      accessibilityLabel={p.accessibilityLabel ?? p.label}
      class={
        "flex-row items-center gap-2 px-3.5 rounded-md hover:bg-[#9276510a] " +
        (p.disabled ? "opacity-50" : "") +
        feedback
      }
      style={{
        minHeight: p.hint ? 68 : p.roomy ? 58 : 48,
        paddingVertical: p.hint ? 11 : 6,
        borderTopWidth: p.line ? 1 : 0,
        borderColor: c().border,
      }}
      disabled={p.disabled}
      selected={p.on}
      onPress={() => p.run()}
    >
      {p.icon ? (
        <View class="w-5 items-center">
          <Glyph
            name={p.icon}
            size={15}
            color={p.roomy ? c().ink : c().muted}
          />
        </View>
      ) : null}
      <View class="flex-1 gap-1">
        <Text
          class={(p.roomy ? "" : "font-bold ") + "text-base leading-[22px]"}
          style={{ ...centerSerif, color: c().ink }}
        >
          {p.label}
        </Text>
        {p.hint ? (
          <Text
            class="text-xs leading-[18px]"
            style={{ ...centerSerif, color: c().muted }}
          >
            {p.hint}
          </Text>
        ) : null}
      </View>
      <View
        class="w-[42px] h-[22px] rounded-full p-0.5 justify-center"
        style={{
          backgroundColor: p.on ? c().fill : "#b6b4ae",
          alignItems: p.on ? "flex-end" : "flex-start",
        }}
      >
        <View
          class="w-[18px] h-[18px] rounded-full bg-white"
          style={{ boxShadow: "0 1px 3px #00000026" }}
        />
      </View>
    </Button>
  );
}
export function CenterOption(p: {
  fontFamily?: string;
  label: string;
  active: boolean;
  run: () => void;
  testID?: string;
  icon?: IconName;
  width?: number;
  disabled?: boolean;
}) {
  const c = CenterTheme();
  return (
    <Button
      testID={p.testID}
      accessibilityLabel={p.label}
      selected={p.active}
      disabled={p.disabled}
      class={
        "min-h-9 rounded-[7px] items-center justify-center hover:opacity-80 " +
        (p.width ? "" : "px-3") +
        feedback
      }
      style={{
        width: p.width,
        borderWidth: p.active ? 2 : 1,
        borderColor: p.active ? c().accent : c().edge,
        backgroundColor: c().control,
      }}
      onPress={() => p.run()}
    >
      {p.icon ? (
        <Glyph
          name={p.icon}
          size={15}
          color={p.active ? c().accent : c().ink}
        />
      ) : (
        <Text
          class="text-[13px]"
          style={{
            fontFamily: p.fontFamily ?? interfaceFont,
            color: p.active ? c().accent : c().ink,
          }}
        >
          {p.label}
        </Text>
      )}
    </Button>
  );
}
