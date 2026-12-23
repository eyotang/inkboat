import { interfaceFont } from "../ui/typography";
import { Button } from "nsh/base";
import type { RankingRow } from "../core/charts";
import { rankMetric, heat, metricDelta } from "../core/charts";
import { rankCategoryLabel } from "../core/rankFilters";
import { RankToolbar } from "./RankToolbar";
import { RankFilters } from "./RankFilters";
import { destination, isRemote } from "../core/providers";
import type { ApplicationState } from "../state/application";
import { Image, View, Text, signal, cleanup } from "nsh";
import { Action, dark } from "../ui/Action";
import { Field } from "../ui/Field";
import { ranking } from "../core/tools";
import { themes } from "../core/skin";
import { tasks } from "../core/writing";
import { RankAnalysis, Competitors, movement } from "./RankAnalysis";

const body = "text-sm text-[#433b31] dark:text-[#e5ded3]";
const muted = "text-xs text-[#6d6054] dark:text-[#d1c7b8]";
const box = "gap-3 rounded-xl border border-[#998e7844] shadow-sm";
const changeInk = (n: number | null) =>
  !n
    ? muted
    : n > 0
      ? "text-xs text-[#a83f2f] dark:text-[#ffb39f]"
      : "text-xs text-[#316d4c] dark:text-[#a1d6bd]";
const medal = ["#97620e", "#676b70", "#955338"];

export function Charts(p: { app: ApplicationState }) {
  const app = p.app,
    m = app.charts;
  m.openFor(app.palette.fromHome() ? "home" : "tools");
  const colors = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const width = signal(750),
    wide = () => width() >= 735;
  const expanded = () => width() >= 875;
  const trendReport = app.openRankReport();
  const quickSample = app.layout === "portable" || !app.palette.fromHome();
  const analysis = signal(false),
    local = signal(false);
  let revealTable = () => {};
  const selected = (id: string) => m.selected().includes(id);
  const hasHeat = () => !!m.metric();
  const ready = () => !!m.currentRows().length;
  const preparing = signal(false);
  const report = signal(""),
    topic = signal<ReturnType<typeof m.currentRows> | null>(null);
  cleanup(() => m.preview.set(""));
  async function confirm() {
    const input = m.consume();
    if (!input || preparing()) return;
    const source = m.currentRows();
    const before = app.assistant.activeRun();
    preparing.set(true);
    topic.set(source);
    report.set("");
    try {
      await app.assistant.generate("榜单解读", input);
      if (m.currentRows() !== source) return;
      const result = app.assistant.activeRun();
      report.set(
        result && result !== before && result.task === "榜单解读"
          ? result.output
          : "未生成解读，请检查本机模型和当前任务。",
      );
    } finally {
      preparing.set(false);
    }
  }
  return (
    <View class="gap-4 pb-10" onLayout={(e) => width.set(e.bounds.size.width)}>
      <RankFilters
        width={width()}
        app={app}
        analysis={analysis()}
        toggle={() => {
          analysis.set(!analysis());
          if (!analysis()) revealTable();
        }}
      />
      {m.notice() ? (
        <Text class="text-[#9b361c] dark:text-[#ffc4aa]">{m.notice()}</Text>
      ) : null}
      <RankToolbar app={app} width={width()} />
      <View class="gap-2">
        {ready() ? (
          <>
            {m.exportStatus() ? (
              <Text class={body}>{m.exportStatus()}</Text>
            ) : null}
            {!m.canExport ? (
              <Text class={muted}>无文件目录，CSV 导出不可用</Text>
            ) : null}
            {quickSample ? (
              <>
                <View class="flex-row flex-wrap gap-2 items-center">
                  <Text class={"flex-1 " + muted}>
                    {m.all()
                      ? "跨分类去重，按在读人数排序"
                      : m.combined()
                        ? "前五页去重排序"
                        : "序号仅限本页"}{" "}
                    ·{m.canExport ? "导出筛选结果，" : ""}
                    {m.all() ? "解读使用当前页" : "解读使用筛选前的"}{" "}
                    {m.all() ? m.visible().length : m.currentRows().length}{" "}
                    本作品
                  </Text>
                  <Action
                    compact
                    disabled={m.all() && !m.visible().length}
                    label={
                      m.combined() ? "预览汇总解读数据" : "预览本页解读数据"
                    }
                    run={m.prepare}
                  />
                </View>
                {m.preview() ? (
                  <View
                    ref={(ref) => {
                      if (analysis()) ref.reveal({ vertical: "start" });
                    }}
                    class={box + " p-4"}
                    style={{ backgroundColor: colors().surface }}
                  >
                    <Text class={body}>
                      确认后将以下数据和指令发往
                      {destination(app.assistant.model())}
                      ，解读结果存入当前作品的工作流历史。
                    </Text>
                    <Field
                      testID="rankModel"
                      placeholder="本机模型名"
                      value={app.assistant.model()}
                      change={(v) => app.assistant.model.set(v)}
                    />
                    {app.assistant.rankSystem() ? (
                      <Text class={muted}>{app.assistant.rankSystem()}</Text>
                    ) : null}
                    <Text class={muted}>{tasks.榜单解读}</Text>
                    <Text class={body}>{m.preview()}</Text>
                    <View class="flex-row gap-2">
                      <Action
                        label={
                          isRemote(app.assistant.model())
                            ? "核对云端请求"
                            : "确认本机解读"
                        }
                        tone="primary"
                        disabled={preparing() || !app.assistant.model().trim()}
                        run={confirm}
                      />
                      <Action label="取消解读" run={() => m.preview.set("")} />
                    </View>
                  </View>
                ) : null}
                {preparing() ? <Text class={body}>正在解读榜单…</Text> : null}
                {report() && topic() === m.currentRows() ? (
                  <View
                    ref={(ref) => {
                      if (analysis()) ref.reveal({ vertical: "start" });
                    }}
                    class={box + " p-4"}
                    style={{ backgroundColor: colors().surface }}
                  >
                    <Text class={"font-bold " + body}>榜单样本解读</Text>
                    <Text class={body}>{report()}</Text>
                    <Action
                      compact
                      label="收起解读"
                      run={() => report.set("")}
                    />
                  </View>
                ) : null}
              </>
            ) : null}
            {!analysis() && m.selected().length ? <Competitors m={m} /> : null}
          </>
        ) : null}
        <View
          ref={(ref) => {
            revealTable = () => ref.reveal({ vertical: "start" });
          }}
          class="rounded-2xl border border-[#ddd9d1] dark:border-[#514f49] shadow-sm overflow-hidden"
          style={{ backgroundColor: colors().surface }}
        >
          <View class="flex-row items-center px-4 py-3.5 gap-2 border-b border-[#ddd9d1] dark:border-[#514f49]">
            <Text class={"w-16 " + body}>排名</Text>
            <Text class={"flex-1 " + body}>作品</Text>
            {wide() ? <Text class={"w-20 " + body}>分类</Text> : null}
            {wide() ? <Text class={"w-20 " + body}>作者</Text> : null}
            {wide() ? <Text class={"w-14 " + body}>状态</Text> : null}
            {hasHeat() ? (
              <Text class={"w-16 " + body}>{m.metric()}</Text>
            ) : null}
            {hasHeat() && expanded() ? (
              <Text class={"w-16 " + body}>{m.metric()}变化</Text>
            ) : null}
            {expanded() ? <Text class={"w-20 " + body}>最近更新</Text> : null}
            {wide() ? (
              <Text class={"w-32 text-center " + body}>操作</Text>
            ) : null}
          </View>
          {m.visible().map((row, i) => (
            <View
              class="px-4 py-3 gap-2 border-b border-[#998e7820]"
              style={{ backgroundColor: i % 2 ? "#998e780b" : "#00000000" }}
            >
              <View class="flex-row items-center gap-2">
                <View class="w-16 gap-1">
                  {row.rank <= 3 ? (
                    <View
                      class="w-6 h-6 rounded-full items-center justify-center"
                      style={{ backgroundColor: medal[row.rank - 1] }}
                    >
                      <Text class="font-bold text-sm text-white">
                        {row.rank}
                      </Text>
                    </View>
                  ) : (
                    <Text class={"font-bold " + body}>{row.rank}</Text>
                  )}
                  <Text class={changeInk(row.change)}>
                    {movement(row.change, row.incoming)}
                  </Text>
                </View>
                {wide() ? <RankCover m={m} row={row} /> : null}
                <View class="flex-1 gap-1">
                  {m.bookTarget(row) ? (
                    <Button
                      testID={"rankTitle-" + row.id}
                      class="items-start hover:opacity-70"
                      onPress={() => m.openBook(row)}
                    >
                      <Text class={"font-bold line-clamp-2 " + body}>
                        {row.title}
                      </Text>
                    </Button>
                  ) : (
                    <Text class={"font-bold line-clamp-2 " + body}>
                      {row.title}
                    </Text>
                  )}
                  <Button
                    tooltip={
                      row.intro ? (
                        <Text class={"p-3 w-80 " + body}>{row.intro}</Text>
                      ) : undefined
                    }
                    accessibilityLabel="展开或收起本机详情"
                    testID={"rankSummary-" + row.id}
                    class="items-start hover:opacity-70"
                    onPress={() =>
                      m.detail.set(m.detail() === row.id ? "" : row.id)
                    }
                  >
                    <Text class={"line-clamp-1 " + muted}>
                      {m.detail() === row.id
                        ? "收起"
                        : wide()
                          ? row.intro || row.chapter || "本机详情"
                          : row.author + " · " + rankCategoryLabel(row)}
                    </Text>
                  </Button>
                </View>
                {wide() ? (
                  <Text class={"line-clamp-2 w-20 " + body}>
                    {rankCategoryLabel(row)}
                  </Text>
                ) : null}
                {wide() ? (
                  <Text class={"line-clamp-2 w-20 " + body}>{row.author}</Text>
                ) : null}
                {wide() ? (
                  <Text class={"w-14 " + body}>{row.status || "—"}</Text>
                ) : null}
                {hasHeat() ? (
                  <View class="w-16">
                    <Text class={body}>{rankMetric(heat(row.value))}</Text>
                    {!expanded() && row.heatChange != null ? (
                      <Text class={changeInk(row.heatChange)}>
                        {metricDelta(row.heatChange)}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                {hasHeat() && expanded() ? (
                  <Text class={"w-16 " + changeInk(row.heatChange)}>
                    {metricDelta(row.heatChange)}
                  </Text>
                ) : null}
                {expanded() ? (
                  <Text class={"w-20 line-clamp-2 " + muted}>
                    {row.updated || "—"}
                  </Text>
                ) : null}
                {wide() ? (
                  <RowActions m={m} row={row} selected={selected(row.id)} />
                ) : null}
              </View>
              {!wide() ? (
                <View class="flex-row justify-end">
                  <RowActions m={m} row={row} selected={selected(row.id)} />
                </View>
              ) : null}
              {m.detail() === row.id ? (
                <View class="rounded-lg bg-[#998e7812] p-3 gap-2">
                  <Text class={body}>
                    《{row.title}》 · {row.author} · {row.status || "状态未知"}
                  </Text>
                  <Text class={body}>{row.intro || "暂无简介"}</Text>
                  <Text class={muted}>
                    最新章节 · {row.chapter || "—"}　最近更新 ·{" "}
                    {row.updated || "—"}
                  </Text>
                  <Text class={muted}>
                    上次名次 · {row.before ?? "—"}
                    {hasHeat()
                      ? "　" + m.metric() + "变化 · " + (row.heatChange ?? "—")
                      : ""}
                  </Text>
                </View>
              ) : null}
            </View>
          ))}
          {!m.filtered().length ? (
            <View
              class="p-5 items-center justify-center"
              style={{ minHeight: wide() ? 84 : 64 }}
            >
              <Text
                class="text-sm text-center"
                style={{ color: colors().secondary, fontFamily: interfaceFont }}
              >
                {ready() ? "没有匹配作品" : m.ranks() || "暂无榜单数据"}
              </Text>
            </View>
          ) : null}
          {m.pageCount() > 1 ? (
            <View class="flex-row flex-wrap gap-2 justify-center items-center p-3">
              <Action
                compact
                label="前 20 本"
                disabled={m.listPage() <= 1}
                run={() => m.paginate(m.listPage() - 1)}
              />
              {Array.from({ length: m.pageCount() }, (_, i) => i + 1)
                .filter(
                  (i) =>
                    i === 1 ||
                    Math.abs(m.listPage() - i) <= 2 ||
                    i === m.pageCount(),
                )
                .map((i) => (
                  <Action
                    compact
                    label={"第 " + i + " 组"}
                    selected={i === m.listPage()}
                    run={() => m.paginate(i)}
                  />
                ))}
              <Action
                compact
                label="后 20 本"
                disabled={m.listPage() >= m.pageCount()}
                run={() => m.paginate(m.listPage() + 1)}
              />
            </View>
          ) : null}
        </View>
        {analysis() ? (
          <RankAnalysis m={m} wide={wide()} report={trendReport} />
        ) : null}
        <View class="flex-row flex-wrap items-center justify-between gap-3 mt-1">
          <Text class={muted} style={{ fontFamily: interfaceFont }}>
            {m.rankTitle()}
          </Text>
          <Action
            compact
            label={local() ? "收起本地作品字数榜" : "本地作品字数榜"}
            run={() => local.set(!local())}
          />
        </View>
      </View>
      {local() ? <Text class={body}>{ranking(app.session.data())}</Text> : null}
    </View>
  );
}
function RowActions(p: {
  m: ApplicationState["charts"];
  row: RankingRow;
  selected: boolean;
}) {
  const m = p.m;
  return (
    <View class="flex-row gap-1 items-center justify-end w-32">
      <Action
        compact
        testID={"rankView-" + p.row.id}
        label="查看"
        run={() => m.openBook(p.row)}
      />
      <Action
        compact
        testID={"rankCompare-" + p.row.id}
        label="对比"
        selected={p.selected}
        run={() => m.compare(p.row.id)}
      />
    </View>
  );
}

function RankCover(p: { m: ApplicationState["charts"]; row: RankingRow }) {
  const requested = signal(""),
    failed = signal("");
  const url = () => p.m.cover(p.row) ?? "";
  const active = () =>
    !!url() &&
    failed() !== url() &&
    (requested() === url() || p.m.fetchedCovers().has(url()));
  return (
    <View class="rounded-md overflow-hidden w-[54px] h-[72px] border border-[#998e7844] bg-[#998e781c] items-center justify-center">
      {active() ? (
        <Image
          class="absolute inset-0"
          testID={"rankCover-" + p.row.id}
          src={url()}
          style={{ objectFit: "cover" }}
          onError={() => failed.set(url())}
        />
      ) : (
        <Button
          class="flex-1 w-full items-center justify-center"
          testID={"rankCoverFallback-" + p.row.id}
          disabled={!url()}
          accessibilityLabel={url() ? "联网加载封面" : "暂无封面"}
          tooltip={
            url() ? (
              <Text class={"px-2 py-1 " + body}>联网加载封面</Text>
            ) : undefined
          }
          onPress={() => {
            failed.set("");
            requested.set(url());
          }}
        >
          <Text
            class={"text-lg font-bold " + body}
            style={{ fontFamily: interfaceFont }}
          >
            {Array.from(p.row.title.trim())[0] || "书"}
          </Text>
        </Button>
      )}
    </View>
  );
}
