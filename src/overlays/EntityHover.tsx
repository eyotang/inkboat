import { interfaceFont } from "../ui/typography";
import { View, Text, Scroll, signal, windowSize } from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { dark, feedback } from "../ui/Action";
import { themes } from "../core/skin";
export function EntityHover(p: { app: ApplicationState }) {
  const { app } = p,
    m = app.entities;
  const theme = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const h = signal(132);
  const place = () => {
    const { width: w, height } = windowSize(),
      width = Math.min(320, w - 24),
      r = m.hover()?.box;
    if (!r) return { width, top: 12, left: 12 };
    const below = r.bottom + 10;
    const flip = below + Math.max(h(), 180) > height && r.top > 180;
    return {
      width,
      left: Math.min(
        w - width - 12,
        Math.max(12, (r.left + r.right - width) / 2),
      ),
      top: Math.max(
        12,
        Math.min(height - h() - 12, flip ? r.top - 10 - h() : below),
      ),
    };
  };
  const ink = () => ({ fontFamily: interfaceFont, color: theme().ink });
  const muted = () => ({ fontFamily: interfaceFont, color: theme().secondary });
  return (
    <View
      class="absolute border rounded-lg shadow-xl p-3 gap-2.5"
      testID="entityHover"
      onLayout={(e) => h.set(e.bounds.size.height)}
      onMouseEnter={m.keep}
      onMouseMove={m.keep}
      onMouseLeave={m.leave}
      style={{
        ...place(),
        backgroundColor: theme().surface,
        zIndex: 3400,
        borderColor: theme().secondary + "38",
      }}
    >
      <View class="flex-row items-center gap-2">
        <Text class="font-bold line-clamp-1 flex-1" style={ink()}>
          {m.hover()?.group.name}
        </Text>
        {m.items().length > 1 ? (
          <Text class="text-xs" style={muted()}>
            {m.items().length}条关联
          </Text>
        ) : null}
        <Button
          testID="dismissEntity"
          class={
            "rounded border border-[#a9988059] px-2 h-6 justify-center hover:bg-[#a37c6a14]" +
            feedback
          }
          onPress={m.dismiss}
        >
          <Text class="text-xs" style={muted()}>
            取消绑定
          </Text>
        </Button>
      </View>
      <Scroll style={{ maxHeight: Math.min(windowSize().height / 2, 360) }}>
        <View class="gap-2.5">
          <Each of={m.items()}>
            {(row, i) => (
              <View
                class={
                  "gap-1.5 " + (i() ? "pt-2.5 border-t border-[#97846836]" : "")
                }
              >
                <View class="flex-row gap-2 items-center">
                  <Text
                    class="font-bold text-sm line-clamp-1 shrink"
                    style={ink()}
                  >
                    {row().name}
                  </Text>
                  <Text
                    class="text-xs px-1 rounded"
                    style={{
                      color:
                        row().kind === "角色"
                          ? dark()
                            ? "#ffbb78"
                            : "#9e490d"
                          : dark()
                            ? "#6ed6cd"
                            : "#0f766e",
                      backgroundColor:
                        row().kind === "角色" ? "#d9770620" : "#14b8a61a",
                    }}
                  >
                    {row().kind}
                  </Text>
                  <Text class="text-xs" style={muted()}>
                    {row().label}
                  </Text>
                </View>
                <Text
                  class={
                    "text-[13px] leading-5" +
                    (row().summary ? "" : " opacity-60")
                  }
                  style={muted()}
                >
                  {row().summary || "暂无详情"}
                </Text>
              </View>
            )}
          </Each>
        </View>
      </Scroll>
    </View>
  );
}
