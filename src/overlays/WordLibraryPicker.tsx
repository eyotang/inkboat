import { interfaceFont } from "../ui/typography";
import {
  View,
  Scroll,
  Text,
  computed,
  signal,
  keymap,
  effect,
  windowSize,
  type ViewRef,
} from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import {
  sourceLabel,
  searchWordLibrary,
  type WordLibraryEntry,
} from "../core/wordLibrary";
import { feedback } from "../ui/Action";
import { wordColors, WordLibraryInput } from "./WordLibraryInput";

type Props = { app: ApplicationState };
function Choices(p: Props) {
  const { app } = p,
    m = app.wordLibrary,
    theme = () => wordColors(app);
  const query = signal(""),
    index = signal(0),
    composing = signal(false);
  const results = computed(() =>
    searchWordLibrary(m.entries(), query()).slice(0, 50),
  );
  const refs: ViewRef[] = [];
  const active = () => Math.max(0, Math.min(results().length - 1, index()));
  const close = (focus = true) => {
    m.close();
    if (focus) app.manuscript.focus();
  };
  function insert(entry = results()[active()]) {
    if (entry && !composing() && m.visible() && !app.workflow.actionLocked())
      m.insert(entry, app.manuscript.insert, true);
  }
  function move(step: number) {
    index.set(Math.max(0, Math.min(results().length - 1, active() + step)));
    refs[active()]?.reveal({ vertical: "nearest", animated: false });
  }
  effect(() => {
    if (!composing())
      return keymap.bind(
        {
          escape: () => close(),
          tab: () => close(false),
          down: () => move(1),
          up: () => move(-1),
          enter: () => insert(),
        },
        { when: "always", overFocused: true },
      );
  });
  const box = computed(() => {
    const { width: w, height: h } = windowSize();
    const width = Math.min(360, w - 24),
      height = Math.min(
        350,
        h - 24,
        154 +
          (results().length ? results().length * 41.5 : 42.8) +
          (m.message() ? 25 : 0),
      );
    const point = m.caret();
    const x = point?.x ?? (w - width) / 2;
    const maxHeight = Math.min(350, h - 24);
    const y = point
      ? point.y + point.height + 8 + maxHeight <= h
        ? point.y + point.height + 8
        : point.y - maxHeight - 8
      : (h - height) / 2;
    return {
      width,
      height,
      left: Math.max(12, Math.min(w - width - 12, x)),
      top: Math.max(12, Math.min(h - height - 12, y)),
    };
  });
  const option = (entry: WordLibraryEntry, i: number) => (
    <View
      ref={(r) => {
        refs[i] = r;
      }}
    >
      <Button
        testID={"wordChoice-" + i}
        accessibilityLabel={"插入" + entry.text}
        disabled={app.workflow.actionLocked()}
        selected={active() === i}
        class={
          "flex-row items-center gap-3 px-2.5 min-h-[41.5px] rounded hover:bg-[#96704b18]" +
          feedback
        }
        style={{
          backgroundColor: active() === i ? theme().highlight : undefined,
        }}
        onPress={() => insert(entry)}
      >
        <Text
          class="flex-1"
          style={{
            fontSize: 17,
            fontWeight: 500,
            lineHeight: 25.5,
            fontFamily: interfaceFont,
            color: theme().ink,
          }}
        >
          {entry.text}
        </Text>
        <Text
          class="max-w-24 line-clamp-1 text-[13px]"
          style={{ color: theme().secondary }}
        >
          {sourceLabel(entry)}
        </Text>
        <Text
          class="w-[18px] text-lg leading-[18px]"
          style={{ color: theme().tint }}
        >
          {active() === i ? "←" : ""}
        </Text>
      </Button>
    </View>
  );
  return (
    <View class="absolute inset-0" style={{ zIndex: 4300 }}>
      <Button
        class="absolute inset-0"
        accessibilityLabel="退出快捷取词"
        onPress={() => close(false)}
      />
      <View
        testID="wordLibraryPicker"
        class="absolute rounded-md p-[14px] border shadow-lg"
        style={{
          ...box(),
          backgroundColor: theme().surface,
          borderColor: theme().border,
        }}
      >
        <View
          testID="wordPickerHeader"
          class="flex-row items-center justify-between mb-3 mx-0.5"
        >
          <Text
            style={{
              fontSize: 18,
              fontFamily: interfaceFont,
              fontWeight: 600,
              lineHeight: 27,
              color: theme().ink,
            }}
          >
            快捷取词
          </Text>
          <Button
            accessibilityLabel="关闭取词"
            class={
              "px-1.5 py-0.5 border rounded hover:bg-[#94705a17]" + feedback
            }
            style={{
              borderColor: theme().border,
              backgroundColor: theme().field,
            }}
            onPress={() => close()}
          >
            <Text
              class="text-xs leading-[18px]"
              style={{ color: theme().secondary }}
            >
              Esc
            </Text>
          </Button>
        </View>
        <WordLibraryInput
          app={app}
          quick
          value={query()}
          change={(v) => {
            query.set(v);
            index.set(0);
          }}
          compose={composing.set}
          submit={() => insert()}
        />
        {m.message() ? (
          <Text class="mt-1 text-[13px]" style={{ color: theme().tint }}>
            {m.message()}
          </Text>
        ) : null}
        <Scroll class="flex-1 mt-2.5">
          {results().length ? (
            results().map(option)
          ) : (
            <Text
              testID="wordPickerEmpty"
              class="text-[13px] leading-[21px] mt-1.5 mb-4 mx-0.5"
              style={{ color: theme().secondary }}
            >
              {m.entries().length
                ? "没有匹配的词条"
                : "暂无词条，可在右侧“词库”中添加"}
            </Text>
          )}
        </Scroll>
        <View
          testID="wordPickerFooter"
          class="border-t flex-row items-center justify-between mt-2.5 pt-2.5 mx-0.5 h-[29px]"
          style={{ borderColor: theme().line }}
        >
          {["↑↓ 选择", "Enter 插入", "Esc 关闭"].map((label) => (
            <Text
              class="text-xs"
              style={{ fontFamily: interfaceFont, color: theme().secondary }}
            >
              {label}
            </Text>
          ))}
        </View>
      </View>
    </View>
  );
}
export function WordLibraryPicker(p: Props) {
  const m = p.app.wordLibrary;
  effect(() => {
    if (m.visible() && (p.app.navigation.shelf() || p.app.navigation.panel()))
      m.close();
  });
  return <>{m.visible() ? <Choices app={p.app} /> : null}</>;
}
