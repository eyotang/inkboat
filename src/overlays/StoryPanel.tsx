import { interfaceFont } from "../ui/typography";
import {
  Canvas,
  Scroll,
  Text,
  View,
  cleanup,
  computed,
  keymap,
  windowSize,
} from "nsh";
import { Button, Dialog } from "nsh/base";
import { Action, dark, feedback } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import {
  lineTitle,
  lineTypes,
  matches,
  storyKey,
  type Binding,
} from "../core/stories";
import { StoryGraph } from "./StoryGraph";
import { StoryIdeas } from "./StoryIdeas";
import { Glyph } from "../ui/Glyph";
import { StoryForm } from "./StoryForm";
import { bookLabel } from "../core/identity";
import { BookIcon } from "./BookArt";
type Props = {
  app: ApplicationState;
  locate: (text: string) => void;
  docked?: boolean;
  floating?: boolean;
  rail?: boolean;
};
const ink = " text-[#2b241e] dark:text-[#fbf7ed]";
const secondary = "text-xs text-[#695e51] dark:text-[#d7cfc2]";
const wrap = "flex-row flex-wrap gap-1.5 items-center";
const card =
  "rounded-lg border border-[#9d8e7455] bg-[#fffefa] dark:bg-[#302d28] shadow-sm";
const typeName = (
  types: Record<string, string>,
  key: string | undefined,
  fallback: string,
) => (key && Object.hasOwn(types, key) ? types[key] : key || fallback);
function StoryMap(p: Props) {
  const m = p.app.relations.stories;
  const hasNodes = computed<boolean>(() => m.view().cards.length > 0);
  const change = (step: number) => m.zoom(m.view().scale + step);
  const tool = (
    name: string,
    icon: "plus" | "wand" | "diagram" | "focus",
    run: () => void,
  ) => (
    <Button
      onPress={run}
      class={
        "h-[30px] items-center flex-row px-2 gap-1.5 border border-[#94816550] rounded-md bg-[#fffefa] hover:bg-[#f0e9de] dark:bg-[#353129]" +
        feedback
      }
    >
      <Glyph name={icon} size={13} color={dark() ? "#eed9c3" : "#635749"} />
      <Text class={"text-[13px]" + ink}>{name}</Text>
    </Button>
  );
  return (
    <View class="gap-2 flex-1">
      <View class={wrap}>
        {tool("新建节点", "plus", () => m.start("node"))}
        {tool("AI生成", "wand", m.ideas.prepare)}
        {tool("自动整理", "diagram", m.arrange)}
        <View class="flex-row items-center border rounded-md border-[#94816550]">
          <Button
            class={"items-center justify-center w-7 h-7" + feedback}
            accessibilityLabel="缩小导图"
            onPress={() => change(-0.1)}
          >
            <Text class={ink}>−</Text>
          </Button>
          <Text class={"text-center w-11 " + secondary} testID="storyZoom">
            {Math.round(m.view().scale * 100)}%
          </Text>
          <Button
            class={"items-center justify-center w-7 h-7" + feedback}
            accessibilityLabel="放大导图"
            onPress={() => change(0.1)}
          >
            <Text class={ink}>＋</Text>
          </Button>
        </View>
        {tool("适应画布", "focus", m.resetView)}
        <Button
          class={"flex-row items-center gap-1.5 px-1 h-[30px]" + feedback}
          selected={m.onlyMain()}
          onPress={() => {
            m.onlyMain.set(!m.onlyMain());
            m.resetView();
          }}
        >
          <View
            class={
              "rounded w-4 h-4 items-center justify-center border border-[#97785388] " +
              (m.onlyMain() ? "bg-[#813928]" : "")
            }
          >
            {m.onlyMain() ? <Text class="text-xs text-white">✓</Text> : null}
          </View>
          <Text class={"text-[13px]" + ink}>仅看主线</Text>
        </Button>
      </View>
      {m.ideas.preview() ? (
        <StoryIdeas m={m} />
      ) : !hasNodes() ? (
        <View
          class="flex-1 items-center justify-center gap-2 p-2"
          onContextMenu={() => m.start("node")}
        >
          <BookIcon icon="layers" size={25} />
          <Text class={"text-sm" + ink}>
            {m.onlyMain() ? "没有主线节点" : "还没有故事节点"}
          </Text>
          <Action
            compact
            label={m.onlyMain() ? "显示全部节点" : "新建第一个节点"}
            run={() => (m.onlyMain() ? m.onlyMain.set(false) : m.start("node"))}
          />
          <Text class={secondary}>
            也可右键画布空白处新建；从节点四周圆点拖线即可连接
          </Text>
        </View>
      ) : (
        <StoryGraph m={m} />
      )}
      {m.ideas.status() || m.notice() || m.view().cards.length ? (
        <Text class={secondary}>
          {m.ideas.status() ||
            m.notice() ||
            "从节点四周拖线连接，右键更多操作，滚轮缩放"}
        </Text>
      ) : null}
    </View>
  );
}
function StoryBody(p: Props) {
  const m = p.app.relations.stories,
    s = m.graph;
  const events = () => m.refs("时间线");
  function movePanel() {
    if (p.floating) return m.dock();
    const { app, locate } = p;
    const owner = app.session.b();
    const opened = m.popout(app.panes.story, app.navigation.shelf, (id) => (
      <View class="flex-1 p-4 bg-[#faf8f2] dark:bg-[#25241f]">
        {id === m.windowId() &&
        owner === app.session.b() &&
        !app.navigation.shelf() ? (
          <StoryFrame app={app} locate={locate} floating docked />
        ) : null}
      </View>
    ));
    if (opened) {
      if (p.rail) app.writingPanels.close();
      else app.navigation.section.set("");
    }
  }
  function jump(binding: Binding) {
    const i = p.app.session
      .b()
      .chapters.findIndex((c) => matches(storyKey(c), binding.chapterId));
    if (i < 0) return;
    if (p.floating) m.focusMain();
    p.app.manuscript.selectChapter(i);
    if (binding.anchorText) p.locate(binding.anchorText);
  }
  return (
    <View class="flex-1 gap-2">
      <View class="flex-row items-center gap-2">
        <Text
          class={"text-base font-bold flex-1 line-clamp-1" + ink}
          style={{ fontFamily: interfaceFont }}
        >
          {p.floating
            ? "故事线 · " + bookLabel(p.app.session.data(), p.app.session.b())
            : "故事线"}
        </Text>
        <Button
          testID={p.floating ? "storyDock" : "storyPopout"}
          class={
            "flex-row items-center gap-1 h-[30px] px-2 rounded-md hover:bg-[#9a765218]" +
            feedback
          }
          onPress={movePanel}
        >
          <Canvas
            style={{ width: 15, height: 15 }}
            draw={(c) => {
              c.strokeStyle = dark() ? "#eed9c3" : "#635749";
              c.lineWidth = 1.5;
              c.lineCap = "round";
              c.lineJoin = "round";
              c.beginPath();
              if (p.floating) {
                c.moveTo(9, 2);
                c.lineTo(13, 2);
                c.lineTo(13, 13);
                c.lineTo(9, 13);
                c.moveTo(1, 7.5);
                c.lineTo(9, 7.5);
                c.moveTo(5.5, 4);
                c.lineTo(9, 7.5);
                c.lineTo(5.5, 11);
              } else {
                c.moveTo(6, 3);
                c.lineTo(2, 3);
                c.lineTo(2, 13);
                c.lineTo(12, 13);
                c.lineTo(12, 9);
                c.moveTo(7, 8);
                c.lineTo(13, 2);
                c.lineTo(8.5, 2);
                c.moveTo(13, 2);
                c.lineTo(13, 6.5);
              }
              c.stroke();
            }}
          />
          <Text class={"text-[13px]" + ink}>
            {p.floating ? "收回侧栏" : "新窗口打开"}
          </Text>
        </Button>
        <Button
          testID="storyFullscreen"
          class={
            "flex-row gap-1.5 items-center px-2 h-[30px] rounded-md border border-[#94735050] hover:bg-[#9a765218]" +
            feedback
          }
          onPress={() => {
            m.resetView();
            m.full.set(!m.full());
          }}
        >
          <Glyph
            name="focus"
            size={13}
            color={dark() ? "#eed9c3" : "#635749"}
          />
          <Text class={"text-[13px]" + ink}>
            {m.full() ? "退出全屏" : "全屏"}
          </Text>
        </Button>
        <Button
          accessibilityLabel="收起关系图"
          class={
            "items-center justify-center w-7 h-7 rounded hover:bg-[#9889702a]" +
            feedback
          }
          onPress={() => {
            m.close();
            if (p.rail) p.app.writingPanels.close();
            else if (!p.floating) p.app.navigation.section.set("");
          }}
        >
          <BookIcon icon="close" size={13} />
        </Button>
      </View>
      <View class="flex-row border-b border-[#998e7850]">
        {(["思维导图", "时间轴", "绑定关系", "故事线"] as const).map((tab) => (
          <Button
            class={
              "flex-1 h-8 justify-center items-center " +
              (m.page() === tab
                ? "border-b-2 border-[#954332]"
                : "hover:bg-[#98897016]") +
              feedback
            }
            onPress={() => m.page.set(tab)}
            selected={m.page() === tab}
            testID={"storyTab-" + tab}
          >
            <Text
              class={
                "text-[13px] " +
                (m.page() === tab
                  ? "font-bold text-[#813928] dark:text-[#ffc4aa]"
                  : ink)
              }
            >
              {tab === "故事线" ? "线路管理" : tab}
            </Text>
          </Button>
        ))}
      </View>
      {m.page() === "思维导图" ? (
        <StoryMap {...p} />
      ) : (
        <Scroll class="flex-1">
          <View class="gap-2 pb-3">
            {m.page() === "故事线" ? (
              <View class="gap-2">
                <Action
                  label="新建故事线"
                  tone="primary"
                  run={() => m.start("line")}
                />
                {s().storylines.map((l) => (
                  <Button
                    class={card + " gap-1.5 p-3" + feedback}
                    accessibilityLabel={"编辑故事线 · " + lineTitle(l)}
                    onPress={() => m.start("line", l.id)}
                  >
                    <View class="flex-row gap-2 items-center">
                      <Text class={"text-sm font-bold flex-1" + ink}>
                        {lineTitle(l)}
                      </Text>
                      <Text class={secondary}>
                        {typeName(lineTypes, l.lineType, "主线")} ·{" "}
                        {
                          s().storylineNodes.filter((n) =>
                            matches(n.storylineId, l.id),
                          ).length
                        }{" "}
                        个节点
                      </Text>
                    </View>
                    <Text class={secondary}>{l.summary || "暂无摘要"}</Text>
                    {s()
                      .storylineRelations.filter((e) =>
                        matches(e.fromStorylineId, l.id),
                      )
                      .map((e) => (
                        <Text class={secondary}>
                          →{" "}
                          {lineTitle(
                            s().storylines.find((o) =>
                              matches(o.id, e.toStorylineId),
                            ),
                          )}{" "}
                          {e.description}
                        </Text>
                      ))}
                  </Button>
                ))}
              </View>
            ) : m.page() === "时间轴" ? (
              <View class="gap-2">
                {!events().length ? (
                  <Text class={secondary}>还没有关联时间节点</Text>
                ) : null}
                {events().map((e) => {
                  const item = p.app.session
                    .b()
                    .cards.find((c) => c === e.item);
                  const line = s().timelineLinks.find((t) =>
                    matches(t.eventId, e.id),
                  );
                  return (
                    <View class={card + " p-3 gap-1.5"}>
                      <Text class={secondary}>
                        {item?.event?.timeLabel || "未设置时间"}
                        {line
                          ? " · " +
                            lineTitle(
                              s().storylines.find((l) =>
                                matches(l.id, line.storylineId),
                              ),
                            )
                          : ""}
                      </Text>
                      <Text class={"text-sm font-bold" + ink}>{e.title}</Text>
                      <Text class={secondary}>
                        {item?.content || "暂无摘要"}
                      </Text>
                    </View>
                  );
                })}
                <Action
                  compact
                  label="打开时间线卡"
                  run={() => {
                    m.close();
                    if (p.rail) p.app.writingPanels.show("时间线");
                    else p.app.cards.show("时间线");
                  }}
                />
              </View>
            ) : (
              <View class="gap-2">
                <Text class={secondary}>
                  正文选区、故事节点、时间节点和章节路径的关联
                </Text>
                {!s().plotBindings.length ? (
                  <Text class={secondary}>还没有正文绑定关系</Text>
                ) : null}
                {s().plotBindings.map((binding) => {
                  const node = s().storylineNodes.find((n) =>
                    matches(n.id, binding.storylineNodeId),
                  );
                  return (
                    <View class={card + " p-3 gap-2"}>
                      <Text class={"text-sm font-bold" + ink}>
                        {node?.title || "未绑定故事节点"} →{" "}
                        {events().find((e) =>
                          matches(e.id, binding.timelineEventId),
                        )?.title || "未绑定时间节点"}
                      </Text>
                      <Text class={secondary}>
                        {m.chapterName(binding.chapterId) || "未绑定章节"}
                      </Text>
                      <Text class={secondary + " line-clamp-3"}>
                        {binding.anchorText || "未绑定正文锚点"}
                      </Text>
                      <View class={wrap}>
                        {node ? (
                          <Action
                            compact
                            label="编辑"
                            run={() => m.start("node", node.id)}
                          />
                        ) : null}
                        {m.chapterName(binding.chapterId) ? (
                          <Action
                            compact
                            label="跳转定位"
                            run={() => jump(binding)}
                          />
                        ) : null}
                        <Action
                          compact
                          label="解除绑定"
                          run={() => m.unbind(binding)}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </Scroll>
      )}
    </View>
  );
}
function StoryFrame(p: Props) {
  const m = p.app.relations.stories;
  if (p.floating)
    cleanup(
      keymap.bind(
        {
          "mod+k": () => {
            if (p.app.remote.pending()) return;
            m.focusMain();
            p.app.palette.toggleSearch();
          },
        },
        { when: "always", overFocused: true },
      ),
    );
  return (
    <View
      style={
        p.docked
          ? { flex: 1 }
          : { height: Math.max(160, Math.min(330, windowSize().height - 225)) }
      }
    >
      {m.full() ? (
        <Dialog
          open={!p.app.remote.pending()}
          onOpenChange={(e) => {
            if (!e.open && !p.app.remote.pending()) {
              m.resetView();
              m.full.set(false);
            }
          }}
          class="m-auto p-4 rounded-xl bg-[#faf8f2] dark:bg-[#25241f] shadow-lg"
          backdropClass="bg-[#00000066]"
          style={{
            width: windowSize().width - 24,
            height: windowSize().height - 24,
          }}
        >
          <StoryBody {...p} />
        </Dialog>
      ) : (
        <StoryBody {...p} />
      )}
      {m.editing() ? <StoryForm app={p.app} /> : null}
    </View>
  );
}
export function StoryPanel(p: Props) {
  const m = p.app.relations.stories;
  cleanup(() => {
    if (!m.detached()) m.close();
  });
  return <StoryFrame {...p} />;
}
