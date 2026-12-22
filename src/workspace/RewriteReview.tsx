import { Scroll, Text, View, computed, signal, windowSize, cleanup } from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import type { SelectionBox, EditorFrame } from "../core/selectionPlacement";
import { Glyph } from "../ui/Glyph";
import { dark, feedback } from "../ui/Action";
import { colors } from "./Skin";

const palette = {
  new: ["#f4e5c9eb", "#a63f32", "#4c6a52", "#ddd9d1", "#e8e5de"],
  yellow: ["#e4e9dceb", "#9e3f2f", "#526b4c", "#d8c9b3", "#ded0b8"],
  green: ["#f1dfc0eb", "#a04435", "#4c684b", "#d0d4c9", "#d8dccf"],
  dark: ["#3a2d20eb", "#c35a47", "#788a6a", "#38352f", "#2b2924"],
};
export function reviewColors(app: ApplicationState) {
  const [highlight, danger, success, border, panel] =
    palette[dark() ? "dark" : app.desk.prefs().paperTone];
  return { highlight, danger, success, border, panel };
}

export function RewriteReview(p: {
  app: ApplicationState;
  box: () => SelectionBox | undefined;
  frame: () => EditorFrame;
  move: (at: number) => void;
}) {
  const { app } = p,
    review = app.rewriteReview;
  const theme = () => colors(app);
  const accent = () => (dark() ? "#ffb39b" : theme().accent);
  const paint = () => reviewColors(app);
  const measured = signal(104);
  // Native text coordinates are valid after the first layout of the new doc.
  const laidOut = signal(false);
  const frameId = requestAnimationFrame(() => laidOut.set(true));
  cleanup(() => cancelAnimationFrame(frameId));
  const placement = computed(() => {
    laidOut();
    const frame = p.frame(),
      box = p.box();
    const width = Math.min(380, windowSize().width - 20);
    const { x, y, height } = box?.first ?? { x: 0, y: 0, height: 0 };
    const bottom = box?.last ?? { y: 0, height: 0 };
    // Unlike the selection menu the anchor includes the highlight's rule.
    const below = frame.top + y + height + 11.5;
    const fit = below + measured() <= frame.height;
    return {
      left:
        Math.max(
          10,
          Math.min(frame.left + x, windowSize().width - width - 10),
        ) - frame.left,
      top: Math.max(0, fit ? below : frame.top + y - 10 - measured()),
      width,
      display:
        box && bottom.y + bottom.height >= 0 && frame.top + y <= frame.height
          ? ("flex" as const)
          : ("none" as const),
    };
  });
  function finish(discard: boolean) {
    if (app.closing.composing() || app.remote.pending()) return;
    const chapter = app.session.c(),
      at = review.finish(discard),
      body = chapter.body;
    if (at === undefined) return;
    queueMicrotask(() => {
      if (
        app.session.ready() &&
        !app.navigation.shelf() &&
        chapter === app.session.c() &&
        body === chapter.body &&
        !app.closing.composing()
      )
        p.move(at);
    });
  }
  const choice = (discard: boolean) => {
    const label = discard ? "废弃" : "采纳";
    const ink = () => (discard ? paint().danger : "#ffffff");
    return (
      <Button
        class={
          "flex-row items-center justify-center border rounded-[4px] gap-1 h-[26.5px] hover:opacity-80" +
          feedback
        }
        style={{
          width: discard ? 63 : 64.5,
          borderColor: discard ? paint().danger : paint().success,
          backgroundColor: discard ? "#00000000" : paint().success,
        }}
        accessibilityLabel={label}
        testID={discard ? "reviewDiscard" : "reviewAccept"}
        onPress={() => finish(discard)}
      >
        <Glyph name={discard ? "close" : "tick"} size={12} color={ink()} />
        <Text class="text-xs" style={{ color: ink() }}>
          {label}
        </Text>
      </Button>
    );
  };
  return (
    <View
      testID="rewriteReview"
      class="absolute flex-col border rounded-lg overflow-hidden shadow-lg"
      onLayout={(e) => {
        const h = e.bounds.size.height;
        if (h > 0) measured.set(h);
      }}
      style={{
        ...placement(),
        flexDirection: "column",
        backgroundColor: theme().surface,
        borderColor: accent(),
      }}
    >
      <Scroll style={{ maxHeight: 149, backgroundColor: paint().panel + "59" }}>
        <View class="px-3 pt-[10px] pb-[9.5px] gap-[6px] w-full">
          <Text
            class="text-[11px] h-[15px] font-bold"
            style={{ color: theme().secondary }}
          >
            修改前 (Original):
          </Text>
          <Text
            class="text-[13px] line-through"
            testID="reviewOriginal"
            style={{ color: theme().ink, opacity: 0.7, lineHeight: 19.5 }}
          >
            {review.active()?.original ?? ""}
          </Text>
        </View>
      </Scroll>
      <View
        class="border-t flex-row items-center gap-2 px-3 py-2"
        style={{
          backgroundColor: paint().panel + "99",
          borderColor: paint().border,
        }}
      >
        <View class="flex-1 flex-row items-center gap-1">
          <Glyph name="microchip" size={13} color={accent()} />
          <Text class="text-xs font-semibold" style={{ color: accent() }}>
            AI 已修改
          </Text>
        </View>
        {choice(true)}
        {choice(false)}
      </View>
    </View>
  );
}
