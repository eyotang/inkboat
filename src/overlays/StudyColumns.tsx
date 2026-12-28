import { StudyText } from "./StudyText";
import { interfaceFont } from "../ui/typography";
import { TopDialog } from "../ui/TopPrompt";
import { studyLayout, chapterBlocks } from "../core/studyLayout";
import {
  fontScale,
  type ScrollRef,
  type ViewRef,
  type JSX,
  List,
  type ListRef,
  computed,
  effect,
  signal,
  Scroll,
  Text,
  View,
  windowSize,
} from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action, feedback } from "../ui/Action";
import { insightAt, insightStart, readingPassages } from "../core/studyReader";
import { Glyph } from "../ui/Glyph";
import { batchCaption, studyPosition } from "../core/studyWork";
import { StudyIndex } from "./StudyIndex";
import { StudyProgress, ink, heading, subtle, card } from "./StudySource";

type Props = { app: ApplicationState };
const accent = "text-sm font-bold text-[#7a3028] dark:text-[#ffbc9a]";
const pane = "gap-3 p-4";
const active = " bg-[#99432b16] border-[#b05a3f74]";
const idle = " border-[#998e7830] hover:bg-[#998e7816]";

function Directory(
  p: Props & { width: number; height: number; selected: () => void },
) {
  const m = p.app.studio.breakdown,
    d = m.directory;
  const caption = () => batchCaption(d.next());
  const offset = signal(0),
    viewport = signal(0);
  // Measure the drawer slot once per layout, never chase wheel offsets.
  const limit = signal<number | undefined>(undefined);
  let slot: ViewRef | undefined;
  let layoutId = 0;
  async function fitSlot() {
    const id = ++layoutId;
    const frame = await slot?.measure();
    if (!frame || id !== layoutId) return;
    // Palette extends to the window bottom at home, with py-5 in overlay mode.
    const outerBottom = windowSize().height - (p.app.palette.fromHome() ? 0 : 20);
    const available = outerBottom - frame.pagePosition.y;
    limit.set(available >= 48 ? Math.floor(available) : undefined);
  }
  let list: ScrollRef | undefined,
    position = 0;
  const menu = signal<{
    chapter: ReturnType<typeof m.current>;
    x: number;
    y: number;
    revision: number;
    deleting: boolean;
  } | null>(null);
  const closeMenu = () => menu.set(null);
  function act(remove: boolean) {
    const item = menu();
    closeMenu();
    if (!item || m.running()) return;
    if (remove) {
      if (item.deleting) m.removeChapter(item.chapter, item.revision);
    } else if (p.app.session.b().chapters.includes(item.chapter)) {
      m.choose(item.chapter);
      if (
        d.rows().find((row) => row.chapter === item.chapter)?.state === "已拆"
      )
        m.notify("暂无待拆章节");
      else m.prepare("chapter");
    }
  }
  const layout = computed(() => studyLayout(d.filtered(), fontScale()));
  const group = computed(() => chapterBlocks(layout(), offset(), viewport()));
  const target = computed(() => m.current());
  effect(() => {
    const current = target(),
      h = viewport();
    d.filter();
    d.query();
    if (!h) return;
    const timer = setTimeout(() => {
      const item = layout().items.find(({ row }) => row.chapter === current);
      if (item && item.top >= position && item.bottom <= position + h) return;
      const y = item
        ? Math.max(0, item.top - (h - (item.bottom - item.top)) / 2)
        : 0;
      list?.scrollTo({ y, animated: false });
    }, 16);
    return () => clearTimeout(timer);
  });
  return (
    <View
      class={
        pane + (p.width ? " border-r" : " border-b") + " border-[#998e7840]"
      }
      testID="studyDirectory"
      style={p.width ? { width: p.width, height: p.height } : {}}
    >
      <View class="flex-row items-center gap-2">
        <Text class={"flex-1 " + heading}>目录</Text>
        <Text class={subtle}>{d.rows().length} 章</Text>
      </View>
      {!d.expanded() ? (
        <View class="flex-row flex-wrap gap-1">
          {d.counts().map((item) => (
            <Button
              testID={"studyFilter-" + item.value}
              selected={item.value === d.filter()}
              class={
                "rounded-full border px-2 py-1" +
                (item.value === d.filter() ? active : idle) +
                feedback
              }
              onPress={() => d.setFilter(item.value)}
            >
              <Text class={subtle}>{item.value}</Text>
            </Button>
          ))}
          {d.query() ? (
            <Action compact label="清除查找" run={() => d.search("")} />
          ) : null}
        </View>
      ) : null}
      <View style={p.width ? { flex: 1 } : { height: 136 }}
        ref={(v) => { slot = v; }} onLayout={() => void fitSlot()}>
      <Scroll
        testID="studyChapterList"
        style={{ flex: 1, maxHeight: limit() }}
        ref={(ref) => {
          list = ref;
        }}
        onLayout={(e) => viewport.set(e.bounds.size.height)}
        onScroll={(e) => {
          position = e.offset.y;
          offset.set(Math.floor(position / 160) * 160);
          if (menu() && !menu()!.deleting) closeMenu();
        }}
      >
        <View style={{ height: Math.max(36, layout().height) }}>
          {!group().length ? (
            <Text class={subtle}>目录中没有匹配的章节</Text>
          ) : null}
          <Each of={group()} key={(block) => block.items[0].row.chapter}>
            {(block) => (
              <View class="absolute left-0 right-0"
                style={{ top: block().top, height: block().height }}>
                <Each of={block().items} key={(entry) => entry.row.chapter}>
                  {(entry) => (
                    <View
                      class="absolute left-0 right-0 gap-1"
                      style={{ top: entry().top - block().top }}
                      onContextMenu={(event) => {
                        if (!m.running()) {
                          if (m.current() !== entry().row.chapter)
                            m.choose(entry().row.chapter);
                          menu.set({
                            chapter: entry().row.chapter,
                            ...event.pagePosition,
                            revision: p.app.session.repo.current(),
                            deleting: false,
                          });
                        }
                      }}
                    >
                      <Button
                        testID={"studyChapter-" + entry().row.number}
                        selected={entry().row.chapter === m.current()}
                        class={
                          "flex-row items-center gap-2 rounded-md px-2 py-2 border" +
                          (entry().row.chapter === m.current() ? active : idle) +
                          feedback
                        }
                        onPress={() => {
                          if (m.current() !== entry().row.chapter)
                            m.choose(entry().row.chapter);
                          p.selected();
                        }}
                      >
                        <Text class={"flex-1 line-clamp-1 " + ink}>
                          {entry().row.chapter.title}
                        </Text>
                        <Glyph
                          name={
                            entry().row.error
                              ? "circleExclamation"
                              : entry().row.state === "拆解中"
                                ? "rotateRight"
                                : entry().row.done
                                  ? "check"
                                  : "clock"
                          }
                          size={11}
                          color={
                            entry().row.error || entry().row.state === "拆解中"
                              ? "#bd5033"
                              : entry().row.done
                                ? "#478664"
                                : "#998e78"
                          }
                        />
                        <Text class={entry().row.error ? accent : subtle}>
                          {entry().row.state === "拆解中" &&
                          m.processing() &&
                          m.processing() !== entry().row.chapter
                            ? "排队中"
                            : entry().row.state}
                        </Text>
                      </Button>
                      {entry().row.error ? (
                        <View class="flex-row gap-1 items-center px-1">
                          <Text class={"flex-1 " + accent}>{entry().row.error}</Text>
                          <Action
                            compact
                            label="重试"
                            testID={"studyRetry-" + entry().row.number}
                            disabled={m.running()}
                            run={() => {
                              m.choose(entry().row.chapter);
                              m.prepare("chapter");
                            }}
                          />
                        </View>
                      ) : null}
                    </View>
                  )}
                </Each>
              </View>
            )}
          </Each>
        </View>
      </Scroll>
      </View>
      {d.next().length > 1 ? (
        <>
          <Text testID="studyEstimate" class={subtle}>
            {caption().summary}
          </Text>
          <Action
            compact
            testID="studyBatch"
            label={caption().label}
            disabled={!d.next().length || m.running()}
            run={() => m.prepare("next")}
          />
        </>
      ) : null}
      {menu() ? (
        <TopDialog
          prompt={!!menu()?.deleting}
          open={!p.app.remote.pending()}
          animation="fade"
          accessibilityLabel={menu()!.deleting ? "删除章节" : "拆书章节操作"}
          backdropClass={menu()!.deleting ? "bg-[#00000055]" : "bg-transparent"}
          class={
            card + " shadow-lg " + (menu()!.deleting ? "m-auto p-5" : "p-2")
          }
          style={
            menu()!.deleting
              ? { width: Math.min(368, windowSize().width - 24) }
              : {
                  width: 152,
                  marginLeft: Math.max(
                    4,
                    Math.min(menu()!.x, windowSize().width - 160),
                  ),
                  marginTop: Math.max(
                    4,
                    Math.min(menu()!.y, windowSize().height - 112),
                  ),
                }
          }
          onOpenChange={(e) => {
            if (!e.open && !p.app.remote.pending()) closeMenu();
          }}
        >
          {menu()!.deleting ? (
            <View class="gap-3">
              <Text class={heading}>删除章节</Text>
              <Text class={ink}>
                将「{menu()!.chapter.title}
                」移入拆书项目的章节回收站？原文件保持不变。
              </Text>
              <View class="flex-row justify-end gap-2">
                <Action label="取消" run={closeMenu} />
                <Action
                  label="确认删除"
                  tone="destructive"
                  run={() => act(true)}
                />
              </View>
            </View>
          ) : (
            <View class="gap-1">
              <Action
                compact
                label="拆解本章"
                testID="studyMenuAnalyze"
                run={() => act(false)}
              />
              {p.app.session.b().studySource ? (
                <Action
                  compact
                  label="删除本章"
                  tone="danger"
                  run={() => menu.set({ ...menu()!, deleting: true })}
                />
              ) : null}
            </View>
          )}
        </TopDialog>
      ) : null}
    </View>
  );
}
export function chapterDirectory() {
  const width = signal(windowSize().width - 90);
  const wide = () => width() >= 840;
  const drawer = signal(false);
  const closeDrawer = () => drawer.set(false);
  effect(() => {
    if (wide()) closeDrawer();
  });
  return {
    width,
    wide,
    closeDrawer,
    visible: () => wide() || drawer(),
    toggle: () => drawer.set(!drawer()),
  };
}

export function StudyColumns(
  p: Props & {
    directory: ReturnType<typeof chapterDirectory>;
    taskHeight: number;
    notice: string;
    review: () => JSX.Element;
  },
) {
  const m = p.app.studio.breakdown,
    chapters = () => p.app.session.b().chapters;
  const number = () => chapters().indexOf(m.current()) + 1;
  const { width, wide, visible, closeDrawer } = p.directory;
  const split = () => width() >= 600;
  const drawer = () => !wide() && visible();
  const tab = signal("正文");
  let insights: ScrollRef | undefined;
  const reviewing = () =>
    !!m.preview()?.jobs[0]?.source && !m.preview()?.jobs[0]?.index;
  const processing = () => m.processing() && !m.indexing();
  effect(() => {
    if (!reviewing()) return;
    closeDrawer();
    tab.set("解析");
    insights?.scrollTo({ y: 0, animated: false });
  });
  const seconds = signal(0);
  effect(() => {
    const chapter = m.processing();
    seconds.set(0);
    if (!chapter || m.indexing()) return;
    const start = m.cliProgress()?.started ?? Date.now();
    seconds.set(Math.floor((Date.now() - start) / 1000));
    const id = setInterval(
      () => seconds.set(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(id);
  });
  const currentRow = () => m.directory.rows()[number() - 1];
  const status = () =>
    currentRow()?.error ||
    (currentRow()?.state === "拆解中"
      ? m.processing() === m.current()
        ? "正在拆解本章"
        : "已加入拆解队列"
      : m.details());
  const height = () =>
    Math.max(
      375,
      windowSize().height -
        p.taskHeight -
        (p.app.palette.fromHome() ? 152 : 232),
    );
  const analysis = () => m.item()?.analysis;
  const nodes = () => analysis()?.outline ?? [];
  const rows = computed(() => readingPassages(m.current()?.body ?? ""));
  let reader: ListRef | undefined;
  const at = (n: number) => insightAt(nodes(), n);
  // A null selection follows the first card until the reader clicks or clears it.
  const selection = signal<number | null>(null);
  const highlight = () => selection() ?? nodes()[0]?.id ?? 0;
  const marked = (n: number) => at(n)?.id === highlight();
  const chosen = () => nodes().find((row) => row.id === highlight());
  function clear() {
    selection.set(0);
  }
  const revealNode = new Map<number, () => void>();
  function focus(id: number, from: "node" | "passage") {
    selection.set(id);
    if (from === "passage") {
      if (!split()) tab.set("解析");
      revealNode.get(id)?.();
      return;
    }
    const target = insightStart(nodes(), id);
    if (!target) return;
    const index = rows().findIndex((row) => row.number === target);
    if (index < 0) return;
    if (!split()) tab.set("正文");
    reader?.scrollToIndex({ index, viewOffset: 12, animated: false });
  }
  let previous = m.current(),
    output = m.item()?.output;
  effect(() => {
    if (previous !== m.current() || output !== m.item()?.output) {
      output = m.item()?.output;
      insights?.scrollTo({ y: 0, animated: false });
      selection.set(null);
      previous = m.current();
    }
  });
  return (
    <View class="gap-3">
      <StudyProgress
        app={p.app}
        done={m.directory.counts()[1].total}
        count={m.plan().count}
        failed={m.directory.counts()[3].total}
      />
      {m.directory.expanded() ? <StudyIndex app={p.app} expandedOnly /> : null}
      {!split() && !drawer() ? (
        <View class="flex-row gap-2">
          {["正文", "解析"].map((name) => (
            <Action
              compact
              label={name === "解析" && m.cliProgress() && tab() !== name
                ? "解析 · 第" + m.cliProgress()!.number + "章 " + seconds() + " 秒"
                : name}
              tone={tab() === name ? "primary" : undefined}
              run={() => tab.set(name)}
            />
          ))}
        </View>
      ) : null}
      <View
        onLayout={(e) => width.set(e.bounds.size.width)}
        testID="studySplit"
        class={
          "rounded-2xl overflow-hidden border border-[#998e7840] bg-[#fbfaf6] dark:bg-[#282722]" +
          (split() ? " flex-row" : "")
        }
      >
        {visible() ? (
          <Directory
            app={p.app}
            width={
              wide()
                ? width() >= 1140
                  ? 240
                  : 200
                : split()
                  ? 260
                  : width() - 2
            }
            height={height()}
            selected={() => {
              closeDrawer();
              tab.set("正文");
            }}
          />
        ) : null}
        <View
          class={pane + (split() ? " flex-1" : "")}
          testID="studyReader"
          style={{
            height: height(),
            flexDirection: "column",
            display:
              !drawer() && (split() || tab() === "正文")
                ? undefined
                : "none",
          }}
        >
          <View class="flex-row items-center gap-2">
            <Text class={"flex-1 line-clamp-2 " + heading}>
              {m.current()?.title || "暂无章节"}
            </Text>
            {highlight() ? (
              <Action compact label="取消高亮" run={() => clear()} />
            ) : null}
          </View>
          {chosen() ? <Text class={subtle}>{chosen()!.title}</Text> : null}
          <Each of={[m.current()]} key={(chapter) => chapter}>
            {() => (
              <List
                class="flex-1"
                testID="studyParagraphs"
                ref={(ref) => {
                  reader = ref;
                }}
                each={rows()}
                keyExtractor={(row) => row.number + "-" + row.part}
                estimatedItemSize={72 * fontScale()}
                contentStyle={{
                  paddingHorizontal: split() ? 24 : 8,
                  paddingVertical: 10,
                }}
                empty={() => <Text class={subtle}>本章没有正文</Text>}
              >
                {(row) => (
                  <View
                    style={{
                      paddingBottom: row().blankAfter * 27,
                      paddingTop: (row().part || row().number === 1 ? 0 : 16) + row().blankBefore * 27,
                    }}
                  >
                    <Button
                      testID={"studyPassage-" + row().number + "-" + row().part}
                      accessibilityLabel={row().text}
                      selected={marked(row().number)}
                      disabled={!at(row().number)}
                      class={
                        "border-b-2 " +
                        (marked(row().number)
                          ? "bg-[#99432b38] border-[#99432b] dark:bg-[#ffbc9a38] dark:border-[#ffbc9a]"
                          : "border-[#00000000]") +
                        feedback
                      }
                      onPress={() => {
                        const node = at(row().number);
                        if (node) focus(node.id, "passage");
                      }}
                    >
                      <Text
                        class={ink}
                        style={{
                          fontFamily: interfaceFont,
                          fontSize: 15,
                          lineHeight: 27,
                        }}
                      >
                        {row().text}
                      </Text>
                    </Button>
                  </View>
                )}
              </List>
            )}
          </Each>
          <Text class={subtle + " line-clamp-2"}>
            {m.current()
              ? studyPosition(number(), chapters().length, m.current())
              : "暂无章节"}
          </Text>
        </View>
        <View
          class={
            pane + (split() ? " border-l" : " border-t") + " border-[#998e7840]"
          }
          testID="studyInsights"
          style={{
            width: split()
              ? drawer()
                ? width() - 262
                : Math.min(360, Math.max(276, Math.round(width() * 0.32)))
              : undefined,
            height: height(),
            flexDirection: "column",
            display: split() || (!drawer() && tab() === "解析") ? undefined : "none",
          }}
        >
          <View class="flex-row items-center gap-2">
            <Glyph name="featherPointed" size={16} color="#aa5238" />
            <Text class={"flex-1 " + heading}>解析面板</Text>
            {analysis() && !reviewing() ? (
              <Action
                compact
                label="重新拆解"
                disabled={m.running()}
                run={() => m.prepare("chapter")}
              />
            ) : null}
          </View>
          {processing() ? (
            <View
              testID="studyInsightTask"
              class="flex-row flex-wrap items-center gap-2"
            >
              <Text class={accent}>{m.message()}</Text>
              <Text class={"flex-1 line-clamp-1 " + ink}>
                {m.processing()?.title}
              </Text>
              <Text class={subtle}>{seconds()} 秒</Text>
              {m.cliProgress() ? (
                <View class="w-full gap-1">
                  <Text class={ink}>第 {m.cliProgress()!.number} 章 · 等待 {m.cliProgress()!.provider} 返回 · {m.cliProgress()!.queued} 章排队</Text>
                  <Text class={subtle}>本章完成后显示解析，单章最多等待 5 分钟。</Text>
                </View>
              ) : null}
              {m.processing() !== m.current() ? (
                <Action
                  compact
                  label="查看当前章"
                  run={() => {
                    const chapter = m.processing();
                    if (chapter) m.choose(chapter);
                    tab.set("解析");
                  }}
                />
              ) : null}
            </View>
          ) : null}
          {!reviewing() && analysis() ? (
            <Text class={subtle}>
              节点 {nodes().length} · 细纲{" "}
              {m.item()?.retained
                ? "保留的上次结果"
                : analysis()?.summary
                  ? "已生成"
                  : "未生成"}
            </Text>
          ) : null}
          <Scroll
            testID="studyInsightBody"
            ref={(r) => {
              insights = r;
            }}
            class="flex-1"
          >
            <View class="gap-3">
              {p.review()}
              {p.notice ? (
                <Text testID="studyInsightNotice" class={ink}>
                  {p.notice}
                </Text>
              ) : null}
              {!analysis() ? (
                reviewing() || (m.cliProgress() && m.processing() === m.current()) ? null : (
                  <View class="p-3 gap-2 rounded-lg bg-[#998e7816]">
                    <Text class={ink}>{status()}</Text>
                    {!m.item()?.output && m.item() && !m.running() ? (
                      <Text class={subtle}>
                        点击「继续拆解」查看本章细纲和关键节点。
                      </Text>
                    ) : null}
                    {m.item()?.output ? (
                      <StudyText text={m.item()?.output ?? ""} />
                    ) : null}
                  </View>
                )
              ) : (
                <>
                  {analysis()?.golden ? (
                    <View class="gap-2">
                      <Text class="text-sm font-bold text-[#96670c] dark:text-[#f2cc79]">
                        黄金三章深拆
                      </Text>
                      {[
                        ["前300字钩子", analysis()?.golden?.hook300],
                        [
                          "人设立住判定",
                          analysis()?.golden?.characterEstablish,
                        ],
                        ["核心困境", analysis()?.golden?.coreDilemma],
                      ].map(([key, text]) =>
                        text ? <Dimension label={key!} desc={text} /> : null,
                      )}
                      {analysis()?.golden?.anchors.map((a) => (
                        <Dimension
                          label="原文锚点"
                          desc={
                            "「" +
                            a.quote +
                            "」" +
                            (a.comment ? "—— " + a.comment : "")
                          }
                        />
                      ))}
                    </View>
                  ) : null}
                  <Text class={accent}>剧情细纲</Text>
                  {analysis()?.summary ? (
                    <View class="gap-2 p-3 rounded-lg bg-[#998e7816]">
                      <Text class={heading}>本章细纲</Text>
                      <Text class={ink}>{analysis()?.summary}</Text>
                    </View>
                  ) : null}
                  <Text class={accent}>关键节点拆解</Text>
                  {nodes().map((node) => (
                    <Button
                      testID={"studyNode-" + node.id}
                      class={
                        "gap-1.5 p-3.5 border rounded-xl bg-[#fffefa] dark:bg-[#302d29]" +
                        (node.id === highlight()
                          ? " border-[#ad5944aa] shadow-sm dark:border-[#ffbc9aaa]"
                          : idle) +
                        feedback
                      }
                      ref={(ref) =>
                        revealNode.set(node.id, () =>
                          ref.reveal({
                            vertical: split() ? "nearest" : "center",
                            animated: false,
                          }),
                        )
                      }
                      selected={node.id === highlight()}
                      onPress={() => focus(node.id, "node")}
                    >
                      <View class="flex-row items-center gap-2">
                        <Text
                          class={"flex-1 font-bold " + ink}
                          style={{ fontSize: 13 }}
                        >
                          {node.title}
                        </Text>
                        <Text class={subtle} style={{ fontSize: 11 }}>
                          {node.startPara
                            ? node.startPara + "-" + node.endPara + "段"
                            : node.range}
                        </Text>
                      </View>
                      <Text class={subtle} style={{ lineHeight: 19 }}>
                        {node.text}
                      </Text>
                      {node.tags.length ? (
                        <View class="flex-row flex-wrap gap-1.5 mt-0.5">
                          {node.tags.map((t) => (
                            <Text
                              class={
                                "border border-[#998e7830] rounded-md px-1.5 py-0.5 " +
                                (t.tone === "hot"
                                  ? "text-[#ac382f] bg-[#d744361a] dark:text-[#ffa598]"
                                  : t.tone === "key"
                                    ? "text-[#883f29] bg-[#a5533629] dark:text-[#ffbc9a]"
                                    : subtle + " bg-[#998e7815]")
                              }
                              style={{ fontSize: 10 }}
                            >
                              {t.text}
                            </Text>
                          ))}
                        </View>
                      ) : null}
                    </Button>
                  ))}
                  {analysis()?.score || analysis()?.rhythm.length ? (
                    <Text class={accent}>爽点节奏</Text>
                  ) : null}
                  {analysis()?.score ? (
                    <Text class={ink}>强度 {analysis()?.score}/5</Text>
                  ) : null}
                  {analysis()?.rhythm.map((r) => (
                    <Dimension
                      label={r.label}
                      meta={r.value && (r.label ? "·" : "") + r.value}
                      desc={r.desc}
                    />
                  ))}
                  {analysis()?.setting.length ? (
                    <Text class={accent}>世界观设定</Text>
                  ) : null}
                  {analysis()?.setting.map((s) => (
                    <Dimension
                      label={s.name}
                      meta={s.type && (s.name ? "·" : "") + s.type}
                      desc={[s.desc, ...s.tags].filter(Boolean).join(" · ")}
                    />
                  ))}
                  {analysis()?.relations.length ? (
                    <Text class={accent}>人物关系</Text>
                  ) : null}
                  {analysis()?.relations.map((r) => (
                    <Dimension
                      label={[r.from, r.to].filter(Boolean).join(" → ")}
                      meta={r.relation}
                      desc={r.desc}
                    />
                  ))}
                </>
              )}
            </View>
          </Scroll>
        </View>
      </View>
    </View>
  );
}

function Dimension(p: { label: string; meta?: string; desc?: string }) {
  return (
    <View class="gap-1 px-3 py-2 rounded-lg border border-[#998e7830] bg-[#998e780a]">
      {p.label || p.meta ? (
        <View class="flex-row flex-wrap gap-1.5 items-center">
          {p.label ? (
            <Text class={"font-bold " + ink} style={{ fontSize: 12 }}>
              {p.label}
            </Text>
          ) : null}
          {p.meta ? (
            <Text class={subtle} style={{ fontSize: 11 }}>
              {p.meta}
            </Text>
          ) : null}
        </View>
      ) : null}
      {p.desc ? (
        <Text class={subtle} style={{ lineHeight: 19 }}>
          {p.desc}
        </Text>
      ) : null}
    </View>
  );
}
