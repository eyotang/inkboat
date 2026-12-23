import { interfaceFont } from "../ui/typography";
import {chapterWords} from "../core/wordCount";
import {grouped} from "../core/home";
import type { ApplicationState } from "../state/application";
import {
  View,
  Scroll,
  Text,
  computed,
  windowSize,
  keymap,
  effect,
  type ScrollRef,
  type InputRef,
  type ViewRef,
} from "nsh";
import { Button, Input, Tooltip } from "nsh/base";
import { Action, feedback } from "../ui/Action";
import { directoryTitle, directoryParts } from "../core/directorySearch";
import { splitTitle } from "../core/library";
import { BookTransfer } from "../overlays/BookTransfer";
import { Glyph } from "../ui/Glyph";
import { colors } from "./Skin";
import { writingSelection } from "./WritingStyle";
import {
  createWritingDirectory,
  type WritingDirectory,
} from "../state/writingDirectory";
import { SectionInfoDialog } from "./SectionInfoDialog";
import { DirectoryMenu } from "./DirectoryMenu";
import { SectionDialog } from "./SectionDialog";

export const directoryWidth = (app: ApplicationState) =>
  windowSize().width >= 1100
    ? Math.min(app.order.width(), windowSize().width - 780)
    : 252;
function DirectoryName(p: {
  app: ApplicationState;
  directory: WritingDirectory;
}) {
  const m = p.directory,
    composing = p.app.closing.composing;
  effect(() => {
    if (!composing())
      return keymap.bind(
        { escape: m.cancel },
        { when: "always", overFocused: true },
      );
  });
  let input: InputRef | undefined,
    engaged = false;
  return (
    <View
      class="absolute left-7 right-2 h-8 justify-center rounded border px-1"
      style={{
        zIndex: 3,
        backgroundColor: colors(p.app).paper,
        borderColor: colors(p.app).accent,
      }}
      captureKeys={composing() ? [] : ["escape"]}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !composing()) m.cancel();
      }}
    >
      <Input
        testID="directory-name"
        class="h-8"
        autoFocus
        style={{ fontSize: 14, color: colors(p.app).ink }}
        value={m.name()}
        onChange={(e) => m.name.set(e.value)}
        ref={(ref) => {
          input = ref;
          ref.reveal({ vertical: "nearest", animated: false });
        }}
        onFocus={() => {
          engaged = true;
          input?.setSelection(0, m.name().length);
        }}
        onCompositionChange={(e) => composing.set(e.composing)}
        onSubmit={m.finish}
        onBlur={() => {
          if (engaged) m.finish();
        }}
      />
    </View>
  );
}

function ReadMenu(p: {
  directory: WritingDirectory;
  kind: "chapter" | "volume";
  index: number;
}) {
  let anchor: ViewRef;
  return (
    <View ref={(v) => (anchor = v)}>
      <Button
        class={
          "w-7 h-9 justify-center items-center rounded hover:bg-[#978a7825]" +
          feedback
        }
        accessibilityLabel={
          p.kind === "volume" ? "更多分卷操作" : "更多章节操作"
        }
        onPress={async () => {
          const rect = await anchor.measure();
          if (rect && p.directory.locked())
            p.directory.show(p.kind, p.index, rect.pagePosition);
        }}
      >
        <Glyph name="ellipsis" size={13} />
      </Button>
    </View>
  );
}

export function Directory(p: {
  app: ApplicationState;
  workflowMode?: boolean;
}) {
  const app = p.app,
    { b } = app.session,
    { query, drawer, wide, visible, drawerClosed } = app.navigation,
    { payload, info } = app.order;
  const m = createWritingDirectory(app);
  const { sections, picked, toggle, drop, collapsed, locked, groups } = m;
  const files = () => (locked() ? "导出章节" : "导入 / 导出");
  const work = () =>
    (p.workflowMode ?? app.workflow.open()) ? app.workflow.task() : undefined;
  function progress(
    chapter: ReturnType<ApplicationState["session"]["c"]> | undefined,
  ) {
    const task = work();
    if (!chapter || !task) return "";
    if (task.currentChapterId && task.currentChapterId === chapter.workflowId) {
      if (task.status === "review_required") return "待确认";
      if (task.status === "running" && app.workflow.contentLocked(chapter))
        return "生成中";
    }
    if (chapter.workflowIncomplete) return "未完成";
    return chapter.prosePlan &&
      chapter.workflowIncomplete !== false &&
      !chapter.body.trim()
      ? "待生成"
      : "";
  }
  let scroll: ScrollRef | undefined,
    origin = 280,
    resizing = false;
  const composition = (e: { composing: boolean }) =>
    app.closing.composing.set(e.composing);
  const highlight = (label: string) => {
    const parts = directoryParts(label, query());
    if (parts.length === 1) return label;
    return parts.map((part, i) => i % 2 ? (
      <Text style={{ backgroundColor: "#ffeb3b80", fontWeight: "600" }}>{part}</Text>
    ) : part);
  };
  const muted = "text-xs text-[#746c60] dark:text-[#c4bbae]";
  const serif = interfaceFont;
  const hint = (label: string) => (
    <Tooltip class="rounded bg-[#423c34] px-2 py-1">
      <Text class="text-xs text-white">{label}</Text>
    </Tooltip>
  );
  const catalogTool =
    "w-5 h-7 items-center justify-center rounded hover:bg-[#988f7d1f]" +
    feedback;
  return (
    <View
      testID="writingDirectory"
      class={!wide() && !visible() ? "hidden" : wide() ? "" : "flex-1"}
      style={
        wide()
          ? {
              width: visible() ? directoryWidth(app) : 0,
              zIndex: 1,
              overflow: "visible",
            }
          : {}
      }
    >
      <View
        class={visible() ? "flex-1 border-r pt-3" : "hidden"}
        style={{borderColor: colors(app).divider}}
      >
        <View class="pl-3 pr-[11px] gap-3">
          <View class="h-9 rounded border border-[#b9b1a5] dark:border-[#615b52] flex-row items-center px-3" style={{backgroundColor: colors(app).input}}>
            <Input
              class="flex-1 h-9"
              style={{
                color: colors(app).ink,
                fontFamily: serif,
                fontSize: 14,
                placeholderColor: colors(app).secondary + "91",
              }}
              testID="bookSearch"
              placeholder="搜索全书"
              value={query()}
              onCompositionChange={composition}
              onChange={(e) => query.set(e.value)}
            />
            {query() ? (
              <Button
                accessibilityLabel="清除搜索"
                tooltip={hint("清除搜索")}
                onPress={() => query.set("")}
                class={"h-8 w-5 items-end justify-center" + feedback}
              >
                <Glyph name="close" size={13} color={colors(app).secondary} />
              </Button>
            ) : (
              <Glyph
                name="search"
                size={12}
                color={colors(app).secondary + "80"}
              />
            )}
          </View>
          {!locked() ? (
            <View class="flex-row gap-2">
              <Button
                class={
                  "flex-1 h-[34px] rounded justify-center items-center shadow-sm hover:opacity-90" +
                  feedback
                }
                style={{ backgroundColor: colors(app).accent }}
                accessibilityLabel="新建章节"
                onPress={() => m.add()}
              >
                <Text class="text-sm text-white">新建章</Text>
              </Button>
              <Button
                class={
                  "flex-1 h-[34px] rounded justify-center items-center border border-[#aaa194] dark:border-[#827c70] bg-[#ffffff52] dark:bg-[#ffffff08] hover:bg-[#978a781d]" +
                  feedback
                }
                onPress={m.create}
              >
                <Text class="text-sm" style={{ color: colors(app).ink }}>
                  新建卷
                </Text>
              </Button>
            </View>
          ) : null}
          {m.notice() ? <Text class={muted}>{m.notice()}</Text> : null}
          <View class="flex-row h-8 items-center gap-0.5">
            <Text class={"flex-1 " + muted} style={{ fontFamily: serif }}>
              目录
            </Text>
            {b().sectionTrash?.length ? (
              <Button
                class={"py-1 px-2" + feedback}
                accessibilityLabel="回收站"
                onPress={() => {
                  if (m.allowed(false)) sections.trash();
                }}
              >
                <Text class={muted}>回收站</Text>
              </Button>
            ) : null}
            {!locked() ? (
              <Button
                class={catalogTool}
                accessibilityLabel="删除选中章节/分卷"
                tooltip={hint("删除选中章节/分卷")}
                onPress={m.remove}
                onContextMenu={() => {
                  if (m.allowed(false)) sections.trash();
                }}
              >
                <Glyph name="trash" size={12} />
              </Button>
            ) : null}
            <Button
              class={catalogTool}
              accessibilityLabel={files()}
              tooltip={hint(files())}
              onPress={() =>
                m.show("files", 0, {
                  x: directoryWidth(app) - (locked() ? 32 : 54),
                  y: locked() ? 148 : 194,
                })
              }
            >
              <Glyph name="upload" size={12} />
            </Button>
            {!locked() ? (
              <Button
                class={catalogTool}
                accessibilityLabel="排序"
                tooltip={hint("排序")}
                onPress={() =>
                  m.show("sort", 0, { x: directoryWidth(app) - 32, y: 194 })
                }
              >
                <Glyph name="sort" size={13} />
              </Button>
            ) : null}
          </View>
          {!locked() && sections.recoverable() ? (
            <View class="flex-row gap-2 items-center pb-1">
              <Text class={"flex-1 " + muted}>已移到回收站</Text>
              <Button
                class={"px-2 py-1" + feedback}
                onPress={() => sections.restore(sections.recoverable())}
              >
                <Text
                  class="text-xs font-bold"
                  style={{ color: colors(app).accent }}
                >
                  撤销删除
                </Text>
              </Button>
            </View>
          ) : null}
        </View>
        <Scroll
          ref={(r) => (scroll = r)}
          class="flex-1 border-t border-[#9f958729]"
        >
          {!groups().length ? (
            <View class="items-center py-12 px-6 gap-4">
              <Glyph name="search" size={48} color={colors(app).secondary + "2e"} />
              <Text class="text-sm" style={{color: colors(app).secondary + "99"}}>
                {query().trim() ? "未找到匹配的章节或卷" : "暂无章节"}
              </Text>
            </View>
          ) : null}
          <Each of={groups()}>
            {(group) => (
              <View>
                <View
                  testID={"volume-" + group().index}
                  class="group flex-row h-10 items-center gap-1 pl-4 pr-4 hover:bg-[#978a781d]"
                  style={{
                    backgroundColor:
                      picked() === group().name
                        ? colors(app).accent + "14"
                        : undefined,
                  }}
                  onContextMenu={(e) =>
                    m.show("volume", group().index, e.pagePosition)
                  }
                  dragValue={payload("volume", group().index)}
                  onDrop={(e) => drop("volume", group().index, e.value)}
                >
                  <Button
                    class={"flex-1 flex-row h-10 items-center gap-2" + feedback}
                    selected={picked() === group().name}
                    onPress={() => toggle(group().name)}
                  >
                    <Glyph
                      name={collapsed(group().name) ? "folder" : "folderOpen"}
                      size={16}
                      color={colors(app).ink}
                    />
                    <Text
                      class="flex-1 text-sm line-clamp-1"
                      style={{
                        fontFamily: serif,
                        color:
                          picked() === group().name
                            ? colors(app).accent
                            : colors(app).ink,
                      }}
                    >
                      {highlight(group().name || "未分卷")}
                    </Text>
                    <Text
                      class="text-xs group-hover:opacity-0"
                      style={{
                        color: colors(app).secondary + "8a",
                        fontFamily: serif,
                      }}
                    >
                      {group().rows.length}章
                    </Text>
                  </Button>
                  <View class="absolute right-1 flex-row items-center opacity-0 group-hover:opacity-100">
                    {locked() ? (
                      <ReadMenu
                        directory={m}
                        kind="volume"
                        index={group().index}
                      />
                    ) : (
                      <>
                        <Button
                          class={"py-2 px-1" + feedback}
                          accessibilityLabel={
                            "在卷中新建章节 · " + group().name
                          }
                          onPress={() => m.add(group().name)}
                        >
                          <Glyph name="plus" size={13} />
                        </Button>
                        <Button
                          testID={"section-volume-" + group().index}
                          accessibilityLabel={"管理分卷 · " + group().name}
                          class={
                            "items-center justify-center w-7 h-9 rounded hover:bg-[#978a7825]" +
                            feedback
                          }
                          onPress={() => m.manage("volume", group().index)}
                        >
                          <Glyph name="ellipsis" size={13} />
                        </Button>
                      </>
                    )}
                  </View>
                </View>
                <Each of={collapsed(group().name) ? [] : group().rows}>
                  {(index) => {
                    const item = () => b().chapters[index()];
                    const active = () =>
                      picked() === undefined && index() === b().index;
                    const displayed = () => item() ? directoryTitle(item()!) : "";
                    const title = () => splitTitle(displayed());
                    const badge = computed(() => progress(item()));
                    const tint = () =>
                      badge() === "生成中"
                        ? colors(app).accent
                        : badge() === "待确认"
                          ? "#ac701c"
                          : colors(app).secondary;
                    const ink = () => colors(app).ink;
                    return (
                      <View
                        class="group flex-row items-center"
                        onContextMenu={(e) =>
                          m.show("chapter", index(), e.pagePosition)
                        }
                        dragValue={payload("chapter", index())}
                        onDrop={(e) => drop("chapter", index(), e.value)}
                        testID={"chapter-drag-" + index()}
                      >
                        <Button
                          testID={"chapter-" + index()}
                          selected={active()}
                          class={
                            "flex-1 flex-row items-center h-10 pl-7 pr-4 gap-2 hover:bg-[#978a781d]" +
                            feedback
                          }
                          style={{
                            borderLeftWidth: 3,
                            borderLeftColor: active()
                              ? colors(app).accent
                              : "transparent",
                            backgroundImage: active()
                              ? writingSelection(app)
                              : undefined,
                          }}
                          onPress={() => m.select(index(), true)}
                        >
                          {!query().trim() && title().number ? (
                            <Text
                              class="text-sm"
                              style={{
                                color: ink(),
                                fontFamily: serif,
                                fontWeight: active() ? "bold" : "normal",
                              }}
                            >
                              {title().number}
                            </Text>
                          ) : null}
                          <Text
                            class="flex-1 text-sm line-clamp-1"
                            style={{
                              color: ink(),
                              fontFamily: serif,
                              fontWeight: active() ? "bold" : "normal",
                            }}
                          >
                            {query().trim() ? highlight(displayed()) : title().name}
                          </Text>
                          {badge() ? (
                            <View
                              class="rounded-full px-[7px] py-0.5 group-hover:opacity-0"
                              style={{ backgroundColor: tint() + "1f" }}
                              testID={"directory-progress-" + index()}
                            >
                              <Text style={{ fontSize: 10, color: tint() }}>
                                {badge()}
                              </Text>
                            </View>
                          ) : (
                            <Text
                              testID={"directory-words-"+index()}
                              class="text-xs group-hover:opacity-0"
                              style={{
                                color: colors(app).secondary + "b0",
                                fontFamily: serif,
                              }}
                            >
                              {item() ? grouped(chapterWords(item()!,app.desk.prefs())) : "0"}
                            </Text>
                          )}
                        </Button>
                        {locked() ? (
                          <View class="absolute right-1 opacity-0 group-hover:opacity-100">
                            <ReadMenu
                              directory={m}
                              kind="chapter"
                              index={index()}
                            />
                          </View>
                        ) : (
                          <Button
                            testID={"section-chapter-" + index()}
                            accessibilityLabel={
                              "管理章节 · " + (item()?.title ?? "")
                            }
                            class={
                              "absolute right-1 items-center justify-center w-7 h-9 rounded hover:bg-[#978a7825] opacity-0 group-hover:opacity-100 focus-visible:opacity-100" +
                              feedback
                            }
                            onPress={() => m.manage("chapter", index())}
                          >
                            <Glyph name="ellipsis" size={13} />
                          </Button>
                        )}
                        {m.target() && m.target() === item() ? (
                          <DirectoryName app={app} directory={m} />
                        ) : null}
                      </View>
                    );
                  }}
                </Each>
              </View>
            )}
          </Each>
        </Scroll>
        {!wide() ? (
          <Action
            label="返回写作"
            run={() => {
              drawer.set(false);
              drawerClosed.set(true);
            }}
          />
        ) : null}
        {sections.view() ? (
          <SectionDialog app={app} actions={sections} />
        ) : null}
        {m.menu() ? <DirectoryMenu app={app} directory={m} /> : null}
        {info.open() ? (
          <SectionInfoDialog
            app={app}
            saved={(volume, created) => {
              m.reveal(volume);
              if (created) {
                picked.set(volume);
                scroll?.scrollToEnd();
              }
            }}
          />
        ) : null}
        {app.bookTransfer.mode() ? (
          <BookTransfer app={app} write={() => app.navigation.enter()} />
        ) : null}
      </View>
      {wide() && visible() ? (
        <View
          testID="directory-resize"
          class="absolute right-0 top-0 bottom-0 w-1 hover:bg-[#8a584666]"
          style={{ cursor: "col-resize" }}
          onPanStart={() => {
            origin = directoryWidth(app);
            resizing = true;
          }}
          onPanEnd={(e) => {
            resizing = false;
            app.order.resize(
              e.cancelled ? origin : origin + e.translation.x,
              true,
            );
          }}
          onMouseMove={(e) => {
            if (resizing && e.pressedButton === "left")
              app.order.resize(e.pagePosition.x);
          }}
        />
      ) : null}
      {wide() ? (
        <Button
          testID="directoryHandle"
          accessibilityLabel={
            windowSize().height >= 540
              ? "目录"
              : visible()
                ? "收起目录"
                : "展开目录"
          }
          tooltip={hint(visible() ? "收起目录" : "展开目录")}
          class={
            "absolute items-center justify-center w-4 h-10 rounded-r border border-[#998d7966] hover:opacity-75" +
            feedback
          }
          style={{
            backgroundColor: colors(app).surface,
            right: -15,
            top: "50%",
            marginTop: -20,
          }}
          onPress={() => {
            if (!m.allowed(false)) return;
            drawer.set(false);
            drawerClosed.set(!drawerClosed());
          }}
        >
          <Glyph name={visible() ? "left" : "right"} size={9} />
        </Button>
      ) : null}
    </View>
  );
}
