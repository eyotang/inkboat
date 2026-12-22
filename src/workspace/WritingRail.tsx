import { Scroll, View, Text, windowSize } from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { dark, feedback } from "../ui/Action";
import { colors } from "./Skin";
import {
  WritingGlyph,
  writingSelection,
  type WritingIcon,
} from "./WritingStyle";

const tools = [
  ["妙笔", "wand"],
  ["预览", "phone"],
  ["大纲", "contents"],
  ["角色", "users"],
  ["设定", "gear"],
  ["时间线", "timeline"],
  ["故事线", "diagram"],
  ["词库", "notebook"],
  ["灵感", "bulb"],
] as const satisfies readonly (readonly [string, WritingIcon])[];
type Tool = (typeof tools)[number][0];

export function WritingRail(p: { app: ApplicationState }) {
  const app = p.app;
  const selected = (name: Tool) => app.writingPanels.active() === name;
  const choose = app.writingPanels.toggle;
  return (
    <View
      class="w-12 border-l border-[#988e7e40]"
      style={{
        backgroundColor: colors(app).bar + "73",
        borderColor: colors(app).divider,
      }}
    >
      <Scroll class="flex-1">
        <View
          class="py-2"
          style={{
            gap: Math.min(16, Math.max(5, (windowSize().height - 472) / 8)),
          }}
        >
          {tools.map(([name, icon]) => (
            <Button
              selected={selected(name)}
              class={
                "items-center justify-center gap-1 hover:bg-[#978a781d]" +
                feedback
              }
              testID={"rail-" + name}
              accessibilityLabel={name === "设定" ? "设定资料" : name}
              style={{
                height: name === "词库" ? 50 : 42,
                backgroundImage: selected(name)
                  ? writingSelection(app)
                  : undefined,
              }}
              onPress={() => choose(name)}
            >
              {name === "大纲" ? (
                <View
                  class="absolute w-6 h-px bg-[#8080801a]"
                  style={{ top: -8 }}
                />
              ) : null}
              {selected(name) ? (
                <View
                  class="absolute right-0 top-0 bottom-0 w-0.5"
                  style={{ backgroundColor: colors(app).ink }}
                />
              ) : null}
              <WritingGlyph
                name={icon}
                size={name === "词库" ? 19 : 16}
                color={
                  selected(name) && !dark()
                    ? colors(app).accent
                    : colors(app).secondary
                }
              />
              <Text
                style={{
                  fontSize: 9,
                  fontWeight: selected(name) ? "bold" : "normal",
                  color: selected(name)
                    ? colors(app).ink
                    : colors(app).secondary,
                }}
              >
                {name}
              </Text>
            </Button>
          ))}
        </View>
      </Scroll>
    </View>
  );
}
