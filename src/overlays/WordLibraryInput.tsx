import { interfaceFont } from "../ui/typography";
import { View, signal, type InputRef } from "nsh";
import { Button, Input } from "nsh/base";
import { themes } from "../core/skin";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import type { ApplicationState } from "../state/application";

export function wordColors(app: ApplicationState) {
  const theme = themes[dark() ? "dark" : app.desk.prefs().paperTone];
  return {
    ...theme,
    line: theme.secondary + "38",
    border: theme.secondary + "55",
    field: dark() ? "#18171499" : "#ffffff8c",
    tint: dark() ? "#ffbda9" : theme.accent,
    highlight: dark() ? "#e5b78824" : theme.accent + "10",
  };
}
export function WordLibraryInput(p: {
  app: ApplicationState;
  value: string;
  change: (value: string) => void;
  quick?: boolean;
  compose?: (active: boolean) => void;
  submit?: () => void;
}) {
  const theme = () => wordColors(p.app);
  const focused = signal(false);
  let input: InputRef | undefined;
  return (
    <View
      testID={p.quick ? "wordPickerField" : "wordLibraryField"}
      class="flex-row items-center gap-2 pl-2.5 pr-1 rounded-[5px] border"
      style={{
        height: p.quick ? 36 : 38,
        borderColor: !p.quick && focused() ? theme().tint : theme().inputBorder,
        borderWidth: !p.quick && focused() ? 2 : 1,
        backgroundColor: theme().field,
      }}
    >
      {p.quick && focused() ? (
        <View
          class="absolute -inset-[4px] border-2 rounded-[8px]"
          style={{ borderColor: theme().tint, pointerEvents: "none" }}
        />
      ) : null}
      <Glyph name="search" size={14} color={theme().secondary} />
      <Input
        class="flex-1 h-8 text-sm"
        style={{
          fontFamily: interfaceFont,
          color: theme().ink,
          placeholderColor: theme().secondary,
        }}
        ref={(ref) => {
          input = ref;
        }}
        autoFocus={!!p.quick}
        onFocus={() => focused.set(true)}
        onBlur={() => focused.set(false)}
        accessibilityLabel={p.quick ? "搜索词条" : "搜索词库"}
        testID={p.quick ? "wordPickerSearch" : "wordLibrarySearch"}
        placeholder="搜索词条、拼音或首字母"
        value={p.value}
        onChange={(e) => p.change(e.value)}
        onCompositionChange={(e) => p.compose?.(e.composing)}
        submitBehavior="submit"
        onSubmit={() => p.submit?.()}
      />
      {p.value ? (
        <Button
          accessibilityLabel="清空词条搜索"
          class={
            "w-6 h-6 items-center justify-center rounded hover:bg-[#86725e1c]" +
            feedback
          }
          onPress={() => {
            p.change("");
            input?.focus();
          }}
        >
          <Glyph name="close" size={13} color={theme().secondary} />
        </Button>
      ) : null}
    </View>
  );
}
