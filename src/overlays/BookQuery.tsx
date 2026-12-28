import { signal, View } from "nsh";
import { Input, Button } from "nsh/base";
import { dark, feedback } from "../ui/Action";
import { interfaceFont } from "../ui/typography";
import { BookIcon, bookShadow } from "./BookArt";
import { themes } from "../core/skin";
import type { ApplicationState } from "../state/application";

const iconButton =
  "w-8 h-8 items-center justify-center rounded hover:bg-[#998e7826]" + feedback;
export function BookQuery(p: {
  app: ApplicationState; id: string; frame: string; label: string; clear: string;
  value: string; change: (value: string) => void; autoFocus?: boolean;
  grow: boolean; minWidth: number;
}) {
  const focused = signal(false);
  const colors = () => themes[dark() ? "dark" : p.app.desk.prefs().paperTone];
  const accent = () => (dark() ? "#ffc1a9" : colors().accent);
  const glass = () => colors().surface + (dark() ? "e6" : "e0");
  return (
    <View
      testID={p.frame}
      class={(p.grow ? "flex-1 " : "") + "flex-row gap-2 h-9 items-center px-2.5 rounded-md border"}
      style={{
        minWidth: p.minWidth,
        backgroundColor: glass(),
        boxShadow: bookShadow,
        borderColor: focused() ? accent() : "#998e785e",
      }}
    >
      <BookIcon icon="search" size={13} />
      <Input
        testID={p.id}
        autoFocus={!!p.autoFocus}
        accessibilityLabel={p.label}
        class="flex-1 h-9 text-sm"
        style={{
          fontFamily: interfaceFont,
          fontSize: 13,
          color: colors().ink,
          placeholderColor: colors().secondary + "bb",
        }}
        placeholder={p.label}
        value={p.value}
        onChange={(e) => p.change(e.value)}
        onFocus={() => focused.set(true)}
        onBlur={() => focused.set(false)}
      />
      {p.value ? (
        <Button
          class={iconButton}
          accessibilityLabel={p.clear}
          onPress={() => p.change("")}
        >
          <BookIcon icon="close" size={12} />
        </Button>
      ) : null}
    </View>
  );
}
