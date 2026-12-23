import { interfaceFont } from "../ui/typography";
import { MiaobiModel } from "./MiaobiModel";
import { MiaobiChapters } from "./MiaobiChapters";
import { MiaobiHistory } from "./MiaobiHistory";
import {
  Text,
  View,
  Scroll,
  effect,
  signal,
  keymap,
  windowSize,
  Clipboard,
  cleanup,
  untracked,
  type ScrollRef,
  type InputRef,
  type ViewRef,
} from "nsh";
import { Input, Button, Select, TextView, Tooltip } from "nsh/base";
import { advisors, type Advisor } from "../core/miaobi";
import type { ApplicationState } from "../state/application";
import { themes } from "../core/skin";
import { Glyph, type IconName } from "../ui/Glyph";
import { dark, feedback } from "../ui/Action";
import { BookIcon } from "./BookArt";
import { ink, muted } from "./WorkflowView";

const hints = [
  "你好",
  "你好，我想写一篇读书奇谈，你能先给我几个方向吗？",
  "这一章的冲突够不够，下一拍该怎么接？",
  "主角现在的动机站得住吗？",
  "这段设定有没有穿帮或越界？",
  "这个开头的钩子够不够吸引人？",
];
const row = "flex-row items-center gap-1";
const button =
  "items-center justify-center h-7 px-1.5 rounded hover:bg-[#ac82541a]" +
  feedback;
const rule = "border-[#988e7e42]";
type Props = { app: ApplicationState };
export function Miaobi(p: Props) {
  const { app } = p,
    m = app.miaobi;
  const theme = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const accent = () => (dark() ? "#ffb198" : theme().accent);
  const pane = signal<"章节" | "模型" | "">(""),
    query = signal("");
  let chapterAnchor: ViewRef | undefined;
  untracked(m.openPanel);
  cleanup(() => {
    m.dismiss();
    m.stop();
  });
  let editor: InputRef | undefined,
    list: ScrollRef | undefined,
    follow = true;
  let anchor: ViewRef | undefined;
  effect(() => {
    m.active();
    follow = true;
    const frame = requestAnimationFrame(() => {
      if (follow) list?.scrollToEnd({ animated: false });
    });
    return () => cancelAnimationFrame(frame);
  });
  const focused = signal(false);
  const send = () => {
    if (!m.busy() && app.closing.flush()) {
      pane.set("");
      follow = true;
      void m.send();
    }
  };
  effect(() => {
    if (
      focused() &&
      !app.remote.pending() &&
      !app.closing.composing() &&
      !app.palette.visible() &&
      !pane() &&
      !m.historyOpen() &&
      !m.removal()
    )
      return keymap.bind(
        { "mod+enter": send, "ctrl+enter": send },
        { when: "always", overFocused: true },
      );
  });
  function toggle(name: ReturnType<typeof pane>) {
    if (!app.closing.flush()) return;
    pane.set(name === pane() ? "" : name);
  }
  const icon = (
    title: string,
    image: IconName,
    run: () => void,
    blocked = false,
  ) => (
    <Button
      class={button}
      accessibilityLabel={title}
      tooltip={
        <Tooltip placement="bottom">
          {title === "删除当前对话" ? "删除当前会话" : title}
        </Tooltip>
      }
      onPress={run}
      disabled={blocked}
    >
      <Glyph name={image} size={14} color={theme().secondary} />
    </Button>
  );
  const writing = () => app.assistant.selection.current();
  const serif = { fontFamily: interfaceFont };
  const expanded = app.writingPanels.expandedChat;
  const referenceGroup = (chapters: boolean) => {
    const entries = m.references().filter((r) => !!r.whole === chapters);
    if (!entries.length) return null;
    return (
      <View class="flex-row flex-wrap items-center gap-1.5">
        <Text class={muted} style={serif}>
          {chapters ? "章节" : "选区"}
        </Text>
        {entries.map((ref) => (
          <Button
            testID={"miaobiDrop-" + m.references().indexOf(ref)}
            accessibilityLabel={"移除引用 · " + ref.label}
            class={
              "h-5 flex-row items-center gap-1 pl-2 pr-1 border rounded hover:opacity-70" +
              feedback
            }
            style={{
              maxWidth: "100%",
              backgroundColor: accent() + "18",
              borderColor: accent() + "2b",
            }}
            onPress={() => m.drop(ref)}
          >
            <Text
              class="text-xs line-clamp-1 shrink"
              style={{ ...serif, color: accent() }}
            >
              {ref.label}
            </Text>
            <Glyph name="close" size={10} color={accent()} />
          </Button>
        ))}
      </View>
    );
  };
  return (
    <View class="flex-1" testID="miaobiPanel">
      <View
        testID="miaobiHeader"
        class="flex-row items-center pl-4 pr-[11.5px] h-11 border-b border-[#988e7e42]"
        style={{ backgroundColor: theme().paper + "88" }}
      >
        <View class="flex-1">
          <Text
            class="text-base font-bold line-clamp-1"
            style={{ ...serif, color: theme().ink }}
          >
            {m.title()}
          </Text>
          {m.sessions().length ? (
            <Text
              class="text-xs"
              style={{ ...serif, lineHeight: 16.5, color: theme().secondary }}
            >
              共 {m.sessions().length} 个对话
            </Text>
          ) : null}
        </View>
        {icon(
          "删除当前对话",
          "trash",
          () => {
            const current = m.active();
            if (current && app.closing.flush())
              m.removal.set({ kind: "current", session: current });
          },
          !m.active(),
        )}
        <View
          testID="miaobiHistoryAnchor"
          ref={(ref) => {
            anchor = ref;
          }}
        >
          {icon("历史对话", "history", () => {
            if (app.closing.flush()) {
              pane.set("");
              m.historyOpen.update((open) => !open);
            }
          })}
        </View>
        {m.historyOpen() && anchor ? (
          <MiaobiHistory app={app} anchor={anchor} />
        ) : null}
        {icon(expanded() ? "缩小妙笔" : "展开妙笔", "focus", () => {
          if (app.closing.flush()) expanded.set(!expanded());
        })}
        <Button
          class={button}
          accessibilityLabel="收起妙笔"
          testID="writingPanelClose"
          onPress={() => {
            if (app.closing.flush()) {
              expanded.set(false);
              app.writingPanels.close();
            }
          }}
        >
          <BookIcon icon="close" size={13} />
        </Button>
      </View>
      <Scroll
        class="flex-1"
        ref={(ref) => {
          list = ref;
        }}
        onScroll={(e) => {
          follow = e.contentSize.height - e.offset.y - e.size.height < 70;
        }}
      >
        <View
          class={
            m.messages().length
              ? "pt-3 pl-3 pr-[18px] gap-3.5 pb-3.5"
              : "p-4 gap-4"
          }
          onLayout={(e) => {
            if (follow && m.messages().length)
              list?.scrollTo({ y: e.bounds.size.height, animated: false });
          }}
        >
          {!m.messages().length ? (
            <View class="pt-7 pl-2 pr-3.5 gap-3 items-center">
              <View
                testID="miaobiWand"
                class="rounded-[16px] w-12 h-12 items-center justify-center"
                style={{ backgroundColor: accent() + "10" }}
              >
                <Glyph name="wand" size={20} color={accent()} />
              </View>
              <Text
                testID="miaobiGreeting"
                class="text-[16px] text-center w-full"
                style={{
                  ...serif,
                  lineHeight: 22.5,
                  color: theme().secondary,
                }}
              >
                我是你的 AI
                助手。你可以先打招呼，也可以聊小说灵感、剧情、人物、设定，或者直接自由提问。
              </Text>
              <View
                testID="miaobiSuggestions"
                class="flex-row justify-center items-center flex-wrap gap-2"
              >
                {hints.map((hint, i) => (
                  <Button
                    class={
                      "rounded-full border px-3 py-1 hover:bg-[#97846012] border-[#988e7e90] bg-[#998e7e0d]" +
                      feedback
                    }
                    testID={"miaobiHint-" + i}
                    onPress={() => {
                      m.text.set(hint);
                      editor?.focus();
                    }}
                  >
                    <Text
                      class="text-xs leading-[18px] text-center"
                      style={{
                        ...serif,
                        letterSpacing: 0.2,
                        color: theme().ink,
                      }}
                    >
                      {hint}
                    </Text>
                  </Button>
                ))}
              </View>
            </View>
          ) : null}
          <Each of={m.messages()} key={(message) => message.id}>
            {(item, i) => (
              <View testID={"miaobiMessage-" + i()} class="flex-row gap-2.5">
                <View
                  testID={"miaobiAvatar-" + i()}
                  class="rounded-full items-center justify-center w-[30px] h-[30px]"
                  style={{ backgroundColor: theme().secondary + "10" }}
                >
                  <Glyph
                    name={item().role === "ai" ? "wand" : "userPen"}
                    size={16}
                    color={theme().ink}
                  />
                </View>
                <View
                  testID={"miaobiBubble-" + i()}
                  class="flex-1 rounded-xl px-3 py-2.5 border gap-2"
                  style={{
                    backgroundColor:
                      item().role === "ai"
                        ? "#6366f10a"
                        : theme().surface + "bb",
                    borderColor: theme().divider,
                  }}
                >
                  <View testID={"miaobiText-" + i()}>
                    {/[*#_~`>|!\[\]]/.test(item().content) ? (
                      <TextView
                        selectable
                        markdown={item().content}
                        options={{
                          html: false,
                          images: false,
                          links: false,
                          preserveLineBreaks: true,
                        }}
                        styles={{
                          paragraph: {
                            ...serif,
                            fontSize: 13,
                            lineHeight: 22,
                            color: theme().ink,
                          },
                        }}
                      />
                    ) : (
                      <Text
                        class="text-[13px]"
                        style={{ ...serif, color: theme().ink, lineHeight: 22 }}
                      >
                        {item().content}
                      </Text>
                    )}
                  </View>
                  {item().sources?.map((s) => (
                    <Text class={muted}>{s.label}</Text>
                  ))}
                  {item().steps?.map((s) => (
                    <Text class={muted}>
                      {s.label} · {s.status}
                    </Text>
                  ))}
                  <View
                    testID={"miaobiOps-" + i()}
                    class="flex-row items-center gap-2.5 h-3"
                  >
                    <Button
                      accessibilityLabel="复制消息"
                      tooltip={<Tooltip>复制</Tooltip>}
                      class={"hover:opacity-60" + feedback}
                      onPress={async () => {
                        const text = item().content;
                        try {
                          m.notice.set(
                            (await Clipboard.writeText(text)) === "failed"
                              ? "复制失败"
                              : "已复制到剪贴板",
                          );
                        } catch {
                          m.notice.set("复制失败");
                        }
                      }}
                    >
                      <Glyph name="copy" size={12} color={theme().secondary} />
                    </Button>
                    {item().role === "ai" ? (
                      <Button
                        accessibilityLabel="重新生成"
                        tooltip={<Tooltip>再次回答</Tooltip>}
                        disabled={m.busy()}
                        class={"hover:opacity-60" + feedback}
                        onPress={() => void m.send(item())}
                      >
                        <Glyph
                          name="rotateRight"
                          size={12}
                          color={theme().secondary}
                        />
                      </Button>
                    ) : null}
                    <Button
                      accessibilityLabel="删除消息"
                      tooltip={<Tooltip>删除</Tooltip>}
                      testID={"miaobiDelete-" + i()}
                      class={"hover:opacity-60" + feedback}
                      onPress={() => {
                        const current = m.active();
                        if (current && app.closing.flush())
                          m.removal.set({
                            kind: "message",
                            session: current,
                            message: item(),
                          });
                      }}
                    >
                      <Glyph name="trash" size={12} color={theme().secondary} />
                    </Button>
                    {item().role === "ai" ? (
                      <Button
                        testID={"miaobiInsert-" + i()}
                        accessibilityLabel="插入正文"
                        tooltip={<Tooltip>插入正文</Tooltip>}
                        class={"hover:opacity-60" + feedback}
                        disabled={app.workflow.actionLocked()}
                        onPress={() => {
                          if (app.manuscript.insert(item().content))
                            m.notice.set("已插入正文");
                        }}
                      >
                        <Glyph
                          name="penNib"
                          size={12}
                          color={theme().secondary}
                        />
                      </Button>
                    ) : null}
                  </View>
                </View>
              </View>
            )}
          </Each>
          {m.busy() ? (
            <View class="flex-row gap-2.5">
              <View
                class="w-[30px] h-[30px] items-center justify-center rounded-full"
                style={{ backgroundColor: theme().secondary + "10" }}
              >
                <Glyph name="wand" size={16} color={theme().ink} />
              </View>
              <View
                class="flex-1 rounded-xl px-3 py-2.5 border gap-1"
                style={{
                  backgroundColor: "#6366f10a",
                  borderColor: theme().divider,
                }}
              >
                {m.partial() ? (
                  <Text
                    style={{
                      ...serif,
                      color: theme().ink,
                      fontSize: 13,
                      lineHeight: 22,
                    }}
                  >
                    {m.partial()}
                  </Text>
                ) : null}
                <Text class={muted}>··· AI 正在思考...</Text>
              </View>
            </View>
          ) : null}
        </View>
      </Scroll>
      <View class="p-3 gap-1.5">
        {m.notice() ? <Text class={muted}>{m.notice()}</Text> : null}
        <View
          testID="miaobiComposer"
          class={"p-3 gap-3 rounded-[14px] border shadow-md " + rule}
          style={{ backgroundColor: theme().surface }}
        >
          <View
            testID="miaobiBar"
            class={row + " h-[33px] pb-2 border-b " + rule}
          >
            <View
              testID="miaobiChapterAnchor"
              ref={(ref) => {
                chapterAnchor = ref;
              }}
            >
              <Button
                class={button + " flex-row gap-0.5 px-3"}
                disabled={m.busy()}
                onPress={() => toggle("章节")}
              >
                <Glyph name="link" size={10} color={theme().ink} />
                <Text
                  class="text-xs font-semibold"
                  style={{ color: theme().ink }}
                >
                  关联章节
                </Text>
              </Button>
            </View>
            {pane() === "章节" && chapterAnchor ? (
              <MiaobiChapters
                app={app}
                anchor={chapterAnchor}
                query={query}
                close={() => pane.set("")}
              />
            ) : null}
            {m.references().length ? (
              <Button
                class={button + " flex-row gap-0.5 px-3"}
                onPress={m.clearRefs}
              >
                <Glyph name="trash" size={10} color={theme().ink} />
                <Text
                  class="text-xs font-semibold"
                  style={{ color: theme().ink }}
                >
                  清空引用
                </Text>
              </Button>
            ) : writing() ? (
              <Button
                class={button}
                disabled={m.busy()}
                onPress={() => m.reference()}
              >
                <Text class={muted}>引用选区</Text>
              </Button>
            ) : null}
            <View class="flex-1" />
            <Text testID="miaobiCount" class={muted} style={serif}>
              共 {m.length()} 字
            </Text>
          </View>
          {m.references().length ? (
            <Scroll
              testID="miaobiQuotes"
              style={{
                maxHeight: Math.min(
                  150,
                  Math.max(46, windowSize().height - 520),
                ),
              }}
            >
              <View class="gap-1.5">
                {referenceGroup(true)}
                {referenceGroup(false)}
              </View>
            </Scroll>
          ) : null}
          <Input
            testID="miaobiInput"
            placeholder="可以先打招呼，也可以问：这章怎么接、这种题材有什么灵感，或者直接自由提问。"
            multiline
            ref={(ref) => {
              editor = ref;
            }}
            class={
              "rounded-xl border px-6 py-5 text-[13px] leading-5 dark:text-[#efe8db]"
            }
            style={{
              height: windowSize().height < 740 ? 82 : 107.5,
              ...serif,
              placeholderColor: theme().secondary + "b3",
              borderColor: focused() ? accent() : theme().inputBorder,
              backgroundColor: dark() ? "#22221e" : "#ffffff",
            }}
            value={m.text()}
            onFocus={() => focused.set(true)}
            onBlur={() => focused.set(false)}
            onChange={(e) => m.text.set(e.value)}
            onCompositionChange={(e) => app.closing.composing.set(e.composing)}
          />
          <View
            testID="miaobiFooter"
            class="flex-row gap-2 items-center h-[38px]"
          >
            <Select
              testID="miaobiAdvisor"
              cover={false}
              placement="top"
              value={m.advisor()}
              items={Object.keys(advisors).map((title) => ({
                value: title,
                title,
              }))}
              onChange={(e) => {
                if (e.value) m.advisor.set(e.value as Advisor);
              }}
              popupClass="rounded-lg p-1 border border-[#99886644] bg-[#fffefa] dark:bg-[#262520]"
              itemClass={
                ink + " h-8 px-3 hover:bg-[#99886622] selected:font-bold"
              }
              trigger={
                <View
                  class={
                    button +
                    " w-[130px] flex-row items-center justify-between px-3 border " +
                    rule
                  }
                >
                  <Text class={ink} style={serif}>
                    {m.advisor()}
                  </Text>
                  <Glyph name="angleDown" size={12} color={theme().secondary} />
                </View>
              }
            />
            <MiaobiModel
              app={app}
              open={() => pane() === "模型"}
              toggle={() => toggle("模型")}
              close={() => pane.set("")}
            />
            <Button
              testID="miaobiSend"
              class={
                "rounded-full w-[38px] h-[38px] items-center justify-center" +
                feedback
              }
              accessibilityLabel={m.busy() ? "停止生成" : "发送"}
              disabled={
                !m.busy() && (!m.text().trim() || app.closing.composing())
              }
              style={{
                backgroundColor:
                  m.text().trim() || m.busy()
                    ? theme().accent
                    : theme().accent + "44",
              }}
              onPress={() => (m.busy() ? m.stop() : send())}
            >
              {m.busy() ? (
                <Text class="text-white text-base">■</Text>
              ) : (
                <Glyph name="paperPlane" color="#ffffff" size={13} />
              )}
            </Button>
          </View>
        </View>
      </View>
    </View>
  );
}
