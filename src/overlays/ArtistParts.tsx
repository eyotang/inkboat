import { interfaceFont } from "../ui/typography";
import { Text, View, windowSize } from "nsh";
import { Button } from "nsh/base";
import { themes } from "../core/skin";
import type { ApplicationState } from "../state/application";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";

export type ArtistProps = { app: ApplicationState };
export const wide = () => windowSize().width > 980;
export const compact = () => windowSize().width < 510;
export const theme = (app: ApplicationState) =>
  themes[dark() ? "dark" : app.desk.prefs().paperTone];
export const accent = (app: ApplicationState) =>
  dark() ? "#ffbca5" : theme(app).accent;
export const serif = { fontFamily: interfaceFont };
export const panel =
  "border rounded-2xl border-[#ddd9d1] dark:border-[#484139]";
export const divider = "border-[#ddd9d1] dark:border-[#484139]";
export const note = "text-xs leading-[17px] text-[#655e56] dark:text-[#c9c1b5]";
export const panelStyle = (app: ApplicationState) => ({
  backgroundColor: theme(app).surface + "f5",
  boxShadow: "0px 4px 10px #241f1b14",
});
export const previewBox =
  "overflow-hidden border items-center justify-center bg-[#e8e5de59] dark:bg-[#18171477] " +
  divider;

type Tone = "primary" | "accent" | "ghost" | "danger" | "outline";
export function ArtistButton(
  p: ArtistProps & {
    label: string;
    id?: string;
    tone?: Tone;
    small?: boolean;
    disabled?: boolean;
    run: () => void;
  },
) {
  const primary = () => p.tone === "primary" || p.tone === "danger";
  const color = () =>
    primary()
      ? "#fffdf8"
      : p.disabled
        ? dark()
          ? "#aaa395"
          : "#6b7280"
        : p.tone === "accent"
          ? accent(p.app)
          : theme(p.app).secondary;
  const background = () =>
    p.disabled && primary()
      ? dark()
        ? "#59534c"
        : "#9ca3af"
      : p.tone === "primary"
        ? theme(p.app).accent
        : p.tone === "danger"
          ? "#a63f32"
          : undefined;
  const surface = () => {
    if (primary()) return "border-transparent hover:opacity-90";
    if (p.disabled)
      return "bg-[#6b72801c] border-[#6b728048] dark:border-[#968b7444]";
    if (p.tone === "accent")
      return "bg-[#ffffff99] border-[#b4530933] hover:bg-[#ad67431a] dark:bg-[#4d3934]";
    if (p.tone === "ghost")
      return "border-transparent hover:bg-[#96867517] hover:border-[#998e7860]";
    return "bg-[#fbfaf688] dark:bg-[#26242088] border-[#b8b1a7] dark:border-[#756d5f] hover:bg-[#96867517] hover:border-[#998e78]";
  };
  return (
    <Button
      testID={p.id}
      class={
        "rounded-md border justify-center items-center " +
        (p.small ? "h-8 px-3 " : "h-[38px] px-5 ") +
        surface() +
        feedback
      }
      style={{
        backgroundColor: background(),
        minWidth: (p.small ? 26 : 42) + p.label.length * (p.small ? 12 : 14),
        boxShadow:
          primary() && !p.disabled ? "0px 4px 6px #00000012" : undefined,
      }}
      disabled={p.disabled}
      onPress={() => p.run()}
    >
      <Text style={{ ...serif, fontSize: p.small ? 12 : 14, color: color() }}>
        {p.label}
      </Text>
    </Button>
  );
}

export function ArtistTab(
  p: ArtistProps & {
    id: string;
    label: string;
    active: boolean;
    small?: boolean;
    disabled?: boolean;
    run: () => void;
  },
) {
  return (
    <Button
      testID={"artist-" + p.id}
      selected={p.active}
      style={{
        minWidth: (p.small ? 12 : 8) + p.label.length * (p.small ? 12 : 13),
      }}
      disabled={p.disabled}
      class={
        "justify-center items-center rounded-lg hover:bg-[#96867512] " +
        (p.small ? "px-1.5 h-[33px]" : "px-1 h-[35px]") +
        feedback
      }
      onPress={() => p.run()}
    >
      <Text
        class="font-bold"
        style={{
          ...serif,
          fontSize: p.small ? 12 : 13,
          color: p.active ? theme(p.app).ink : theme(p.app).secondary,
        }}
      >
        {p.label}
      </Text>
      {p.active ? (
        <View
          class="absolute left-0.5 right-0.5 bottom-0 h-0.5 rounded-full"
          style={{ backgroundColor: accent(p.app) }}
        />
      ) : null}
    </Button>
  );
}

export function ArtistHeading(
  p: ArtistProps & { label: string; preview?: boolean },
) {
  return (
    <View class="flex-row gap-2.5 items-center h-[22px] mb-2.5">
      <Glyph
        name={p.preview ? "image" : "penToSquare"}
        size={16}
        color={accent(p.app)}
      />
      <Text
        class="font-bold text-base"
        style={{ ...serif, color: theme(p.app).ink }}
      >
        {p.label}
      </Text>
    </View>
  );
}

export function ArtistEmpty(
  p: ArtistProps & { label: string; hint: string; history?: boolean },
) {
  return (
    <View class="gap-1.5 items-center justify-center">
      <Glyph
        name="images"
        size={p.history ? 20 : 18}
        color={theme(p.app).secondary}
      />
      <Text
        class="font-bold text-base"
        style={{ ...serif, color: theme(p.app).ink }}
      >
        {p.label}
      </Text>
      <Text class={note} style={serif}>
        {p.hint}
      </Text>
    </View>
  );
}
