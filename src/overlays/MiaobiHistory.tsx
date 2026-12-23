import { interfaceFont } from "../ui/typography";
import { TopCard } from "../ui/TopPrompt";
import { EmptyBox } from "../ui/EmptyBox";
import {
  Overlay,
  type ViewRef,
  View,
  Text,
  Scroll,
  signal,
  cleanup,
  keymap,
  windowSize,
} from "nsh";
import { Button, Input, Tooltip } from "nsh/base";
import type { MiaobiSession } from "../core/miaobi";
import type { ApplicationState } from "../state/application";
import { themes } from "../core/skin";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";

type Props = { app: ApplicationState };
const serif = { fontFamily: interfaceFont };
const theme = (app: ApplicationState) =>
  themes[dark() ? "dark" : app.desk.prefs().paperTone];
const action =
  "items-center justify-center rounded hover:bg-[#9e847323]" + feedback;
export function MiaobiHistory(p: Props & { anchor: ViewRef }) {
  const { app } = p;
  const m = app.miaobi,
    colors = () => theme(app);
  const editing = signal<MiaobiSession | null>(null),
    name = signal(""),
    hover = signal<MiaobiSession | null>(null);
  const close = () => {
    if (app.closing.flush()) m.historyOpen.set(false);
  };
  function commit(item: MiaobiSession) {
    if (editing() !== item || app.closing.composing()) return;
    if (m.rename(item, name())) editing.set(null);
  }
  function cancel() {
    if (app.closing.composing()) return;
    if (editing()) editing.set(null);
    else close();
  }
  function outside() {
    const item = editing();
    if (item) commit(item);
    close();
  }
  return (
    <Overlay
      anchor={p.anchor}
      placement="bottom"
      align="end"
      offset={5.25}
      margin={4}
      onPressOutside={outside}
      onCancel={cancel}
    >
      <View
        testID="miaobiHistory"
        class="p-3 border rounded-xl shadow-md"
        style={{
          width: 280,
          height: 226,
          backgroundColor: colors().surface,
          borderColor: colors().divider,
        }}
      >
        <View
          testID="miaobiHistoryHeader"
          class="flex-row justify-between items-center px-3.5 border-b"
          style={{ borderColor: colors().divider, height: 55.5 }}
        >
          <Text
            class="text-base font-bold"
            style={{ ...serif, color: colors().ink }}
          >
            历史对话
          </Text>
          <Button
            testID="miaobiNew"
            accessibilityLabel="新建"
            class={action + " flex-row gap-1 border"}
            style={{
              width: 64.5,
              height: 30.5,
              borderColor: colors().inputBorder,
            }}
            onPress={() => {
              if (app.closing.flush()) m.choose(null);
            }}
          >
            <Glyph name="plus" size={11} color={colors().secondary} />
            <Text
              class="text-xs"
              style={{ ...serif, color: colors().secondary }}
            >
              新建
            </Text>
          </Button>
        </View>
        <Scroll testID="miaobiHistoryList" class="h-[120px]">
          {!m.sessions().length ? (
            <View class="items-center py-10 gap-5">
              <EmptyBox testID="miaobiEmpty" />
              <Text
                class="text-sm"
                style={{ ...serif, color: colors().secondary }}
              >
                暂无对话
              </Text>
            </View>
          ) : null}
          <Each of={m.sessions()} key={(s) => s.id}>
            {(item, i) => (
              <View
                testID={"miaobiHistory-" + i()}
                class="flex-row px-3.5 items-center gap-2.5"
                onMouseEnter={() => hover.set(item())}
                onMouseLeave={() => {
                  if (hover() === item()) hover.set(null);
                }}
                style={{
                  height: editing() === item() ? 57 : 39.5,
                  paddingBottom: 1,
                  backgroundColor:
                    m.active() === item()
                      ? "#6366f114"
                      : hover() === item()
                        ? "#94705a10"
                        : undefined,
                }}
              >
                {editing() === item() ? (
                  <Input
                    testID="miaobiName"
                    autoFocus
                    class="flex-1 border h-9 rounded-lg px-3 text-xs"
                    style={{
                      ...serif,
                      color: colors().ink,
                      backgroundColor: colors().input,
                      borderColor: colors().inputBorder,
                    }}
                    maxLength={30}
                    value={name()}
                    onChange={(e) => name.set(e.value)}
                    onCompositionChange={(e) =>
                      app.closing.composing.set(e.composing)
                    }
                    onBlur={() => commit(item())}
                    submitBehavior="submit"
                    onSubmit={() => commit(item())}
                  />
                ) : (
                  <Button
                    testID={"miaobiPick-" + i()}
                    class="flex-1 h-full items-start justify-center"
                    onPress={() => {
                      if (app.closing.flush()) m.choose(item());
                    }}
                  >
                    <Text
                      class="text-[13px] line-clamp-1"
                      style={{
                        ...serif,
                        color: colors().ink,
                        lineHeight: 18.5,
                      }}
                    >
                      {m.sessions()[i()]?.title}
                    </Text>
                  </Button>
                )}
                <View
                  class="flex-row items-center gap-[3px]"
                  style={{
                    opacity: hover() === item() || editing() === item() ? 1 : 0,
                  }}
                >
                  <Button
                    accessibilityLabel="重命名对话"
                    tooltip={<Tooltip>重命名</Tooltip>}
                    class={action + " w-[17px] h-6"}
                    onPress={() => {
                      if (!app.closing.flush()) return;
                      name.set(item().title);
                      editing.set(item());
                    }}
                  >
                    <Glyph name="write" size={13} color={colors().secondary} />
                  </Button>
                  <Button
                    accessibilityLabel="删除对话"
                    tooltip={<Tooltip>删除</Tooltip>}
                    class={action + " w-[16px] h-6"}
                    onPress={() => {
                      if (!app.closing.flush()) return;
                      m.removal.set({ kind: "session", session: item() });
                      close();
                    }}
                  >
                    <Glyph name="trash" size={12} color={colors().secondary} />
                  </Button>
                </View>
              </View>
            )}
          </Each>
        </Scroll>
      </View>
    </Overlay>
  );
}

export function MiaobiConfirm(p: Props) {
  const { app } = p;
  const m = app.miaobi,
    colors = () => theme(app),
    kind = m.removal()!.kind;
  const cancel = () => m.removal.set(null);
  cleanup(
    keymap.bind({ escape: cancel }, { when: "always", overFocused: true }),
  );
  const prompt =
    kind === "current"
      ? "删除后当前会话及其全部对话记录不可恢复，确定删除吗？"
      : kind === "message"
        ? "删除后不可恢复，确认删除该消息吗？"
        : "删除该对话后不可恢复，确认删除吗？";
  return (
    <View class="absolute inset-0 items-center">
      <View class="absolute inset-0 bg-[#00000080]" onPress={cancel} />
      <TopCard
        testID="miaobiPrompt"
        class="p-3 rounded shadow-xl gap-3 border"
        style={{
          width: Math.min(420, windowSize().width - 18),
          backgroundColor: dark() ? colors().surface : "#fbfaf6f2",
          borderColor: colors().divider,
        }}
      >
        <View class="flex-row items-center h-6">
          <Text
            class="flex-1 text-[18px] font-bold"
            style={{ ...serif, color: colors().ink }}
          >
            {kind === "current" ? "删除当前会话" : "提示"}
          </Text>
          <Button
            class={action + " w-6 h-6"}
            accessibilityLabel="关闭此对话框"
            onPress={cancel}
          >
            <Glyph name="close" size={12} color={colors().secondary} />
          </Button>
        </View>
        <View class="flex-row gap-3 items-center">
          <View class="w-6 items-center">
            <Glyph name="circleExclamation" size={21} color="#986d37" />
          </View>
          <Text
            class="flex-1 text-sm leading-6"
            style={{ ...serif, color: colors().secondary }}
          >
            {prompt}
          </Text>
        </View>
        <View class="flex-row justify-end gap-3">
          <Button
            testID="miaobiCancel"
            class={action + " border border-[#b8b1a7] rounded-lg w-[60px] h-8"}
            onPress={cancel}
          >
            <Text class="text-sm font-bold" style={{ color: colors().ink }}>
              取消
            </Text>
          </Button>
          <Button
            accessibilityLabel="确认删除"
            testID="miaobiConfirm"
            class={
              "w-[60px] h-8 items-center justify-center rounded-lg shadow-sm bg-[#73362b] hover:opacity-90" +
              feedback
            }
            onPress={m.confirmRemoval}
          >
            <Text class="text-white text-sm font-bold">删除</Text>
          </Button>
        </View>
      </TopCard>
    </View>
  );
}
