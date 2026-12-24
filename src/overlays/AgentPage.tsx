import { interfaceFont } from "../ui/typography";
import { createTaskPane, AgentTaskPane } from "./AgentTaskPane";
import { threadEvent } from "../core/threadGroups";
import { PendingThreads } from "./PendingThreads";
import {
  cleanup,
  type JSX,
  keymap,
  Scroll,
  signal,
  Text,
  View,
  windowSize,
} from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { themes } from "../core/skin";
import { Action, dark, feedback } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";
import { PiResources } from "./PiResources";
import { PiMemory } from "./PiMemory";
import { Threads } from "./Threads";
import { ThreadSidebar } from "./ThreadSidebar";
import { Skills } from "./Skills";
import { AgentChat } from "./AgentChat";
import { StoryLedgerPane } from "./StoryLedgerPane";
type Props = { app: ApplicationState; children?: JSX.Element };
const ink = "text-[#332c26] dark:text-[#f2eee7]";
const caption = "text-xs text-[#6b6156] dark:text-[#cec6bc]";
const compact = () => windowSize().width < 840;
const font = { fontFamily: interfaceFont };
const tone = () => (dark() ? "#e4ded5" : "#5c534c");
type Section = "" | "记忆" | "写作资源" | "技能";

export function AgentPage(p: Props) {
  const { app } = p,
    m = app.studio,
    list = m.directory;
  cleanup(m.agent.release);
  const hidden = signal(false),
    ledger = signal(false),
    drawer = signal(false),
    section = signal<Section>("");
  const theme = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const width = signal(0);
  const alongside = () => width() >= 880;
  const pane = createTaskPane(app, () => {
    ledger.set(false);
    section.set("");
  });
  const split = () => ledger() || !!pane.opened() || !!section();
  const sidebar = () => (compact() ? drawer() : !hidden());
  const close = () => drawer.set(false);
  const toggle = () =>
    compact() ? drawer.set(!drawer()) : hidden.set(!hidden());
  function chat() {
    pane.close();
    ledger.set(false);
    section.set("");
    close();
  }
  function show(value: Section) {
    pane.close();
    ledger.set(false);
    if (section() === value) return chat();
    section.set(value);
    close();
  }
  function start() {
    m.newThread();
    list.reset();
    chat();
  }
  function search(trash = false) {
    list.trash.set(trash);
    list.filter.set("");
    list.query.set("");
    list.opened.set(true);
    hidden.set(false);
    if (compact()) drawer.set(true);
  }
  const row = (
    icon: IconName,
    title: string,
    run: () => void,
    selected = false,
    label = title,
  ) => (
    <Button
      accessibilityLabel={label}
      class={
        "flex-row items-center pl-3 pr-2 rounded-lg gap-3 " +
        (selected ? "bg-[#88775b1b]" : "hover:bg-[#90795a15]") +
        feedback
      }
      selected={selected}
      style={{ height: windowSize().height < 610 ? 32 : 38 }}
      onPress={run}
    >
      <Glyph name={icon} size={16} color={tone()} />
      <Text style={{ ...font, fontSize: 14 }} class={"flex-1 " + ink}>
        {title}
      </Text>
      {title === "搜索对话" ? <Text class={caption}>⌘ K</Text> : null}
    </Button>
  );
  const title = () =>
    m.history()[0]?.turn?.title ||
    m.history().findLast((r) => !threadEvent(r.turn))?.turn?.question ||
    "新对话";
  const back = () => app.palette.toggle();
  cleanup(
    keymap.bind(
      {
        escape: () => {
          if (app.remote.pending()) return;
          if (list.groupDialog()) list.cancelGroup();
          else if (list.focused()) list.location.set(null);
          else if (compact() && drawer()) close();
          else if (list.opened()) list.opened.set(false);
          else if (split() || section()) chat();
          else if (m.agent.preview() || m.preview()) m.cancel();
          else back();
        },
        "mod+n": () => {
          if (
            !app.remote.pending() &&
            (!m.busy() || m.agent.preview()?.pi) &&
            !list.groupDialog() &&
            !list.focused()
          )
            start();
        },
        "mod+enter": () => {
          if (
            !app.remote.pending() &&
            !m.busy() &&
            !section() &&
            (!split() || alongside()) &&
            !drawer() &&
            !list.groupDialog() &&
            !list.focused() &&
            !m.agent.preview()
          )
            m.previewTools(m.agent.hasPi);
        },
        "mod+k": () => {
          if (!app.remote.pending() && !list.groupDialog() && !list.focused())
            search();
        },
      },
      { when: "always", overFocused: true },
    ),
  );
  return (
    <View class="flex-1 flex-row">
      {sidebar() ? (
        <View
          class="border-r border-[#9c8c7045] px-3.5 py-4"
          style={{
            width: compact() ? "100%" : 224,
            backgroundColor: theme().paper + "99",
          }}
        >
          <View
            class="flex-row items-center gap-3 px-2 mb-3"
            style={{ height: 36 }}
          >
            <Text
              class="font-bold text-lg flex-1"
              style={{ ...font, color: theme().ink }}
            >
              Agent 写作
            </Text>
            <Button
              accessibilityLabel="收起对话列表"
              class={
                "items-center rounded-md px-2 hover:bg-[#90795a12]" + feedback
              }
              onPress={toggle}
            >
              <Glyph name="sidebar" size={18} color={theme().secondary} />
            </Button>
          </View>
          <Scroll class="flex-1">
            <View class="gap-1">
              <Button
                class={
                  "mt-1 mb-2 gap-1 flex-row h-10 justify-center items-center rounded-lg hover:opacity-90" +
                  feedback
                }
                style={{ backgroundColor: theme().accent }}
                onPress={start}
              >
                <Glyph name="plus" size={15} color="#ffffff" />
                <Text class="text-white font-bold" style={font}>
                  新对话
                </Text>
              </Button>
              {row(
                "bookmark",
                "记忆",
                () => show("记忆"),
                section() === "记忆",
              )}
              {row(
                "openBook",
                "写作资源",
                () => show("写作资源"),
                section() === "写作资源",
              )}
              {row(
                "search",
                "搜索对话",
                () => (list.opened() ? list.reset() : search()),
                list.opened(),
                list.opened() ? "收起对话管理" : "搜索与管理对话",
              )}
              {list.opened() ? (
                <Threads app={app} embedded onOpen={chat} />
              ) : null}
              {row(
                "wand",
                "技能",
                () => show("技能"),
                section() === "技能",
                "本书技能库",
              )}
              <PendingThreads app={app} chat={chat} />
              <ThreadSidebar app={app} chat={chat} />
            </View>
          </Scroll>
          <View class="flex-row items-center justify-between pt-2">
            {row("left", "返回首页", back)}
            {row("trash", "回收站", () => search(true))}
          </View>
        </View>
      ) : null}
      {/* Keep the active Pi session mounted while the drawer covers it. */}
      <View
        class={compact() && drawer() ? "hidden" : "flex-1"}
        onLayout={(e) => width.set(e.bounds.size.width)}
      >
        <View
          class="flex-row items-center gap-2 border-b border-[#997c573b] px-4"
          style={{ height: 60 }}
        >
          {p.children}
          {!sidebar() ? (
            <Button
              accessibilityLabel="展开对话列表"
              onPress={toggle}
              class={"p-2 rounded-md hover:bg-[#9974511f]" + feedback}
            >
              <Glyph name="menuBars" size={17} color={theme().secondary} />
            </Button>
          ) : null}
          <Text
            style={{ ...font, fontSize: 21 }}
            class={"flex-1 font-bold line-clamp-1 " + ink}
          >
            {section() && !alongside() ? section() : title()}
          </Text>
          {!section() ? (
            <Button
              class={"p-2 rounded-md hover:bg-[#9974511f]" + feedback}
              selected={ledger()}
              accessibilityLabel="故事状态"
              onPress={() => {
                pane.close();
                ledger.set(!ledger());
              }}
            >
              <Glyph
                name="bookmark"
                size={17}
                color={ledger() ? "#ae5839" : tone()}
              />
            </Button>
          ) : null}
          {!compact() && app.session.status() !== "尚未写入" ? (
            <Text class={caption}>{app.session.status()}</Text>
          ) : null}
          {section() ? <Action compact label="返回对话" run={chat} /> : null}
          {!sidebar() ? (
            <View class="flex-row gap-2">
              <Action compact label="新对话" run={start} />
              <Action compact label="返回首页" run={back} />
            </View>
          ) : null}
        </View>
        <View class="flex-1 flex-row">
          <View class={split() && !alongside() ? "hidden" : "flex-1"}>
            <AgentChat app={app} split={split()} pane={pane} />
          </View>
          {split() ? (
            <View
              testID="agent-inspector"
              class="border-l border-[#997c573b]"
              style={{
                width: alongside() ? "48%" : "100%",
                backgroundColor: theme().surface + "e6",
              }}
            >
              {section() && alongside() ? (
                <Text
                  class="px-5 pt-4 font-bold text-base"
                  style={{ ...font, color: theme().ink }}
                >
                  {section()}
                </Text>
              ) : null}
              {section() === "技能" ? (
                <Scroll class="flex-1">
                  <View class="p-4">
                    <Skills app={app} page back={chat} />
                  </View>
                </Scroll>
              ) : section() === "记忆" ? (
                <PiMemory app={app} />
              ) : section() === "写作资源" ? (
                <PiResources app={app} />
              ) : ledger() ? (
                <StoryLedgerPane app={app} close={chat} />
              ) : (
                <AgentTaskPane app={app} pane={pane} />
              )}
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}
