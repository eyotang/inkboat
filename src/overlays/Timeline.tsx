import { interfaceFont } from "../ui/typography";
import { Scroll, Text, View, signal, computed, windowSize } from "nsh";
import { Button } from "nsh/base";
import { Action, dark, feedback } from "../ui/Action";
import { themes } from "../core/skin";
import { Glyph, type IconName } from "../ui/Glyph";
import type { ApplicationState } from "../state/application";
import type { Card } from "../core/cards";
import { matches, type Binding } from "../core/stories";
import { timelineAnchor } from "../core/timeline";
import { heading, ink, muted } from "./WorkflowView";
import { TimelineForm } from "./TimelineForm";
const row = "flex-row items-center flex-wrap gap-1.5";
const rule = "border-[#988e7e42]";
type Props = { app: ApplicationState; mode: "side" | "popout" };
const time = (card: Card) =>
  card.event?.timeLabel || card.event?.timePoint || "未设置时间";
const lane = (card: Card) =>
  card.material?.lineType === "branch" ? "支线" : "主线";
const iconButton =
  "items-center justify-center w-7 h-7 rounded-md border border-[#988e7e55] hover:bg-[#ac815619]" +
  feedback;
const themeFor = (app: ApplicationState) =>
  themes[dark() ? "dark" : app.desk.prefs().paperTone];
function TimelineDetail(p: Props & { card: Card }) {
  const { app } = p,
    m = app.timeline;
  const nodes = () => app.session.b().stories?.storylineNodes ?? [];
  const anchor = () => m.bindings(p.card).find((l) => l.anchorText);
  const linking = signal(false);
  function jump(a?: Binding) {
    const ch = m.chapter(a?.chapterId);
    if (!a?.anchorText || !ch) return m.message.set("原文已变化，无法定位锚点");
    const offset = timelineAnchor(ch.body, a);
    if (offset === undefined) return m.message.set("原文已变化，无法定位锚点");
    if (!app.closing.flush()) return;
    m.message.set("");
    if (p.mode === "popout") app.writingPanels.focusMain("时间线");
    app.manuscript.selectChapter(app.session.b().chapters.indexOf(ch));
    queueMicrotask(() => {
      if (
        app.session.c() === ch &&
        !app.manuscript.locate(a.anchorText!, offset)
      )
        m.message.set("原文已变化，无法定位锚点");
    });
  }
  return (
    <View class="gap-2 p-3">
      <View class={row}>
        <Text class={heading + " flex-1"}>节点详情</Text>
        <Button
          class={iconButton}
          testID="time-edit"
          accessibilityLabel="编辑"
          onPress={() => m.open(p.card)}
        >
          <Glyph name="write" size={12} />
        </Button>
        <Button
          class={iconButton}
          accessibilityLabel="删除"
          onPress={() => m.askRemove(p.card)}
        >
          <Glyph
            name="trash"
            size={12}
            color={dark() ? "#ffbaa7" : "#992e1f"}
          />
        </Button>
      </View>
      {m.removing() === p.card ? (
        <View class={row}>
          <Action compact label="取消" run={() => m.removing.set(null)} />
          <Action
            label="确认删除节点"
            compact
            tone="destructive"
            run={m.remove}
          />
        </View>
      ) : null}
      {[
        ["事件名称", p.card.title],
        ["时间位置", time(p.card)],
        ["关联章节", m.chapterLabel(p.card.material?.chapterId)],
        ["事件摘要", p.card.content || "暂无摘要"],
        ["地点", p.card.event?.location],
        ["事件影响", p.card.event?.effect],
      ].map(([title, value]) =>
        value ? (
          <View class="gap-1">
            <Text class={muted}>{title}</Text>
            <Text
              class={ink}
              style={{
                fontSize: 13,
                fontWeight: title === "事件摘要" ? "normal" : "bold",
              }}
            >
              {value}
            </Text>
          </View>
        ) : null,
      )}
      <View class={row}>
        <Text class={heading + " flex-1"}>关联故事节点</Text>
        <Action compact label="关联" run={() => linking.set(!linking())} />
      </View>
      {linking() ? (
        <View class={row}>
          {!nodes().length ? <Text class={muted}>还没有故事节点</Text> : null}
          {nodes().map((n) => (
            <Action
              compact
              label={n.title}
              run={() => {
                m.bind(n);
                linking.set(false);
              }}
            />
          ))}
        </View>
      ) : null}
      {m.bindings(p.card).map((link) => (
        <View class={row}>
          <Text class={ink + " flex-1"}>
            {nodes().find((n) => matches(n.id, link.storylineNodeId))?.title ||
              link.anchorText ||
              "正文绑定"}
          </Text>
          {link.anchorText && link !== anchor() ? (
            <Action compact label="定位原文" run={() => jump(link)} />
          ) : null}
          <Action compact label="解除绑定" run={() => m.unbind(link)} />
        </View>
      ))}
      <View class={row}>
        <Text class={heading}>正文锚点</Text>
      </View>
      <View class={row}>
        <Action label="绑定选区" compact run={() => m.bind()} />
        <Action
          compact
          label="跳转"
          disabled={!anchor()}
          run={() => jump(anchor())}
        />
      </View>
      <Text class={ink}>{anchor()?.anchorText || "未绑定正文选区"}</Text>
    </View>
  );
}
function Suggest(p: Props) {
  const m = p.app.timeline;
  return (
    <View class="gap-2 p-3">
      <View class={row}>
        <Text class={heading + " flex-1"}>AI 建议区</Text>
        <Action compact label="清空" run={m.clear} />
      </View>
      {!m.answer() ? (
        <View class="gap-2">
          <Text class={muted}>{m.preview()?.code}</Text>
          <Text class={ink}>{m.preview()?.input}</Text>
          <Action
            label={m.busy() ? "生成中…" : "确认生成建议"}
            disabled={m.busy()}
            tone="primary"
            run={m.generate}
          />
        </View>
      ) : null}
      {m.answer()?.ideas.map((item) => (
        <View class="gap-1">
          <Text class={heading}>{item.title}</Text>
          <Text class={muted}>
            {item.timeLabel} · {item.summary}
          </Text>
          <Action compact label="采纳" run={() => m.adopt(item)} />
        </View>
      ))}
      {m.answer()?.issues.map((item) => (
        <View class="gap-1">
          <Text class={heading}>{item.title}</Text>
          <Text class={ink}>{item.message}</Text>
          <Text class={muted}>{item.suggestion}</Text>
        </View>
      ))}
    </View>
  );
}
export function Timeline(p: Props) {
  const { app } = p,
    m = app.timeline,
    over = signal<Card | null>(null);
  const width = signal(560);
  const split = computed(
    () =>
      windowSize().width > 900 &&
      (width() >= 480 || (width() >= 380 && !m.visible().length)),
  );
  const detailWidth = () =>
    width() < 480 ? 166 : Math.max(220, Math.round(width() * 0.3));
  const listWidth = () => width() - (split() ? detailWidth() : 0) - 24;
  const cardWidth = () =>
    Math.floor(
      (listWidth() + 10) / Math.max(1, Math.floor((listWidth() + 10) / 190)),
    ) - 10;
  const theme = () => themeFor(app);
  const caption = (size: number, secondary = false) => ({
    fontFamily: interfaceFont,
    fontSize: size,
    color: secondary ? theme().secondary : theme().ink,
  });
  const editing = computed(() => !!m.draft());
  const tab = (title: string, type: "view" | "filter") => {
    const active = () => m[type]() === title;
    return (
      <Button
        class={
          "h-7 items-center justify-center border hover:opacity-80 " +
          (type === "view" ? "rounded-md" : "rounded-full") +
          feedback
        }
        style={{
          width: 20 + title.length * 13.5,
          borderColor: active()
            ? theme().accent + "83"
            : theme().secondary + "36",
          backgroundColor: active()
            ? theme().accent + "1a"
            : theme().surface + "65",
        }}
        selected={active()}
        testID={"time-tab-" + title}
        onPress={() => m[type].set(title)}
      >
        <Text style={caption(13, !active())}>{title}</Text>
      </Button>
    );
  };
  const tool = (
    label: string,
    size: number,
    run: () => void,
    icon?: IconName,
    disabled = false,
  ) => (
    <Button
      class={
        "h-[30px] items-center justify-center flex-row gap-1.5 border rounded hover:opacity-75" +
        feedback
      }
      style={{
        width: size,
        borderColor: theme().secondary + "69",
        backgroundColor: theme().surface + "77",
        opacity: disabled ? 0.5 : 1,
      }}
      disabled={disabled}
      onPress={run}
    >
      {icon ? <Glyph name={icon} color={theme().secondary} size={12} /> : null}
      <Text style={caption(icon ? 12 : 13, !!icon)}>{label}</Text>
    </Button>
  );
  const groups = computed(() => {
    const map = new Map<string, Card[]>();
    for (const card of m.visible()) {
      const id = card.material?.chapterId ?? "";
      if (!map.has(id)) map.set(id, []);
      map.get(id)!.push(card);
    }
    return Array.from(map, ([id, cards]) => ({ id, cards }));
  });
  const axis = computed(() => m.view() === "时间轴");
  const tile = (card: Card, i: number) => {
    const color = () => (lane(card) === "主线" ? theme().accent : "#657f74");
    return (
      <View
        class="flex-row gap-2"
        style={axis() ? {} : { width: cardWidth() }}
        dragValue={axis() ? m.token(card) : undefined}
        onDragOver={() => over.set(card)}
        onDragLeave={() => over.set(null)}
        onDrop={(e) => {
          over.set(null);
          m.drop(card, e.value);
        }}
      >
        {axis() ? (
          <View class="flex-row gap-2">
            <View class="h-7 w-6 items-center justify-center">
              <Glyph name="gripVertical" size={14} color={theme().secondary} />
            </View>
            <View class="w-[34px] items-center self-stretch">
              {i + 1 < m.visible().length ? (
                <View
                  class="absolute top-6 w-0.5"
                  style={{
                    bottom: -10,
                    backgroundColor: theme().accent + "40",
                  }}
                />
              ) : null}
              <View
                class="items-center justify-center w-[26px] h-[26px] rounded-full border-2"
                style={{ borderColor: color(), backgroundColor: theme().paper }}
              >
                <Text style={caption(12)}>{i + 1}</Text>
              </View>
            </View>
          </View>
        ) : null}
        <Button
          class={
            "flex-1 p-3 gap-1.5 rounded-lg border hover:opacity-85" + feedback
          }
          style={{
            backgroundColor: theme().surface + "ed",
            borderColor:
              m.active() === card || over() === card
                ? theme().accent + "b3"
                : theme().secondary + "40",
            ...(axis()
              ? { borderLeftWidth: 3, borderLeftColor: color() }
              : { borderTopWidth: 3, borderTopColor: color() }),
          }}
          testID={"time-event-" + i}
          selected={m.active() === card}
          onPress={() => {
            m.selected.set(card);
            m.message.set("");
          }}
        >
          <View class={row}>
            <Text class="flex-1" style={caption(12, true)}>
              {time(card)}
            </Text>
            <Text style={caption(12, true)}>{lane(card)}</Text>
          </View>
          <Text class="font-bold" style={caption(15)}>
            {card.title}
          </Text>
          <Text style={caption(13)}>{card.content || "暂无摘要"}</Text>
          <View class={row}>
            <Text style={caption(12, true)}>
              {m.chapterLabel(card.material?.chapterId)}
            </Text>
            <Text style={caption(12, true)}>
              {card.event?.location || "地点未定"}
            </Text>
            <Text style={caption(12, true)}>
              {m.bindings(card).length}个绑定
            </Text>
          </View>
        </Button>
      </View>
    );
  };
  return (
    <View
      class="flex-1"
      testID="timelinePanel"
      onLayout={(e) => width.set(Math.round(e.bounds.size.width))}
    >
      <View class={"flex-row flex-wrap gap-1.5 px-4 py-2.5 border-b " + rule}>
        {["时间轴", "卡片列表", "关联章节"].map((title) => tab(title, "view"))}
      </View>
      <View class={"px-3 py-2.5 gap-2.5 border-b " + rule}>
        <View class="flex-row flex-wrap gap-2.5 items-center justify-between">
          <View class="flex-row flex-wrap gap-1.5">
            {["全部", "主线", "支线", "已绑定", "未绑定"].map((title) =>
              tab(title, "filter"),
            )}
          </View>
          <View
            class="flex-row flex-wrap gap-2"
            style={{ maxWidth: width() - 24 }}
          >
            {tool("新建时间节点", 114, () => m.open(), "plus")}
            {tool("AI提取", 82, () => m.prepare("AI提取"), "wand", m.busy())}
            {tool("补全", 67, () => m.prepare("补全"), "codeBranch", m.busy())}
            {tool(
              "检测",
              67,
              () => m.prepare("检测"),
              "triangleExclamation",
              m.busy(),
            )}
            <View
              testID="timelineSort"
              class="h-[30px] w-[123px] flex-row gap-1.5 justify-center items-center rounded border"
              style={{
                borderColor: theme().secondary + "48",
                backgroundColor: theme().surface + "77",
              }}
            >
              <Glyph
                name="arrowDownWideShort"
                size={12}
                color={theme().secondary}
              />
              <Text style={caption(12, true)}>排序：时间顺序</Text>
            </View>
          </View>
        </View>
        {m.message() && !m.draft() ? (
          <Text class={muted}>{m.message()}</Text>
        ) : null}
      </View>
      <View class={split() ? "flex-1 flex-row" : "flex-1"}>
        <Scroll
          class="flex-1"
          testID="timelineList"
          style={{ backgroundColor: theme().surface + "2b" }}
        >
          {!m.visible().length ? (
            <View class="p-3">
              <View class="items-center justify-center gap-2.5 min-h-[160px]">
                <Glyph name="clock" size={16} color={theme().secondary} />
                <Text style={caption(16, true)}>还没有时间节点</Text>
                {tool("新建第一个节点", 118, () => m.open())}
              </View>
            </View>
          ) : m.view() === "关联章节" ? (
            <View class="p-3 gap-2">
              {groups().map((g) => (
                <View class="gap-1">
                  <Text class={heading}>{m.chapterLabel(g.id)}</Text>
                  {g.cards.map((card) => (
                    <Action
                      compact
                      row
                      selected={m.active() === card}
                      label={
                        time(card) +
                        "　" +
                        card.title +
                        "　" +
                        m.bindings(card).length +
                        "个绑定"
                      }
                      run={() => m.selected.set(card)}
                    />
                  ))}
                </View>
              ))}
            </View>
          ) : (
            <View class={"gap-2.5 p-3 " + (axis() ? "" : "flex-row flex-wrap")}>
              {m.visible().map(tile)}
            </View>
          )}
        </Scroll>
        <Scroll
          testID="timelineDetail"
          class={(split() ? "border-l " : "border-t ") + rule}
          style={{
            backgroundColor: theme().surface + "a8",
            ...(split()
              ? { width: detailWidth() }
              : { flex: 0.8, maxHeight: 320 }),
          }}
        >
          {m.active() ? (
            <TimelineDetail {...p} card={m.active()!} />
          ) : (
            <View class="p-3">
              <View class="min-h-[160px] justify-center items-center">
                <Text style={caption(16, true)}>选择时间节点查看详情</Text>
              </View>
            </View>
          )}
        </Scroll>
      </View>
      {m.preview() ? (
        <Scroll class={"border-t " + rule} style={{ maxHeight: 190 }}>
          <Suggest {...p} />
        </Scroll>
      ) : null}
      {editing() ? <TimelineForm app={app} /> : null}
    </View>
  );
}
