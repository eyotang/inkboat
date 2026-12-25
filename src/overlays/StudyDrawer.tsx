import { Scroll, Text, View, windowSize, keymap, cleanup, type JSX } from "nsh";
import { Button, Dialog } from "nsh/base";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
const main = "text-[#322a23] dark:text-[#f3ede4]";
export function StudyDrawer(p: {
  id: "studyReport" | "studyPacing" | "studyRecords";
  title: string;
  close: () => void;
  children: JSX.Element;
}) {
  cleanup(
    keymap.bind({ escape: p.close }, { when: "always", overFocused: true }),
  );
  const width = () =>
    Math.min(
      windowSize().width,
      Math.max(340, Math.round(windowSize().width * 0.62)),
    );
  return (
    <Dialog
      closeOnEscape={false}
      open
      accessibilityLabel={p.title}
      backdropClass="bg-[#00000066]"
      backdropTestID={p.id + "Backdrop"}
      class="bg-[#f8f6f0] dark:bg-[#24221f] shadow-xl"
      style={{
        width: width(),
        height: windowSize().height,
        marginLeft: windowSize().width - width(),
      }}
      onOpenChange={(e) => {
        if (!e.open) p.close();
      }}
    >
      <View
        testID={p.id + "Drawer"}
        class="flex-row items-center pt-4 px-5 pb-2"
      >
        <Text class={"flex-1 text-lg font-bold " + main}>{p.title}</Text>
        <Button
          testID={
            p.id === "studyReport"
              ? "closeStudyReport"
              : p.id === "studyRecords"
                ? "closeStudyRecords"
                : "closeStudyPacing"
          }
          accessibilityLabel={"关闭" + p.title}
          class={
            "w-8 h-8 rounded-md items-center justify-center hover:bg-[#93867a22]" +
            feedback
          }
          onPress={p.close}
        >
          <Glyph
            name="close"
            size={16}
            color={dark() ? "#dfd4c9" : "#645d53"}
          />
        </Button>
      </View>
      <Scroll testID={p.id + "Body"} class="flex-1">
        <View class="px-6 pb-11">{p.children}</View>
      </Scroll>
    </Dialog>
  );
}
