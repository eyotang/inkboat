import { type ScrollRef, Scroll, View, Text, windowSize, fontScale } from "nsh";
import { Button, Input } from "nsh/base";
import { mix, themes } from "../core/skin";
import type { ApplicationState } from "../state/application";
import { Glyph } from "../ui/Glyph";
import { icons } from "../ui/navigation";
import { dark } from "../ui/Action";

type Props = {
  app: ApplicationState;
  choose(index: number): void;
  reveal: (() => void)[];
};

export function GlobalSearch(p: Props) {
  const m = p.app.palette;
  let list: ScrollRef | undefined;
  const colors = () => themes[dark() ? "dark" : p.app.desk.prefs().paperTone];
  const paper = () => mix(colors().paper, "#ffffff", 0.06);
  const accent = () =>
    dark() ? mix(colors().accent, "#fff0e5", 0.55) : colors().accent;
  const rows = () => m.results();
  const section = (i: number) =>
    i === 0 || (!rows()[i].feature && !!rows()[i - 1].feature);
  const height = () => {
    const count = rows().length;
    const groups = Number(!!rows()[0]?.feature) + Number(!!rows().at(-1)?.id);
    return Math.min(
      Math.floor(windowSize().height * 0.56),
      54 + 16 + (count ? 38 * count + groups * 29 : 76),
    );
  };
  return (
    <View
      class="absolute inset-0 items-center"
      style={{ paddingTop: Math.floor(windowSize().height * 0.2) }}
    >
      <View
        testID="searchBackdrop"
        class="absolute inset-0"
        style={{
          backgroundColor: dark() ? "#00000080" : "#26201a52",
          backdropFilter: "blur(2px)",
          maskImage: "linear-gradient(#fff, #fff)",
        }}
        onPress={m.toggleSearch}
      />
      <View
        testID="globalSearch"
        accessibilityLabel="全局搜索"
        class="overflow-hidden rounded-xl border"
        style={{
          width: Math.min(560, windowSize().width - 48),
          height: height(),
          backgroundColor: paper(),
          borderColor: colors().ink + "24",
          boxShadow:
            "0px 24px 64px " + (dark() ? "#0000008c" : colors().ink + "3d"),
        }}
      >
        <View
          class="flex-row items-center px-4 gap-2.5 border-b h-[52px]"
          style={{ borderColor: colors().ink + "1a" }}
        >
          <Glyph name="search" size={14} color={colors().secondary} />
          <Input
            autoFocus
            testID="globalQuery"
            class="flex-1 h-10"
            style={{
              fontSize: 15,
              color: colors().ink,
              backgroundColor: "transparent",
            }}
            placeholder="搜索作品或功能…"
            value={m.text()}
            onChange={(e) => {
              if (m.search(e.value)) list?.scrollTo({ y: 0, animated: false });
            }}
          />
          <Button
            class="border px-[7px] py-0.5 rounded"
            style={{ borderColor: colors().ink + "29" }}
            onPress={m.toggleSearch}
            accessibilityLabel="关闭搜索"
          >
            <Text style={{ fontSize: 11, color: colors().secondary }}>Esc</Text>
          </Button>
        </View>
        <Scroll
          ref={(ref) => {
            list = ref;
          }}
          testID="globalResults"
          class="flex-1"
        >
          <View class="p-2">
            {rows().map((row, i) => (
              <View>
                {section(i) ? (
                  <View class="h-[29px] px-2.5 justify-center">
                    <Text style={{ fontSize: 11, color: colors().secondary }}>
                      {row.id ? "作品" : "功能"}
                    </Text>
                  </View>
                ) : null}
                <View
                  ref={(ref) => {
                    p.reveal[i] = () =>
                      ref.reveal({ vertical: "nearest", animated: false });
                  }}
                >
                  <Button
                    class="flex-row h-[38px] gap-2.5 px-2.5 rounded-lg items-center"
                    testID={
                      row.id
                        ? "searchBook-" + row.id
                        : "searchFeature-" + row.title
                    }
                    selected={m.cursor() === i}
                    style={{
                      backgroundColor:
                        m.cursor() === i
                          ? mix(paper(), accent(), 0.12)
                          : "transparent",
                    }}
                    onMouseEnter={() => m.cursor.set(i)}
                    onPress={() => p.choose(i)}
                  >
                    <View class="w-[18px] items-center">
                      <Glyph
                        name={row.feature ? icons[row.feature] : "openBook"}
                        size={Math.round(13 * fontScale())}
                        color={m.cursor() === i ? accent() : colors().secondary}
                      />
                    </View>
                    <Text
                      class="flex-1 line-clamp-1"
                      style={{
                        fontSize: 13,
                        color: m.cursor() === i ? accent() : colors().ink,
                      }}
                    >
                      {row.title}
                    </Text>
                    {row.id && m.counts().get(row.id) ? (
                      <Text style={{ fontSize: 11, color: colors().secondary }}>
                        {m.counts().get(row.id)}字
                      </Text>
                    ) : null}
                    {m.cursor() === i ? (
                      <Text
                        testID={"searchActive-" + (row.feature ?? row.id)}
                        style={{ fontSize: 12, color: colors().secondary }}
                      >
                        ↵
                      </Text>
                    ) : null}
                  </Button>
                </View>
              </View>
            ))}
            {!rows().length ? (
              <View class="h-[76px] items-center justify-center">
                <Text style={{ fontSize: 13, color: colors().secondary }}>
                  没有匹配的结果
                </Text>
              </View>
            ) : null}
          </View>
        </Scroll>
      </View>
    </View>
  );
}
