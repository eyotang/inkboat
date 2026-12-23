import { interfaceFont } from "../ui/typography";
import { Miaobi } from "./Miaobi";
import { InspirationPanel } from "./InspirationPanel";
import { Timeline } from "./Timeline";
import { WritingLore } from "./WritingLore";
import { ReferenceTree } from "./ReferenceTree";
import { WordLibrary } from "./WordLibrary";
import { Text, View, effect, untracked, computed } from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import {
  isReferenceTool,
  type WritingTool,
  type ReferenceTool,
} from "../core/writingPanels";
import { themes } from "../core/skin";
import { dark, feedback } from "../ui/Action";
import { BookIcon } from "./BookArt";
import { StoryPanel } from "./StoryPanel";
import { Phone } from "./Panes";
type Props = { app: ApplicationState };
const theme = (app: ApplicationState) =>
  themes[dark() ? "dark" : app.desk.prefs().paperTone];
const icon =
  "w-7 h-7 items-center justify-center rounded hover:bg-[#98897023]" + feedback;
function Popout(p: Props & { tool: ReferenceTool; token: number }) {
  const panels = p.app.writingPanels;
  return (
    <View class="flex-1" style={{ backgroundColor: theme(p.app).surface }}>
      {panels.current(p.tool, p.token) ? (
        <Content app={p.app} tool={p.tool} token={p.token} />
      ) : null}
    </View>
  );
}
function Story(p: Props) {
  const app = p.app;
  untracked(() => {
    if (!app.relations.stories.active())
      app.relations.stories.openRail(() => app.writingPanels.show("故事线"));
  });
  return (
    <View class="flex-1 p-3">
      <StoryPanel app={app} locate={app.manuscript.locate} docked rail />
    </View>
  );
}
function Content(p: Props & { tool: WritingTool; token?: number }) {
  const { app, tool, token } = p,
    panels = app.writingPanels;
  const mode = token ? "popout" : "side";
  const title = tool === "灵感" ? "灵感便签" : tool;
  const close = () =>
    token && isReferenceTool(tool)
      ? panels.dismiss(tool, token)
      : panels.close();
  if (tool === "预览") return <Phone app={app} docked />;
  return tool === "妙笔" ? (
    <Miaobi app={app} />
  ) : tool === "词库" ? (
    <View class="flex-1" style={{ backgroundColor: theme(app).surface + "e8" }}>
      <WordLibrary app={app} />
    </View>
  ) : tool === "故事线" ? (
    <Story app={app} />
  ) : (
    <View class="flex-1">
      <View
        class="px-3 items-center flex-row gap-1 border-b border-[#988e7e40] h-10"
        style={{ backgroundColor: theme(app).paper + "88" }}
      >
        <View>
          <Text
            class="font-bold text-sm"
            style={{ fontFamily: interfaceFont, color: theme(app).ink }}
          >
            {title}
          </Text>
        </View>
        <View class="flex-1" />
        {isReferenceTool(tool) ? (
          <Button
            class={icon}
            testID={token ? "writingDock" : "writingPopout"}
            accessibilityLabel={token ? "收回侧栏" : "新窗口打开"}
            onPress={() =>
              token
                ? panels.show(tool)
                : panels.open(tool, (id) => (
                    <Popout app={app} tool={tool} token={id} />
                  ))
            }
          >
            <Text style={{ fontSize: 17, color: theme(app).secondary }}>
              {token ? "⇥" : "↗"}
            </Text>
          </Button>
        ) : null}
        <Button
          class={icon}
          accessibilityLabel={"收起" + tool}
          testID="writingPanelClose"
          onPress={close}
        >
          <BookIcon icon="close" size={13} />
        </Button>
      </View>
      {panels.warning() ? (
        <Text class="p-2 text-xs text-[#a54e35]">{panels.warning()}</Text>
      ) : null}
      {tool === "角色" ? (
        <WritingLore app={app} kind="角色" mode={mode} />
      ) : null}
      {tool === "时间线" ? <Timeline app={app} mode={mode} /> : null}
      {tool === "灵感" ? <InspirationPanel app={app} /> : null}
      {tool === "大纲" || tool === "设定" ? (
        <ReferenceTree app={app} kind={tool} mode={mode} />
      ) : null}
    </View>
  );
}
export function WritingPanel(p: Props & { width: number }) {
  const { app } = p,
    m = app.writingPanels;
  const owner = computed(app.session.b),
    active = computed(m.active);
  let start = 0,
    moving = false;
  effect(() => {
    if (!m.active()) m.cancelResize();
  });
  return (
    <View
      testID="writingPanel"
      class={
        active() === "预览" || active() === "妙笔"
          ? "overflow-hidden"
          : "border-l border-[#988e7e40] overflow-hidden"
      }
      style={{
        width: p.width,
        backgroundColor:
          active() === "预览"
            ? theme(app).bar + "59"
            : theme(app).paper + (dark() ? "b8" : "4d"),
      }}
    >
      <Each of={[owner()]} key={(item) => item}>
        {() => (
          <Each
            of={active() ? [active() as WritingTool] : []}
            key={(item) => item}
          >
            {(tool) => <Content app={app} tool={tool()} />}
          </Each>
        )}
      </Each>
      <View
        class="absolute left-0 top-0 bottom-0 w-1 hover:bg-[#8a584666]"
        style={{ cursor: "col-resize" }}
        testID="writingPanelResize"
        onPanStart={() => {
          moving = true;
          start = p.width;
        }}
        onPanEnd={(e) => {
          moving = false;
          if (e.cancelled) m.cancelResize();
          else m.resize(start - e.translation.x, true);
        }}
        onMouseMove={(e) => {
          if (moving && e.pressedButton === "left")
            m.resize(p.width - e.position.x);
        }}
      />
    </View>
  );
}
