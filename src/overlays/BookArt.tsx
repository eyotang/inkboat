import { Canvas, Image, Text, View, signal, computed, fontScale } from "nsh";
import { coverTitle, coverColors, type CoverLocation } from "../core/bookCover";
import { themes } from "../core/skin";
import { skinImage } from "./Wallpaper";
import { pictures } from "../ui/backgrounds";
import type { ApplicationState } from "../state/application";
import { dark } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { previewCover } from "../core/catalog";
import type { Library } from "../core/library";
const bookGlyphs = {
  search: "search",
  plus: "plus",
  close: "close",
  arrow: "down",
  grid: "grid",
  list: "contents",
  clock: "clock",
  trash: "trash",
  pen: "write",
  nib: "nib",
  refresh: "sync",
  load: "importFile",
  export: "exportFile",
  scissors: "scissors",
  folder: "folder",
  book: "books",
  layers: "layers",
  settings: "gear",
  wand: "wand",
  more: "ellipsis",
  listen: "audio",
  sort: "sort",
  restore: "undo",
  openFolder: "folderOpen",
} as const;
export const bookShadow = "0px 4px 14px #241f1b14";
export const inkSheen = "linear-gradient(135deg, #ffffff36, #ffffff00 42%)";

export function bookDate(time: number) {
  const date = new Date(time);
  if (!time || !Number.isFinite(date.getTime())) return "--";
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    date.getFullYear() +
    "-" +
    pad(date.getMonth() + 1) +
    "-" +
    pad(date.getDate()) +
    " " +
    pad(date.getHours()) +
    ":" +
    pad(date.getMinutes())
  );
}

export function ManuscriptIcon(p: { color: string }) {
  return (
    <Canvas
      class="w-[54px] h-[42px]"
      draw={(ctx) => {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, 5);
        ctx.bezierCurveTo(0, -1.5, 9, -1.5, 9, 5);
        ctx.lineTo(9, 12);
        ctx.lineTo(3, 12);
        ctx.quadraticCurveTo(0, 12, 0, 9);
        ctx.closePath();
        ctx.moveTo(10, 0);
        ctx.lineTo(35, 0);
        ctx.quadraticCurveTo(45, 0, 45, 10);
        ctx.lineTo(45, 27);
        ctx.lineTo(30, 27);
        ctx.quadraticCurveTo(24, 27, 24, 33);
        ctx.bezierCurveTo(24, 41, 12, 41, 12, 33);
        ctx.lineTo(12, 5);
        ctx.quadraticCurveTo(12, 2, 10, 0);
        ctx.moveTo(18, 42);
        ctx.quadraticCurveTo(26, 42, 27, 33);
        ctx.quadraticCurveTo(27, 30, 30, 30);
        ctx.lineTo(52, 30);
        ctx.quadraticCurveTo(55, 30, 54, 33);
        ctx.quadraticCurveTo(52, 42, 43, 42);
        ctx.closePath();
        ctx.fill();
      }}
    />
  );
}
export type BookIconName = keyof typeof bookGlyphs;
export function BookIcon(p: {
  icon: BookIconName;
  size?: number;
  color?: string;
}) {
  return (
    <Glyph
      name={bookGlyphs[p.icon]}
      size={p.size ?? 16}
      color={p.color ?? (dark() ? "#ded5c8" : "#675e54")}
    />
  );
}
type Book = Library["books"][number];
export function BookCover(p: {
  app: ApplicationState;
  item: Book;
  width: number;
  location: CoverLocation | "trash";
}) {
  const failed = signal("");
  const source = computed(() => previewCover(p.item));
  const custom = () => !!source() && failed() !== source();
  const thumbnail = () => p.location === "trash";
  const shelf = () => p.location === "shelf";
  const theme = () => themes[dark() ? "dark" : p.app.desk.prefs().paperTone];
  const colors = computed(() => coverColors(theme(), dark()));
  const layout = computed(() =>
    coverTitle(
      p.item.name,
      p.location === "trash" ? "list" : p.location,
      p.width,
      fontScale(),
    ),
  );
  const id = () => p.location + "-" + p.item.localBookId;
  return (
    <View
      testID={"cover-" + id()}
      class="overflow-hidden"
      style={{
        width: p.width,
        height: Math.floor(p.width * (thumbnail() ? 1.4 : 1.5)),
        borderRadius: thumbnail()
          ? 2
          : shelf()
            ? 12
            : custom()
              ? p.location === "grid"
                ? 6
                : 4
              : 8,
        boxShadow: thumbnail()
          ? "1px 2px 5px #00000026"
          : custom() && !shelf()
            ? "2px 4px 8px #00000026"
            : "0px 10px 22px " +
              theme().ink +
              (p.location === "list" ? "29" : "2e"),
        backgroundColor: colors().paper,
      }}
    >
      {custom() ? (
        <Image
          testID={"image-" + id()}
          src={source()}
          class="absolute inset-0"
          style={{ objectFit: "cover" }}
          onError={() => failed.set(source())}
        />
      ) : thumbnail() ? (
        <Image
          src={pictures[0]}
          class="absolute inset-0"
          style={{ objectFit: "cover" }}
        />
      ) : (
        <View
          class="flex-1 border"
          style={{ borderColor: colors().edge, borderRadius: shelf() ? 12 : 8 }}
        >
          <Image
            testID={"art-" + id()}
            src={skinImage(p.app)}
            class="absolute inset-0"
            style={{
              objectFit: "cover",
              opacity: colors().opacity,
              filter: colors().filter,
            }}
          />
          <View
            class="absolute inset-0"
            style={{ backgroundColor: colors().tint }}
          />
          <View
            class="absolute flex-row items-center justify-end"
            testID={"title-" + id()}
            style={{
              right: layout().right - 1,
              left: layout().right - 1,
              top: layout().top - 1,
              bottom: layout().top - 1,
            }}
          >
            {layout().columns.map((line) => (
              <Text
                class="text-center"
                style={{
                  fontFamily: "Songti SC",
                  color: theme().ink,
                  fontWeight: "800",
                  fontSize: layout().fontSize,
                  width: layout().columnWidth,
                  lineHeight: layout().advance,
                }}
              >
                {line}
              </Text>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}
