import { interfaceFont } from "../ui/typography";
import {
  Clipboard,
  Scroll,
  View,
  Text,
  signal,
  computed,
  windowSize,
  type ScrollRef,
} from "nsh";
import { Button, DatePicker, Input, Pagination, Select } from "nsh/base";
import type { ApplicationState } from "../state/application";
import {
  filterRecords,
  maxRecords,
  missingUsage,
  recordDuration,
  recordPage,
  recordRange,
  sceneOptions,
  recordSizes,
  recordText,
  invocationTime,
  summarizeInvocations,
  type Invocation,
  type InvocationPreview,
} from "../core/records";
import { bookLabel } from "../core/identity";
import { grouped } from "../core/home";
import { dark, feedback } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";
import { centerColors } from "./CenterParts";

type Props = {
  app: ApplicationState;
  width?: () => number;
  height?: () => number;
};
type Colors = () => ReturnType<typeof centerColors>;
const popup =
  "rounded-lg shadow-lg p-1 border border-[#b8afa36b] bg-[#fffefa] dark:bg-[#302d29]";
const item =
  "flex-row items-center h-8 px-2 rounded text-sm text-[#302820] dark:text-[#faf7ef] focus:bg-[#efe8dd] dark:focus:bg-[#425c59] selected:font-bold";
const field =
  "flex-row items-center h-9 gap-2 px-2.5 rounded-md border border-[#bfb7ab] dark:border-[#696054] hover:border-[#947d6b]";
const segment =
  "h-[26px] px-3 items-center justify-center rounded-md hover:bg-[#907c6914]" +
  feedback;
const small = "text-xs leading-[17px]";
const success = () => (dark() ? "#addaba" : "#364b37");
const failure = () => (dark() ? "#f5b7a7" : "#732c20");
const tone = (status: string, fallback: string) =>
  status === "成功" ? success() : status === "失败" ? failure() : fallback;
const wash = (status: string, fallback: string) =>
  status === "成功"
    ? dark()
      ? "#294535"
      : "#e8eee8"
    : status === "失败"
      ? dark()
        ? "#532f27"
        : "#f4e6e2"
      : fallback;
const cardStyle = (c: Colors) => ({
  borderColor: c().border,
  backgroundColor: c().control,
});
const shortText = (t: string) =>
  t
    .slice(0, 80)
    .replace(/[\ud800-\udbff]$/, "")
    .replace(/\s+/g, " ")
    .trim();

function Summary(p: {
  total: () => ReturnType<typeof summarizeInvocations>;
  estimated: boolean;
  colors: Colors;
  width: number;
}) {
  const c = p.colors;
  const total = p.total;
  const tiles: [string, IconName, () => number][] = [
    ["总次数", "fileLines", () => total().total],
    ["成功", "circleCheck", () => total().success],
    ["失败", "circleXmark", () => total().failed],
    ["Token 用量", "coins", () => total().input + total().output],
  ];
  const cols = () => (p.width < 560 ? 2 : 4);
  const width = () => (p.width + 12) / cols() - 12;
  const compact = () => width() < 168;
  return (
    <View class="flex-row flex-wrap gap-3">
      {tiles.map(([label, icon, number], i) => (
        <View
          testID={"record-total-" + i}
          class="flex-row items-center border rounded-xl"
          style={{
            ...cardStyle(c),
            width: width(),
            minHeight: 74,
            gap: compact() ? 6 : 12,
            paddingHorizontal: compact() ? 8 : 16,
            paddingVertical: 12,
          }}
        >
          <View
            class="rounded-full items-center justify-center"
            style={{
              width: compact() ? 30 : 42,
              height: compact() ? 30 : 42,
              backgroundColor: wash(
                label,
                i === 3 ? (dark() ? "#503f24" : "#fbeac3") : c().accent + "1d",
              ),
            }}
          >
            <Glyph
              name={icon}
              size={17}
              color={tone(
                label,
                i === 3 ? (dark() ? "#f4cd8b" : "#996e33") : c().accent,
              )}
            />
          </View>
          <View class="flex-1 gap-[3px]">
            <Text
              class={small}
              style={{ color: c().muted, fontFamily: interfaceFont }}
            >
              {label}
              {i === 3 && p.estimated ? "（含估算）" : ""}
            </Text>
            <Text
              class="font-bold text-xl leading-6 line-clamp-1"
              style={{ color: c().ink, fontFamily: interfaceFont }}
            >
              {grouped(number())}
            </Text>
            {i === 3 && total().unknown ? (
              <Text class="text-[11px]" style={{ color: c().muted }}>
                另有 {total().unknown} 次调用未获取到用量
              </Text>
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
}

function Segments(p: {
  name: string;
  items: string[];
  current: string;
  choose: (label: string) => void;
  colors: Colors;
  narrow: boolean;
}) {
  const c = p.colors,
    active = (v: string) => p.current === v;
  return (
    <View class="flex-row items-center gap-2">
      <Text class={small} style={{ color: c().muted, fontFamily: interfaceFont }}>
        {p.name}
      </Text>
      <View
        class="flex-row p-[3px] gap-0.5 rounded-lg"
        style={{ backgroundColor: c().ink + "12" }}
      >
        {p.items.map((v) => (
          <Button
            class={segment + (active(v) ? " shadow-sm" : "")}
            testID={"record-" + v}
            selected={active(v)}
            accessibilityLabel={v}
            style={{
              paddingHorizontal: p.narrow ? 6 : 12,
              backgroundColor: active(v) ? wash(v, c().control) : "transparent",
            }}
            onPress={() => p.choose(v)}
          >
            <Text
              class={active(v) ? small + " font-bold" : small}
              style={{ color: tone(v, active(v) ? c().accent : c().muted) }}
            >
              {v}
            </Text>
          </Button>
        ))}
      </View>
    </View>
  );
}

function DateField(p: {
  title: string;
  id: string;
  value: string;
  change: (date: string) => void;
  width: number;
  colors: Colors;
  range?: (days: number) => void;
}) {
  const c = p.colors;
  const open = signal(false);
  return (
    <View style={{ width: p.width }}>
      <DatePicker
        testID={p.id}
        accessibilityLabel={p.title}
        open={open()}
        onOpenChange={(e) => open.set(e.open)}
        value={p.value || null}
        cleanable
        firstDayOfWeek={1}
        clearButtonAccessibilityLabel={"清除" + p.title}
        clearButtonClass="w-6 items-center justify-center"
        clearButton={<Glyph name="close" size={10} color={c().muted} />}
        onChange={(e) => p.change(typeof e.value === "string" ? e.value : "")}
        popupClass={popup}
        contentClass="p-2"
        calendarClass="gap-1"
        rowClass="gap-1"
        headerClass="items-center gap-1"
        bodyClass="gap-1"
        previousAccessibilityLabel="上个月"
        nextAccessibilityLabel="下个月"
        itemClass="flex-1 h-7 min-w-[28px] items-center justify-center rounded text-xs text-[#392d21] dark:text-[#fbf7ee] hover:bg-[#9d866a22] selected:bg-[#803d2c] selected:text-white focus-visible:ring-2 focus-visible:ring-[#ad452f] data-outside:opacity-40"
        header={
          p.range ? (
            <View class="flex-row mb-1 gap-0.5">
              {(
                [
                  ["不限时间", 0],
                  ["今天", 1],
                  ["近 7 天", 7],
                  ["近 30 天", 30],
                ] as const
              ).map(([label, n]) => (
                <Button
                  class={"px-1.5 py-2 rounded hover:bg-[#947a631a]" + feedback}
                  onPress={() => {
                    p.range?.(n);
                    open.set(false);
                  }}
                >
                  <Text class={small} style={{ color: c().accent }}>
                    {label}
                  </Text>
                </Button>
              ))}
            </View>
          ) : undefined
        }
        trigger={
          <View class={field}>
            <Glyph name="calendarDays" size={12} color={c().muted} />
            <Text
              class="flex-1 line-clamp-1"
              style={{
                color: p.value ? c().ink : c().muted,
                fontSize: p.width < 146 ? 12 : 14,
              }}
            >
              {p.value || p.title}
            </Text>
          </View>
        }
      />
    </View>
  );
}

function Detail(p: {
  row: Invocation;
  preview?: InvocationPreview;
  colors: Colors;
  wide: boolean;
  history: boolean;
}) {
  const c = p.colors,
    r = p.row;
  const message = signal("");
  const status = () =>
    r.status === "失败"
      ? "调用失败。原始错误可能含私密内容，未保留。"
      : r.status === "已取消"
        ? "本次调用已取消。"
        : r.status === "生成中"
          ? "正在生成，尚无最终输出。"
          : "";
  async function copy(text: string) {
    try {
      const result = await Clipboard.writeText(text);
      message.set(
        result === "written"
          ? "已复制"
          : result === "failed"
            ? "复制失败，请重试"
            : "已请求复制",
      );
    } catch {
      message.set("复制失败，请重试");
    }
  }
  const block = (title: string, text: string, empty: string) => (
    <View class={p.wide ? "flex-1 gap-1.5" : "gap-1.5"}>
      <View class="flex-row items-center justify-between">
        <Text class={small + " font-bold"} style={{ color: c().ink }}>
          {title}
        </Text>
        <Button
          testID={"record-copy-" + title}
          accessibilityLabel={"复制" + title}
          disabled={!text}
          onPress={() => void copy(text)}
          class={
            "rounded border px-2 py-0.5 hover:bg-[#9d866a17] disabled:opacity-50" +
            feedback
          }
          style={{ borderColor: c().border }}
        >
          <Text class="text-[11px]" style={{ color: c().accent }}>
            复制
          </Text>
        </Button>
      </View>
      <Scroll
        class="border rounded-lg max-h-[280px]"
        style={{ ...cardStyle(c) }}
      >
        <Text
          class="px-3 py-2.5 text-[13px] leading-[21px]"
          style={{ color: text ? c().ink : c().muted }}
        >
          {text || empty}
        </Text>
      </Scroll>
    </View>
  );
  return (
    <View
      testID="recordDetail"
      class="gap-2 pr-3.5 pb-3.5"
      style={{
        paddingLeft: p.wide ? 58 : 14,
        backgroundColor: c().accent + "0a",
      }}
    >
      <View class="flex-row gap-2 flex-wrap justify-between">
        <Text class={small} style={{ color: c().ink }}>
          {(r.image ? "生图 AI" : "文字 AI") +
            (r.bookId ? " · 作品 #" + r.bookId : "") +
            " · " +
            r.task}
        </Text>
        <Text class={small} style={{ color: c().muted }}>
          输入 {grouped(r.inputTokens)} / 输出 {grouped(r.outputTokens)}
          {r.estimated ? " · 按字数估算" : ""}
        </Text>
      </View>
      <Text class={small} style={{ color: c().muted }}>
        {[
          r.book,
          r.model,
          invocationTime(r),
          r.duration ? recordDuration(r.duration) : "",
        ]
          .filter(Boolean)
          .join(" · ")}
      </Text>
      {status() ? (
        <Text
          class={small}
          style={{ color: r.status === "失败" ? failure() : c().muted }}
        >
          {status()}
        </Text>
      ) : null}
      {p.preview ? (
        <View class={p.wide ? "flex-row gap-3" : "gap-3"}>
          {block("输入", p.preview.input, "（未保留输入）")}
          {block(
            "输出",
            p.preview.output,
            r.image
              ? "（调用记录不保存图片）"
              : r.status === "失败"
                ? "（调用失败，没有输出）"
                : "（空）",
          )}
        </View>
      ) : null}
      <Text class={small} style={{ color: c().muted }}>
        {p.history
          ? "仅预览作品中已保存的内容，每项最多 2,000 字。"
          : r.ledger?.text
            ? "输入和输出各保留前 2,000 字，随完整备份保存。"
            : p.preview
              ? "输入和输出各预览前 2,000 字，仅在本次运行中可见。"
              : "本机仅保存最近 " +
                grouped(maxRecords) +
                " 次调用的概要，未保存输入和输出。"}
      </Text>
      {message() ? (
        <Text class={small} style={{ color: c().accent }}>
          {message()}
        </Text>
      ) : null}
    </View>
  );
}

export function Records(p: Props) {
  const { data, b } = p.app.session;
  const calls = p.app.records;
  const c = () => centerColors(p.app);
  const width = () => p.width?.() ?? Math.max(270, windowSize().width - 360);
  const wide = () => windowSize().width > 1100 && width() >= 808;
  const history = signal(false),
    only = signal(false),
    kind = signal("全部类型"),
    status = signal("全部状态");
  const start = signal(""),
    end = signal(""),
    scene = signal(""),
    query = signal("");
  const page = signal(1),
    size = signal(10),
    expanded = signal<Invocation | null>(null);
  const savedTexts = new WeakMap<Invocation, () => InvocationPreview>();
  const saved = computed(() =>
    data().books.flatMap((book) =>
      book.runs
        .filter((run) => !run.turn?.removed)
        .map((run) => {
          const row: Invocation = {
            book: bookLabel(data(), book),
            bookId: book.localBookId,
            task: run.task,
            model: run.model,
            start: run.time,
            duration: 0,
            status: "成功",
            inputTokens: run.inputTokens,
            outputTokens: run.outputTokens,
            image: false,
          };
          savedTexts.set(row, () => ({
            input: recordText(
              run.turn?.event?.label ?? run.turn?.question ?? "",
            ),
            output: recordText(run.output),
          }));
          return row;
        }),
    ),
  );
  const source = () => (history() ? saved() : calls.rows());
  const preview = (row: Invocation) =>
    history() ? savedTexts.get(row)?.() : calls.preview(row);
  const scenes = computed(() =>
    sceneOptions(source()).map(({ value, title }) => ({
      value,
      title,
      group: history() ? "作品生成历史" : "本地调用",
    })),
  );
  const statuses = () =>
    status() === "已取消" || source().some((r) => r.status === "已取消")
      ? ["全部状态", "成功", "失败", "生成中", "已取消"]
      : ["全部状态", "成功", "失败", "生成中"];
  const rows = computed(() =>
    filterRecords(
      source(),
      {
        kind: kind(),
        status: status(),
        sceneCode: scene(),
        keyword: query(),
        start: start(),
        end: end(),
        bookId: only() ? b().localBookId : undefined,
      },
      preview,
    ),
  );
  const totals = computed(() => summarizeInvocations(rows()));
  const list = computed(() => recordPage(rows(), page(), size()));
  const open = (row: Invocation) => {
    const current = expanded();
    return (
      current === row ||
      !!(
        current &&
        calls.preview(current) &&
        calls.preview(row) === calls.preview(current)
      )
    );
  };
  let scroll: ScrollRef | undefined;
  function reset(next = 1) {
    page.set(next);
    expanded.set(null);
    scroll?.scrollTo({ y: 0, animated: false });
  }
  function switchMode() {
    history.set(!history());
    kind.set("全部类型");
    status.set("全部状态");
    scene.set("");
    reset();
  }
  function setRange(days: number) {
    const [from, to] = recordRange(days);
    start.set(from);
    end.set(to);
    reset();
  }
  const datesWidth = () => Math.min(220, Math.floor((width() - 50) / 2));
  const columns = () => Math.max(380, width() - 2 - 28 - 48 - 168 - 72 - 110);
  const column = (i: number) =>
    [(columns() * 1.6) / 2.6, columns() / 2.6, 168, 72, 110][i];
  const side = (text: string, i: number, header = false) => (
    <Text
      class={i === 4 ? "line-clamp-1 text-right" : "line-clamp-1"}
      style={{
        width: column(i),
        fontSize: header ? 12 : i === 4 ? 13 : 12.5,
        fontFamily: header ? interfaceFont : undefined,
        color: header
          ? c().muted
          : i === 1
            ? c().ink
            : i === 4
              ? c().accent
              : c().muted,
        fontWeight: i === 4 && !header ? "bold" : "normal",
      }}
    >
      {text}
    </Text>
  );
  const rowText = (r: Invocation) => {
    const t = preview(r);
    return shortText(t?.output || t?.input || r.book || r.model);
  };
  const cost = (r: Invocation) =>
    missingUsage(r)
      ? "未获取"
      : (r.estimated ? "≈ " : "") + grouped(r.inputTokens + r.outputTokens);
  const extra = (label: string, action: () => void, selected = false) => (
    <Button
      class={
        "px-2 h-7 rounded items-center justify-center hover:bg-[#947a631a]" +
        feedback
      }
      selected={selected}
      onPress={action}
    >
      <Text class={small} style={{ color: c().accent }}>
        {label}
      </Text>
    </Button>
  );

  return (
    <View
      testID="recordPane"
      class="gap-3.5"
      style={{
        height: Math.max(
          width() < 560 ? 654 : width() < 760 ? 526 : 404,
          (p.height?.() ?? windowSize().height - 212) - 26,
        ),
      }}
    >
      <Summary
        total={totals}
        estimated={rows().some((r) => r.estimated)}
        colors={c}
        width={width()}
      />
      <View
        testID="recordFilters"
        class="flex-row flex-wrap gap-2.5 items-center rounded-[10px] border p-3"
        style={cardStyle(c)}
      >
        {!history() ? (
          <>
            <Segments
              name="类型"
              colors={c}
              narrow={width() < 340}
              items={["全部类型", "文字 AI", "生图 AI"]}
              current={kind()}
              choose={(v) => {
                kind.set(v);
                reset();
              }}
            />
            <Segments
              name="状态"
              colors={c}
              narrow={width() < 390}
              items={statuses()}
              current={status()}
              choose={(v) => {
                status.set(v);
                reset();
              }}
            />
          </>
        ) : null}
        <View style={{ width: 150 }}>
          <Select
            testID="recordScene"
            accessibilityLabel="全部功能"
            value={scene() || null}
            searchable
            searchTestID="recordSceneSearch"
            searchPlaceholder="搜索功能"
            cleanable
            clearButtonAccessibilityLabel="清除功能"
            clearButton={<Glyph name="close" size={10} color={c().muted} />}
            clearButtonClass="w-6 justify-center items-center"
            items={scenes()}
            cover={false}
            placement="bottom"
            onChange={(e) => {
              scene.set(e.value ?? "");
              reset();
            }}
            popupClass={popup}
            popupStyle={{ minWidth: 180 }}
            itemClass={item}
            searchClass="px-2 h-8 text-sm text-[#312b23] dark:text-[#fffefa] bg-[#94836a14] rounded"
            groupClass="h-7 px-2 justify-center text-xs text-[#8c7765] dark:text-[#cfbeae]"
            empty={
              <Text class="p-3 text-xs" style={{ color: c().muted }}>
                暂无匹配功能
              </Text>
            }
            trigger={
              <View class={field}>
                <Text
                  class="flex-1 text-sm line-clamp-1"
                  style={{ color: scene() ? c().ink : c().muted }}
                >
                  {scenes().find((s) => s.value === scene())?.title ||
                    "全部功能"}
                </Text>
                <Glyph name="down" size={10} color={c().muted} />
              </View>
            }
          />
        </View>
        <View class={field} style={{ width: 170 }}>
          <Glyph name="search" size={13} color={c().muted} />
          <Input
            class="flex-1 h-8 text-sm"
            style={{ color: c().ink, placeholderColor: c().muted }}
            testID="recordQuery"
            accessibilityLabel="关键词"
            placeholder="关键词"
            value={query()}
            onChange={(e) => {
              query.set(e.value);
              reset();
            }}
            onSubmit={() => reset()}
          />
          {query() ? (
            <Button
              class={"w-5 h-6 justify-center items-center" + feedback}
              accessibilityLabel="清除关键词"
              testID="recordClearQuery"
              onPress={() => {
                query.set("");
                reset();
              }}
            >
              <Glyph name="close" size={10} color={c().muted} />
            </Button>
          ) : null}
        </View>
        <View class="flex-row gap-1.5 items-center h-8">
          <DateField
            colors={c}
            id="recordStart"
            title="开始日期"
            width={datesWidth()}
            value={start()}
            change={(d) => {
              start.set(d);
              reset();
            }}
            range={setRange}
          />
          <Text class="text-sm" style={{ color: c().muted }}>
            ~
          </Text>
          <DateField
            colors={c}
            id="recordEnd"
            title="结束日期"
            width={datesWidth()}
            value={end()}
            change={(d) => {
              end.set(d);
              reset();
            }}
          />
        </View>
        {!history() ? (
          <Button
            testID="recordRetain"
            disabled={calls.saving()}
            onPress={() => void calls.toggle()}
            class={
              "flex-row items-center gap-1.5 px-2 h-8 rounded-md hover:bg-[#907c6914]" +
              feedback
            }
          >
            {calls.retain() ? (
              <Glyph name="circleCheck" size={14} color={c().accent} />
            ) : (
              <View
                class="w-3.5 h-3.5 rounded-full border"
                style={{ borderColor: c().muted }}
              />
            )}
            <Text class={small} style={{ color: c().ink }}>
              保存后续输入输出到本机和备份
            </Text>
          </Button>
        ) : null}
        <Button
          class={
            "ml-auto w-[90px] h-8 flex-row items-center justify-center gap-1.5 rounded-md border border-[#b7ad9e] dark:border-[#696054] hover:bg-[#907c6914]" +
            feedback
          }
          testID="recordRefresh"
          disabled={calls.loading()}
          onPress={() => reset()}
        >
          <Glyph name="rotateRight" size={13} color={c().muted} />
          <Text class="text-sm" style={{ color: c().muted }}>
            刷新
          </Text>
        </Button>
      </View>
      {calls.notice() ? (
        <Text class={small} style={{ color: failure() }}>
          {calls.notice()}
        </Text>
      ) : null}
      <View
        testID="recordTable"
        class="flex-1 min-h-[115px] rounded-[10px] border overflow-hidden"
        style={cardStyle(c)}
      >
        {wide() ? (
          <View
            class="flex-row items-center h-[37px] gap-3 px-3.5"
            style={{ backgroundColor: c().muted + "12" }}
          >
            {["信息", "模型", "创建时间", "耗时", "Token"].map((title, i) =>
              side(title, i, true),
            )}
          </View>
        ) : null}
        <Scroll
          testID="recordList"
          class="flex-1"
          ref={(v) => {
            scroll = v;
          }}
        >
          {calls.loading() ? (
            <View class="p-4 gap-6">
              {Array.from({ length: 10 }, () => (
                <View
                  class="h-9 rounded"
                  style={{ backgroundColor: c().ink + "0d" }}
                />
              ))}
            </View>
          ) : !rows().length ? (
            <View
              class="h-24 rounded-lg items-center justify-center border"
              style={{ borderColor: c().border, borderStyle: "dashed" }}
            >
              <Text
                class="text-[13px]"
                accessibilityLabel="暂无调用记录"
                style={{ color: c().muted, fontFamily: interfaceFont }}
              >
                暂无 AI 记录
              </Text>
            </View>
          ) : (
            list().rows.map((r, i) => (
              <View>
                <Button
                  testID={"recordRow-" + i}
                  accessibilityLabel={open(r) ? "收起详情" : "查看详情"}
                  selected={open(r)}
                  class={
                    "flex-row gap-3 items-center border-t py-3 px-3.5 hover:bg-[#947a630e]" +
                    feedback
                  }
                  style={{
                    borderColor: c().border,
                    backgroundColor:
                      r.status === "失败"
                        ? failure() + "0e"
                        : open(r)
                          ? c().accent + "0a"
                          : "transparent",
                  }}
                  onPress={() => expanded.set(open(r) ? null : r)}
                >
                  {r.status === "失败" ? (
                    <View
                      class="absolute top-0 bottom-0 left-0 w-[3px]"
                      style={{ backgroundColor: failure() }}
                    />
                  ) : null}
                  <View class="flex-row gap-2.5 items-center flex-1">
                    <View
                      class="w-[34px] h-[34px] rounded-lg items-center justify-center"
                      style={{ backgroundColor: c().accent + "19" }}
                    >
                      <Glyph
                        name={r.image ? "image" : "fileLines"}
                        size={14}
                        color={c().accent}
                      />
                    </View>
                    <View class="flex-1 gap-[3px]">
                      <View class="flex-row gap-2 items-center">
                        <Text
                          class="text-[13px] font-bold line-clamp-1 shrink"
                          style={{ color: c().ink }}
                        >
                          {r.task || "AI记录"}
                        </Text>
                        <View
                          class="rounded px-[7px] h-[19px] min-w-[40px] items-center justify-center"
                          style={{
                            backgroundColor: wash(r.status, c().accent + "1d"),
                          }}
                        >
                          <Text
                            class="text-[11px]"
                            style={{ color: tone(r.status, c().accent) }}
                          >
                            {r.status}
                          </Text>
                        </View>
                        <View
                          style={{
                            transform: [
                              { rotate: open(r) ? "180deg" : "0deg" },
                            ],
                          }}
                        >
                          <Glyph name="down" size={10} color={c().muted} />
                        </View>
                      </View>
                      <Text
                        class={small + " line-clamp-1"}
                        style={{ color: c().muted }}
                      >
                        {rowText(r)}
                      </Text>
                    </View>
                  </View>
                  {wide() ? (
                    <>
                      {side(r.model || "-", 1)}
                      {side(invocationTime(r), 2)}
                      {side(recordDuration(r.duration), 3)}
                      {side(cost(r), 4)}
                    </>
                  ) : (
                    <Text
                      class="text-[13px] font-bold text-right"
                      style={{ color: c().accent, maxWidth: 96 }}
                    >
                      {cost(r)}
                    </Text>
                  )}
                </Button>
                {open(r) ? (
                  <Detail
                    row={r}
                    colors={c}
                    wide={wide()}
                    history={history()}
                    preview={preview(r)}
                  />
                ) : null}
              </View>
            ))
          )}
        </Scroll>
      </View>
      {history() ||
      calls.rows().length ||
      data().books.some((book) => book.runs.length) ? (
        <View class="flex-row items-center flex-wrap gap-1">
          <Text class={small} style={{ color: c().muted }}>
            输入 {grouped(totals().input)} / 输出 {grouped(totals().output)}
          </Text>
          {extra(
            only() ? "显示全部作品" : "仅本书",
            () => {
              only.set(!only());
              reset();
            },
            only(),
          )}
          {extra(
            history() ? "返回调用记录" : "作品生成历史",
            switchMode,
            history(),
          )}
          {list().pages > 1 || size() !== 10 ? (
            <View class="flex-row ml-auto items-center gap-2">
              <Pagination
                page={list().current}
                totalPages={list().pages}
                visiblePages={5}
                accessibilityLabel="调用记录分页"
                previousAccessibilityLabel="上一页"
                nextAccessibilityLabel="下一页"
                class="gap-1"
                compact={width() < 450}
                itemClass="rounded h-6 min-w-[24px] items-center justify-center bg-[#907c6918] text-xs text-[#4d4338] dark:text-[#eee5d8] selected:bg-[#7d372a] selected:text-white hover:bg-[#a6867340] disabled:opacity-40"
                renderItem={(entry) =>
                  entry.kind === "previous" || entry.kind === "next" ? (
                    <Glyph
                      name={entry.kind === "previous" ? "left" : "right"}
                      size={10}
                      color={c().muted}
                    />
                  ) : (
                    <Text
                      class="text-xs"
                      style={{ color: entry.current ? "#ffffff" : c().ink }}
                    >
                      {entry.kind === "ellipsis" ? "…" : entry.page}
                    </Text>
                  )
                }
                onChange={(e) => reset(e.page)}
              >
                {width() < 450 ? (
                  <Text class={small} style={{ color: c().muted }}>
                    {list().current} / {list().pages}
                  </Text>
                ) : null}
              </Pagination>
              <Select
                testID="recordSize"
                accessibilityLabel="每页条数"
                value={String(size())}
                items={recordSizes.map((v) => ({
                  value: String(v),
                  title: v + " 条/页",
                }))}
                placement="top"
                popupClass={popup}
                itemClass={item}
                onChange={(e) => {
                  if (e.value) {
                    size.set(Number(e.value));
                    reset();
                  }
                }}
                trigger={
                  <View
                    class="flex-row items-center gap-1.5 h-7 px-2 rounded border"
                    style={{ borderColor: c().border }}
                  >
                    <Text class={small} style={{ color: c().ink }}>
                      {size()} 条/页
                    </Text>
                    <Glyph name="down" size={10} color={c().muted} />
                  </View>
                }
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
