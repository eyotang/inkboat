import { interfaceFont } from "../ui/typography";
import { TopDialog } from "../ui/TopPrompt";
import {
  Text,
  View,
  Scroll,
  cleanup,
  computed,
  effect,
  keymap,
  signal,
  windowSize,
  type InputRef,
} from "nsh";
import { Button, Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import type { MatchGroup } from "../core/bookFind";
import { themes } from "../core/skin";
import { dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { BookIcon } from "./BookArt";

const serif = { fontFamily: interfaceFont };
const row = "flex-row items-center";
const control =
  "items-center justify-center rounded hover:bg-[#8b7c6820] disabled:opacity-45" +
  feedback;
const ink = "text-[13px] text-[#302920] dark:text-[#f5eee0]";
const muted = "text-xs text-[#655c51] dark:text-[#cbc1b3]";
const edge = "border-[#96897770]";
type Props = { app: ApplicationState };
function Confirm(p: Props) {
  const m = p.app.find,
    batch = m.pending()!,
    total = batch.result.total,
    term = batch.result.query,
    value = batch.value;
  const action = value
    ? "替换 " + total + " 处“" + term + "”为“" + value + "”"
    : "删除 " + total + " 处“" + term + "”";
  const cancel = () => m.pending.set(null);
  return (
    <TopDialog
      open
      onOpenChange={(e) => {
        if (!e.open) cancel();
      }}
      class="rounded-md shadow-xl border border-[#96897732] p-3 gap-3 bg-[#fbfaf6] dark:bg-[#282621]"
      backdropClass="bg-[#00000080]"
      style={{ width: Math.min(420, windowSize().width - 24) }}
    >
      <View testID="findConfirmTitle" class={row + " h-6"}>
        <Text style={serif} class={"flex-1 font-bold " + ink + " text-lg"}>
          确认全书替换
        </Text>
        <Button
          accessibilityLabel="关闭此对话框"
          class={control + " absolute -top-3 -right-3 w-10 h-10"}
          onPress={cancel}
        >
          <BookIcon icon="close" size={13} />
        </Button>
      </View>
      <Scroll style={{ maxHeight: Math.min(250, windowSize().height - 180) }}>
        <View class={row + " gap-3"}>
          <View
            testID="findWarning"
            class="w-6 h-6 rounded-full bg-[#e6a23c] items-center justify-center"
          >
            <Text style={serif} class="font-bold text-white">
              !
            </Text>
          </View>
          <Text
            testID="findConfirmCopy"
            style={{ ...serif, fontSize: 14, lineHeight: 24 }}
            class="flex-1 text-[#605c59] dark:text-[#e9e1db]"
          >
            将在当前作品的 {batch.edits.length} 个章节中{action}
            。替换前会保留各章历史版本。是否继续？
          </Text>
        </View>
      </Scroll>
      <View class={row + " gap-3 justify-end"}>
        <Button
          testID="findCancel"
          class={control + " h-8 w-[60px] border " + edge}
          onPress={cancel}
        >
          <Text style={serif} class={ink}>
            取消
          </Text>
        </Button>
        <Button
          testID="findConfirm"
          class={control + " bg-[#79382d] h-8 w-[88px] hover:bg-[#63231a]"}
          onPress={() => void m.commit()}
        >
          <Text style={serif} class="text-[13px] font-bold text-white">
            确认替换
          </Text>
        </Button>
      </View>
    </TopDialog>
  );
}
export function FindReplace(p: Props) {
  const { app } = p,
    m = app.find,
    theme = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const height = signal(203),
    measured = signal(0),
    narrow = () => windowSize().width <= 520;
  const panel = computed(() => {
    const { width: w, height: h } = windowSize(),
      width = Math.min(w - 20, 480),
      from = m.origin() ?? { x: w - 510, y: 100 };
    return {
      left: Math.max(10, Math.min(from.x, w - width - 10)),
      top: Math.max(10, Math.min(from.y, h - height() - 10)),
      width,
    };
  });
  effect(() => m.placement.set({ ...panel(), height: height() }));
  cleanup(() => m.placement.set(null));
  let field: InputRef | undefined;
  cleanup(m.attach(() => field?.focus()));
  let start: ReturnType<typeof panel> | null = null,
    grab = { x: 0, y: 0 };
  const lock = () => !!m.busy() || !!m.pending() || app.closing.composing();
  function close() {
    if (!m.pending() && !app.closing.composing() && m.busy() !== "替换中")
      m.close();
  }
  effect(() => {
    if (
      !app.remote.pending() &&
      !app.palette.visible() &&
      !app.wordLibrary.visible() &&
      !app.closing.composing() &&
      !m.pending()
    )
      return keymap.bind(
        { escape: close },
        { when: "always", overFocused: true },
      );
  });
  const action = (
    label: string,
    disabled: boolean,
    press: () => void,
    primary = false,
  ) => (
    <Button
      testID={
        primary ? "findOne" : label === "本章替换" ? "findLocal" : "findAll"
      }
      class={control + " border h-8"}
      style={{
        width: primary ? 68 : 74,
        backgroundColor: primary ? theme().accent : theme().surface,
        borderColor: primary ? theme().accent : theme().secondary + "66",
      }}
      accessibilityLabel={primary ? "替换当前匹配" : label}
      disabled={disabled}
      onPress={press}
    >
      <Text
        style={serif}
        class={primary ? "font-bold text-[13px] text-white" : ink}
      >
        {label}
      </Text>
    </Button>
  );
  const arrow = (dir: 1 | -1) => (
    <Button
      accessibilityLabel={dir < 0 ? "上一个匹配" : "下一个匹配"}
      testID={dir < 0 ? "findPrevious" : "findNext"}
      class={control + " w-6 h-[30px]"}
      disabled={lock() || !m.total()}
      onPress={() => void m.navigate(dir)}
    >
      <Glyph
        name={dir < 0 ? "caretLeft" : "caretRight"}
        size={18}
        color={theme().secondary}
      />
    </Button>
  );
  const edit = (find: boolean) => (
    <View class={row + " gap-3"}>
      <Text style={serif} class={ink + " w-7"}>
        {find ? "查找" : "替换"}
      </Text>
      <View
        testID={find ? "findField" : "replaceField"}
        class={
          row +
          " rounded border flex-1 px-[9px]" +
          (find ? " h-10" : " h-[34px]")
        }
        style={{
          backgroundColor: theme().input,
          borderColor: theme().secondary + "54",
        }}
      >
        <Input
          style={serif}
          testID={find ? "find" : "replacement"}
          autoFocus={find}
          selectTextOnFocus={find}
          ref={(r) => {
            if (find) field = r;
          }}
          class={"flex-1 h-[30px] " + ink + (find ? " mr-2" : "")}
          placeholder={find ? "输入查找词" : "替换词为空时，执行删除"}
          value={find ? m.query() : m.replacement()}
          readonly={m.busy() === "替换中" || (!find && m.readOnly())}
          onChange={(e) =>
            find ? m.change(e.value) : m.replacement.set(e.value)
          }
          onCompositionChange={(e) => app.closing.composing.set(e.composing)}
          submitBehavior="submit"
          onSubmit={() => {
            if (lock()) return;
            if (find) void m.navigate(1, true);
            else m.replaceLocal(true);
          }}
        />
        {find ? (
          <Button
            testID="searchBook"
            class={control + " h-10 pl-2"}
            disabled={!m.query() || lock()}
            onPress={() => void m.search()}
          >
            <Text style={serif} class={ink}>
              {m.busy() === "搜索中" ? "搜索中" : "搜索全书"}
            </Text>
          </Button>
        ) : null}
      </View>
    </View>
  );
  const match = (g: MatchGroup, i: number) => (
    <Button
      testID={"findChapter-" + i}
      class={
        "p-2.5 border-b border-[#8d827542] gap-1 hover:bg-[#9f8d7517]" +
        feedback
      }
      selected={g.chapter === app.session.c()}
      style={{
        backgroundColor:
          g.chapter === app.session.c() ? theme().secondary + "13" : undefined,
      }}
      disabled={lock()}
      onPress={() => void m.select(g.chapter)}
    >
      <View class={row + " gap-3 h-[18.5px]"}>
        <Text
          testID={"resultTitle-" + i}
          style={serif}
          class={ink + " font-medium line-clamp-1 flex-1"}
        >
          {g.title}
        </Text>
        <Text style={serif} class={muted}>
          {g.offsets.length} 处
        </Text>
      </View>
      <Text
        testID={"resultVolume-" + i}
        style={{ ...serif, fontSize: 11, lineHeight: 15 }}
        class={muted + " line-clamp-1"}
      >
        {g.volume}
        {g.readOnly ? " · 暂不可替换" : ""}
      </Text>
      <Text
        testID={"resultSnippet-" + i}
        style={{ ...serif, lineHeight: 19.2 }}
        class={muted}
      >
        {g.before}
        <Text
          style={{
            ...serif,
            lineHeight: 19.2,
            color: theme().ink,
            backgroundColor: theme().accent + "22",
          }}
        >
          {m.query()}
        </Text>
        {g.after}
      </Text>
    </Button>
  );
  const listHeight = () =>
    Math.max(
      68,
      Math.min(
        240,
        windowSize().height - (narrow() ? 398 : 350),
        measured() || 240,
      ),
    );
  return (
    <View
      testID="findPanel"
      class={"absolute border border-[#88735e35] rounded-lg shadow-xl"}
      style={{ ...panel(), zIndex: 3500, backgroundColor: theme().surface }}
      onLayout={(e) => height.set(e.bounds.size.height)}
    >
      <View class={row + " pl-5 pr-4 pt-4 pb-3"}>
        <View
          class={
            m.pending() || m.busy() === "替换中"
              ? "flex-1 h-[21px] justify-center"
              : "flex-1 h-[25px] justify-center"
          }
          testID="findHandle"
          style={{ cursor: "move" }}
          onPanStart={(e) => {
            start = panel();
            grab = { x: e.origin.x - start.left, y: e.origin.y - start.top };
          }}
          onMouseMove={(e) => {
            if (start && e.pressedButton === "left")
              m.origin.set({
                x: e.pagePosition.x - grab.x,
                y: e.pagePosition.y - grab.y,
              });
          }}
          onPanEnd={(e) => {
            if (start)
              m.origin.set({
                x: start.left + (e.cancelled ? 0 : e.translation.x),
                y: start.top + (e.cancelled ? 0 : e.translation.y),
              });
            start = null;
          }}
        >
          <Text
            testID="findTitle"
            style={{ ...serif, fontSize: 14, lineHeight: 20 }}
            class="font-semibold text-[#241f1b] dark:text-[#f5eee0]"
          >
            查找替换
          </Text>
        </View>
        {!m.pending() && m.busy() !== "替换中" ? (
          <Button
            testID="findClose"
            class={control + " w-[26px] h-[25px]"}
            accessibilityLabel="关闭查找替换"
            onPress={close}
          >
            <BookIcon icon="close" size={13} />
          </Button>
        ) : null}
      </View>
      <View class="gap-3 px-5 pb-4">
        {edit(true)}
        {edit(false)}
        <View
          testID="findActions"
          class={
            narrow()
              ? "mt-0.5 gap-3.5 flex-row flex-wrap items-center justify-between"
              : row + " gap-3.5 mt-0.5"
          }
        >
          <View
            testID="findNavigation"
            class={
              row +
              (narrow()
                ? " w-[120px] justify-between"
                : " flex-1 justify-between")
            }
          >
            {arrow(-1)}
            <Text
              style={{ ...serif, fontSize: 15, lineHeight: 21 }}
              class={muted}
              testID="matchCount"
            >
              {m.total() ? m.position() + "/" + m.total() : "—"}
            </Text>
            {arrow(1)}
          </View>
          <View
            class={
              row +
              (narrow() ? " ml-auto flex-wrap gap-2 justify-end" : " gap-2")
            }
          >
            {action(
              "替换",
              !m.canReplace() || !m.offsets().length,
              () => m.replaceLocal(true),
              true,
            )}
            {action("本章替换", !m.canReplace() || !m.offsets().length, () =>
              m.replaceLocal(false),
            )}
            {action(
              m.busy() === "替换中" || m.pending() ? "替换中" : "全书替换",
              !m.canReplace(),
              () => void m.search(true),
            )}
          </View>
        </View>
        {m.readOnly() ? (
          <Text style={serif} class={muted}>
            当前正文暂不可替换，可继续查找。
          </Text>
        ) : null}
        {m.notice() ? (
          <Text
            style={serif}
            testID="findNotice"
            class={muted + " leading-5"}
            role="status"
          >
            {m.notice()}
          </Text>
        ) : null}
        {m.result() ? (
          <View testID="findBook" class="border-t border-[#8d82754a] pt-2.5">
            <View testID="findSummary" class={row + " mb-2 h-[22.5px]"}>
              <Text style={serif} class={muted + " flex-1"}>
                全书正文 · {m.result()!.groups.length} 章 · {m.result()!.total}{" "}
                处
              </Text>
              <Button
                class={control + " h-6"}
                disabled={lock()}
                onPress={m.leaveBook}
              >
                <Text style={serif} class={muted}>
                  返回本章
                </Text>
              </Button>
            </View>
            {m.stale() ? (
              <Text
                testID="findStale"
                style={{ ...serif, lineHeight: 20.4 }}
                class={muted}
              >
                正文已变化，下次定位时将重新搜索。
              </Text>
            ) : null}
            {m.result()?.total ? (
              <Scroll testID="findResults" style={{ height: listHeight() }}>
                <View onLayout={(e) => measured.set(e.bounds.size.height)}>
                  <Each of={m.result()?.groups ?? []} key={(g) => g}>
                    {(g, i) => match(g(), i())}
                  </Each>
                </View>
              </Scroll>
            ) : (
              <Text
                testID="findEmpty"
                style={{ ...serif, lineHeight: 20.4 }}
                class={muted + " line-clamp-2"}
              >
                全书正文中没有找到“{m.query()}”
              </Text>
            )}
          </View>
        ) : null}
      </View>
      {m.pending() ? <Confirm app={app} /> : null}
    </View>
  );
}
