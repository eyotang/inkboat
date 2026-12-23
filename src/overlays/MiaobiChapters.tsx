import { interfaceFont } from "../ui/typography";
import {
  Overlay,
  View,
  Text,
  Scroll,
  computed,
  signal,
  windowSize,
  type ViewRef,
  type Signal,
  type InputRef,
} from "nsh";
import { Button, Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { themes } from "../core/skin";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";

export function MiaobiChapters(p: {
  app: ApplicationState;
  anchor: ViewRef;
  query: Signal<string>;
  close: () => void;
}) {
  const { app, query } = p,
    m = app.miaobi;
  const theme = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const rows = computed(() => m.availableChapters(query()));
  const serif = { fontFamily: interfaceFont };
  const focus = signal(false);
  let field: InputRef | undefined;
  function dismiss() {
    if (!app.closing.composing()) p.close();
  }
  return (
    <Overlay
      anchor={p.anchor}
      placement="top"
      align="start"
      margin={6}
      offset={8}
      onPressOutside={dismiss}
      onCancel={dismiss}
    >
      <View
        testID="miaobiChapterPicker"
        class="border rounded-xl p-6 gap-2.5 shadow-md"
        style={{
          width: 260,
          backgroundColor: theme().surface,
          borderColor: theme().divider,
        }}
      >
        <View
          class="flex-row items-center rounded border px-2 h-6"
          style={{
            backgroundColor: theme().input,
            borderColor: focus() ? theme().accent : theme().inputBorder,
          }}
        >
          <Input
            testID="miaobiSearch"
            autoFocus
            ref={(r) => {
              field = r;
            }}
            class="flex-1 text-xs h-[22px]"
            style={{ ...serif, color: theme().ink }}
            placeholder="搜索章节"
            value={query()}
            onChange={(e) => query.set(e.value)}
            onFocus={() => focus.set(true)}
            onBlur={() => focus.set(false)}
            onCompositionChange={(e) => app.closing.composing.set(e.composing)}
          />
          {query() ? (
            <Button
              accessibilityLabel="清空章节搜索"
              class={"w-4 h-5 items-center justify-center" + feedback}
              onPress={() => {
                query.set("");
                field?.focus();
              }}
            >
              <Glyph name="circleXmark" size={12} color={theme().secondary} />
            </Button>
          ) : null}
        </View>
        <Scroll
          testID="miaobiChapterList"
          style={{
            height: Math.min(180, Math.max(70, windowSize().height - 435)),
          }}
        >
          {rows().length ? null : (
            <Text
              class="p-1.5 text-sm"
              style={{ ...serif, color: theme().secondary }}
            >
              暂无可引用章节
            </Text>
          )}
          <Each of={rows()} key={(ch) => ch}>
            {(ch, i) => (
              <Button
                testID={"miaobiChapter-" + i()}
                class={
                  "flex-row items-center gap-2 p-1.5 rounded-md hover:bg-[#98897018]" +
                  feedback
                }
                onPress={() => {
                  if (app.closing.flush()) m.include(ch());
                }}
              >
                <Glyph name="note" size={14} color={theme().ink} />
                <Text
                  class="flex-1 text-sm line-clamp-1"
                  style={{ ...serif, lineHeight: 20, color: theme().ink }}
                >
                  {rows()[i()]?.title}
                </Text>
                <Text
                  class="text-xs"
                  style={{
                    ...serif,
                    color: dark() ? "#ffb198" : theme().accent,
                  }}
                >
                  引用
                </Text>
              </Button>
            )}
          </Each>
        </Scroll>
      </View>
    </Overlay>
  );
}
