import { interfaceFont } from "../ui/typography";
import { TopDialog } from "../ui/TopPrompt";
import { View, Text, WebView, signal, cleanup, windowSize, keymap } from "nsh";
import { RankIcon } from "../ui/RankIcon";
import { Button, Select } from "nsh/base";
import { Action, dark, feedback } from "../ui/Action";
import { charts, type Chart } from "../core/charts";
import { themes } from "../core/skin";
import { fanqieKinds, fanqieOptions, fanqieAll } from "../core/fanqie";
import { qidianKinds, qidianSources } from "../core/qidian";
import type { ApplicationState } from "../state/application";
import { RankScroll, type ScrollJob } from "./RankScroll";

const body = "text-sm text-[#433b31] dark:text-[#e5ded3]";
const note = "text-xs text-[#706358] dark:text-[#d1c7b8]";
const box =
  "gap-4 rounded-2xl border border-[#ddd9d1] dark:border-[#504b42] shadow-sm ";
const line = "flex-row flex-wrap gap-1.5 items-center";
const types: Chart[] = [1, 2, 4];
const modeNames = { off: "关闭", manual: "手动", auto: "自动" };

function ConfirmAll(p: {
  app: ApplicationState;
  cancel: () => void;
  confirm: () => void;
}) {
  const fan = p.app.charts.fan()!;
  const amount = fanqieOptions(fan.girl, fan.kind).length;
  const scope =
    "番茄小说网 · " +
    (fan.girl ? "女频" : "男频") +
    " · " +
    fanqieKinds[fan.kind];
  cleanup(
    keymap.bind("escape", p.cancel, { when: "always", overFocused: true }),
  );
  return (
    <TopDialog
      open
      closeOnEscape={false}
      closeOnBackdropPress={false}
      accessibilityLabel="抓取全部分类"
      class="rounded-xl border border-[#998e7844] shadow-xl p-6 gap-5"
      backdropClass="bg-[#00000066]"
      style={{
        width: Math.min(448, windowSize().width - 32),
        backgroundColor:
          themes[dark() ? "dark" : p.app.desk.prefs().paperTone].surface,
      }}
    >
      <Text class="font-bold text-lg text-[#302821] dark:text-[#f9f5ef]">
        抓取全部分类
      </Text>
      <Text class={body} style={{ lineHeight: 24 }}>
        当前未选择具体分类，是否抓取「{scope}」的全部 {amount}{" "}
        个分类？将依次抓取，耗时较长。
      </Text>
      <View class="flex-row justify-end gap-3">
        <Action label="取消" run={p.cancel} />
        <Action label="确认抓取全部" tone="primary" run={p.confirm} />
      </View>
    </TopDialog>
  );
}
export function RankFilters(p: {
  app: ApplicationState;
  analysis: boolean;
  width: number;
  toggle: () => void;
}) {
  const app = p.app,
    m = app.charts;
  const colors = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const confirming = signal("");
  const history = signal(false),
    job = signal<ScrollJob | null>(null);
  const narrow = () => p.width < 600;
  const ready = () => !!m.currentRows().length;
  let active = true;
  const rankPage = () =>
    app.palette.visible() && app.palette.detail() === "榜单风向";
  // Tools mounts the chart below unrelated writing controls. Restore the local
  // aggregate there, but never start a network refresh just by opening Tools.
  void Promise.resolve().then(() =>
    m.activate(() => active && (rankPage() || m.all()), rankPage()),
  );
  cleanup(() => {
    active = false;
    m.stop(true);
    m.external.set(null);
  });
  function choose(code: string) {
    confirming.set("");
    history.set(false);
    m.chooseSource(code);
    void m.activate(() => active);
  }
  function stop() {
    m.stop();
    job.set(null);
  }
  function mode(next: keyof typeof modeNames) {
    if (m.mode() === next) return;
    m.setMode(next);
    if (next === "auto") void m.activate(() => active, true);
  }
  async function scroll() {
    const code = m.fan()?.code;
    if (!code || job() || m.mode() === "off") return;
    await m.collect("scroll", async () => {
      const available = await WebView.evaluateAvailable();
      if (!available || !active || !m.loading() || m.fan()?.code !== code)
        throw Error();
      return new Promise((done, fail) => job.set({ code, done, fail }));
    });
    if (job()?.code === code) job.set(null);
  }
  const font = { fontFamily: interfaceFont };
  function platform(
    name: "fire" | "book" | "cat",
    title: string,
    selected: boolean,
    run: () => void,
  ) {
    return (
      <Button
        accessibilityLabel={name === "cat" ? "七猫中文网" : title}
        class={
          "flex-row items-center justify-center gap-1.5 rounded-md h-8 hover:opacity-80 " +
          (selected ? "shadow-sm " : "") +
          (p.width < 405 ? "px-1.5" : "px-4") +
          feedback
        }
        style={{ backgroundColor: selected ? colors().accent : "#00000000" }}
        selected={selected}
        onPress={run}
      >
        <RankIcon
          name={name}
          color={selected ? "#fffdf8" : colors().secondary}
        />
        <Text
          class={p.width < 405 ? "text-xs" : "text-sm"}
          style={{ ...font, color: selected ? "#fffdf8" : colors().ink }}
        >
          {title}
        </Text>
      </Button>
    );
  }
  const chip = (
    title: string,
    selected: boolean,
    run: () => void,
    section = false,
  ) => (
    <Button
      accessibilityLabel={title}
      class={
        (section ? "pb-3 border-b-2 mr-6 " : "px-2.5 py-1 rounded ") +
        "hover:opacity-80" +
        feedback
      }
      selected={selected}
      onPress={run}
      style={
        section
          ? { borderColor: selected ? colors().ink : "#00000000" }
          : {
              backgroundColor: selected
                ? dark()
                  ? "#865c484d"
                  : "#d8c2ae8c"
                : "#00000000",
            }
      }
    >
      <Text
        class={
          (section ? "text-sm" : "text-xs") +
          (selected || section ? " font-bold" : "")
        }
        style={{
          ...font,
          color: section
            ? selected
              ? colors().ink
              : colors().secondary
            : selected
              ? dark()
                ? "#ffc4aa"
                : colors().accent
              : colors().ink,
        }}
      >
        {title === "读取男频" ? "男频" : title === "读取女频" ? "女频" : title}
      </Text>
    </Button>
  );
  const label = (title: string) => (
    <Text class="w-20 text-sm" style={{ ...font, color: colors().secondary }}>
      {title}：
    </Text>
  );
  const kindTitle = () =>
    m.fan()?.category ??
    (m.qi() ? qidianKinds[m.qi()!.kind] : charts[m.chart()]);
  const inactiveDate = (placeholder: string) => (
    <View class="h-7 w-44 px-2 rounded border border-[#ddd9d1] dark:border-[#504b42] flex-row items-center gap-2">
      <RankIcon name="calendar" color={colors().secondary} size={12} />
      <Text class={note}>{placeholder}</Text>
    </View>
  );
  const older = () => m.samples().filter((s) => s.day < m.day());
  const datePicker = (compare: boolean) => (
    <Select
      testID={compare ? "rankCompareDate" : "rankStatDate"}
      cover={false}
      placement="bottom"
      align="start"
      value={compare ? m.compareDay() : m.latest() ? "" : m.day()}
      items={(compare ? older() : m.samples()).map((s) => ({
        title: s.day,
        value: s.day,
      }))}
      popupClass="bg-[#fffdf8] dark:bg-[#292724] p-1.5 rounded-lg shadow-md"
      popupStyle={{ minWidth: 164, maxHeight: 246 }}
      itemClass={
        "flex-row h-8 px-2 items-center rounded selected:font-bold hover:bg-[#ac644722] " +
        body
      }
      trigger={
        <View class="h-7 w-44 px-2 gap-2 flex-row items-center rounded border border-[#998e7860]">
          <RankIcon name="calendar" color={colors().secondary} size={12} />
          <Text class={body}>
            {(compare ? m.compareDay() : m.day()) || "选择对比日期"}　⌄
          </Text>
        </View>
      }
      onChange={(e) => {
        if (e.value)
          compare ? m.chooseDay(m.day(), e.value) : m.chooseDay(e.value);
      }}
    />
  );
  const source = () => m.samples().find((s) => s.day === m.day())?.origin;
  const sourcePages = () => (
    <View class="flex-row items-center gap-2">
      <Action
        compact
        label="上一页"
        disabled={m.mode() === "off" || m.rankPage() <= 1}
        run={() => m.loadRanks(m.female(), m.rankPage() - 1)}
      />
      <Text class={note}>
        {m.combined() ? "前五页" : m.rankPage() + " / 5"}
      </Text>
      <Action
        compact
        label={m.combined() ? "返回单页" : "下一页"}
        disabled={m.mode() === "off" || (!m.combined() && m.rankPage() >= 5)}
        run={() => m.loadRanks(m.female(), m.combined() ? 1 : m.rankPage() + 1)}
      />
    </View>
  );
  return (
    <View class={narrow() ? "gap-3" : "gap-6"}>
      <View class="flex-row flex-wrap gap-3 items-center">
        <View class="flex-row flex-wrap p-1 rounded-lg bg-[#fbfaf6bf] dark:bg-[#312f2a] border border-[#ddd9d1] dark:border-[#504b42] shadow-sm">
          {m.hasFanqie
            ? platform("fire", "番茄小说网", !!m.fan(), () => {
                if (!m.fan()) choose(fanqieAll(false, 2).code);
              })
            : null}
          {m.hasQidian
            ? platform("book", "起点中文网", !!m.qi(), () => {
                if (!m.qi()) choose("qd23");
              })
            : null}
          {platform("cat", "七猫小说网", !m.fan() && !m.qi(), () => choose(""))}
        </View>
        <View class="flex-row flex-wrap items-center gap-2.5">
          <View class="flex-row rounded-lg bg-[#241f1b0f] dark:bg-[#eee7db15] p-[3px]">
            {(["off", "manual", "auto"] as const)
              .filter((v) => v !== "auto" || m.canExport)
              .map((v) => (
                <Button
                  selected={m.mode() === v}
                  class={
                    "h-7 px-3 justify-center rounded-md " +
                    (m.mode() === v
                      ? "bg-[#ffffffb0] dark:bg-[#504b42] shadow-sm"
                      : "hover:opacity-70") +
                    feedback
                  }
                  onPress={() => mode(v)}
                >
                  <Text
                    class={"text-xs" + (m.mode() === v ? " font-bold" : "")}
                    style={{
                      ...font,
                      color: m.mode() === v ? colors().ink : colors().secondary,
                    }}
                  >
                    {modeNames[v]}
                  </Text>
                </Button>
              ))}
          </View>
          {m.loading() ? (
            <Action compact label="停止读取" tone="danger" run={stop} />
          ) : (
            <Button
              class={
                "h-8 rounded-md px-3 flex-row gap-1.5 items-center hover:opacity-90 " +
                (m.mode() === "off" ? "opacity-60" : "") +
                feedback
              }
              accessibilityLabel={
                m.mode() === "off"
                  ? "抓取已关闭"
                  : m.all()
                    ? "抓取全部分类"
                    : m.fan()
                      ? "读取当前分类榜单"
                      : "读取当前榜前五页并对比历史"
              }
              style={{ backgroundColor: colors().accent }}
              disabled={m.mode() === "off"}
              onPress={() =>
                m.all() ? confirming.set(m.fan()!.code) : void m.collect()
              }
            >
              <RankIcon name="cloud" color="#fffdf8" />
              <Text class="text-xs text-[#fffdf8] font-bold" style={font}>
                {m.mode() === "off"
                  ? "抓取已关闭"
                  : m.all()
                    ? "抓取全部分类"
                    : "抓取「" + kindTitle() + "」"}
              </Text>
            </Button>
          )}
          {m.canExport ? (
            <Action
              compact
              label="本机历史"
              selected={history()}
              run={() =>
                m.fan() || m.qi()
                  ? void m.readHistory(m.chart(), m.female())
                  : history.set(!history())
              }
            />
          ) : null}
        </View>
      </View>
      {m.mode() === "auto" && m.autoStatus() ? (
        <Text class={note}>{m.autoStatus()}</Text>
      ) : null}
      {history() ? (
        <View
          class={box + (narrow() ? "p-3" : "p-6")}
          style={{ backgroundColor: colors().surface }}
        >
          <Text class={body}>本机汇总记录 · 离线查看</Text>
          {[false, true].map((girl) => (
            <View class={line}>
              {types.map((kind) => (
                <Action
                  compact
                  label={(girl ? "女频" : "男频") + charts[kind]}
                  run={() => {
                    confirming.set("");
                    history.set(false);
                    void m.readHistory(kind, girl);
                  }}
                />
              ))}
            </View>
          ))}
        </View>
      ) : null}
      <View
        class={box + (narrow() ? "p-3" : "p-6")}
        style={{ backgroundColor: colors().surface }}
      >
        <View class={line + " border-b border-[#ddd9d1] dark:border-[#504b42]"}>
          {m.fan()
            ? ([2, 1] as const).map((kind) =>
                chip(
                  fanqieKinds[kind],
                  kind === m.fan()!.kind,
                  () => {
                    const fan = m.fan()!;
                    if (kind !== fan.kind)
                      choose(fanqieAll(fan.girl, kind).code);
                  },
                  true,
                ),
              )
            : m.qi()
              ? qidianSources
                  .filter((row) => row.girl === m.qi()?.girl)
                  .map((row) =>
                    chip(
                      qidianKinds[row.kind],
                      row.code === m.qi()?.code,
                      () => choose(row.code),
                      true,
                    ),
                  )
              : types
                  .filter((kind) => !m.female() || kind !== 4)
                  .map((kind) =>
                    chip(
                      charts[kind],
                      m.chart() === kind,
                      () => void m.loadRanks(m.female(), 1, kind),
                      true,
                    ),
                  )}
        </View>
        <View class={line}>
          {label("统计日期")}
          {m.all() && m.samples().length
            ? chip("各分类最新", m.latest(), () =>
                m.chooseDay(m.samples()[0].day, undefined, true),
              )
            : null}
          {m.samples().length > 5
            ? datePicker(false)
            : m.samples().length
              ? m
                  .samples()
                  .map((s) =>
                    chip(s.day, !m.latest() && m.day() === s.day, () =>
                      m.chooseDay(s.day),
                    ),
                  )
              : inactiveDate(m.day() || "选择日期")}
          <View class="flex-1" />
          <Button
            class={
              "flex-row items-center h-7 px-2.5 rounded gap-1.5 border border-[#998e7860] hover:opacity-90" +
              feedback
            }
            selected={m.pinned()}
            disabled={m.savingHome()}
            onPress={m.toggleHome}
            style={{
              backgroundColor: m.pinned()
                ? dark()
                  ? "#27473b"
                  : "#e8f4ec"
                : colors().surface,
            }}
          >
            <RankIcon
              name={m.pinned() ? "close" : "pin"}
              color={
                m.pinned() ? (dark() ? "#b9e4cc" : "#367952") : colors().ink
              }
              size={12}
            />
            <Text
              class="text-xs"
              style={{
                ...font,
                color: m.pinned()
                  ? dark()
                    ? "#b9e4cc"
                    : "#367952"
                  : colors().ink,
              }}
            >
              {m.pinned() ? "取消首页风向" : "设为首页风向"}
            </Text>
          </Button>
          <Button
            class={
              "flex-row items-center h-7 px-2.5 rounded gap-1.5 shadow-sm hover:opacity-90" +
              feedback
            }
            style={{ backgroundColor: colors().accent }}
            selected={p.analysis}
            onPress={p.toggle}
          >
            <RankIcon name="pie" color="#fffdf8" size={12} />
            <Text class="text-xs text-[#fffdf8]" style={font}>
              {p.analysis ? "收起分析" : "数据分析"}
            </Text>
          </Button>
          {source() ? (
            <Text class={note}>
              {source() === "file" ? "本地网页" : "滚动快照"}
            </Text>
          ) : null}
        </View>
        <View class={line}>
          {label("对比日期")}
          {older().length ? (
            <>
              {chip("不对比", !m.compareDay(), () => m.chooseDay(m.day(), ""))}
              {older().length > 4
                ? datePicker(true)
                : older().map((s) =>
                    chip("对比 " + s.day, m.compareDay() === s.day, () =>
                      m.chooseDay(m.day(), s.day),
                    ),
                  )}
            </>
          ) : (
            inactiveDate(
              m.all()
                ? "不对比"
                : m.previous().length
                  ? "上次读取的同榜同页"
                  : "默认上一日",
            )
          )}
        </View>
        <View class={line}>
          {label("类型")}
          {m.fan()
            ? [false, true].map((girl) =>
                chip(girl ? "女频" : "男频", girl === m.fan()!.girl, () => {
                  const fan = m.fan()!;
                  if (girl !== fan.girl) choose(fanqieAll(girl, fan.kind).code);
                }),
              )
            : m.qi()
              ? [false, true].map((girl) =>
                  chip(girl ? "女频" : "男频", girl === m.qi()!.girl, () => {
                    const options = qidianSources.filter(
                      (row) => row.girl === girl,
                    );
                    choose(
                      (
                        options.find((row) => row.kind === m.qi()?.kind) ??
                        options[0]
                      ).code,
                    );
                  }),
                )
              : [false, true].map((girl) =>
                  chip(
                    girl ? "读取女频" : "读取男频",
                    girl === m.female(),
                    () =>
                      void m.loadRanks(
                        girl,
                        1,
                        girl && m.chart() === 4 ? 1 : m.chart(),
                      ),
                  ),
                )}
          <View class="flex-1" />
          {m.fan() && !m.all() ? (
            <Action
              compact
              label="滚动加载"
              disabled={m.loading() || m.mode() === "off"}
              run={scroll}
            />
          ) : null}
          {(m.fan() && !m.all()) || m.qi() ? (
            <Action
              compact
              label="导入榜单网页"
              disabled={m.loading()}
              run={m.previewFile}
            />
          ) : null}
          {m.qi() && !m.combined() ? (
            <Action
              compact
              label="读取本页"
              disabled={m.mode() === "off" || m.loading()}
              run={() => m.loadRanks(m.female(), m.rankPage())}
            />
          ) : null}
          {!m.fan() ? sourcePages() : null}
        </View>
        <View class="flex-row gap-1.5 items-start">
          <Text
            class="w-20 pt-1 text-sm"
            style={{ ...font, color: colors().secondary }}
          >
            主题分类：
          </Text>
          <View class="flex-row flex-wrap gap-2 flex-1">
            {m.fan() ? (
              <>
                {chip("全部", m.all(), () =>
                  choose(fanqieAll(m.fan()!.girl, m.fan()!.kind).code),
                )}
                {fanqieOptions(m.fan()!.girl, m.fan()!.kind).map((row) =>
                  chip(row.category, row.code === m.fan()!.code, () =>
                    choose(row.code),
                  ),
                )}
              </>
            ) : (
              <>
                {chip("全部", !m.category(), () => m.filter(m.query(), ""))}
                {m
                  .categories()
                  .map((c) =>
                    chip(c.name, m.category() === c.name, () =>
                      m.filter(m.query(), c.name),
                    ),
                  )}
                {!m.categories().length ? (
                  <Text class={"pt-1.5 " + note}>
                    暂无分类（请先抓取总榜以生成分类）
                  </Text>
                ) : null}
              </>
            )}
          </View>
        </View>
        {m.mode() === "off" ? (
          <Text class={note}>已关闭抓取，仅查看本机记录或导入网页。</Text>
        ) : m.all() ? (
          <Text class={note}>
            各分类最新记录按在读人数排序。选择统计日期只汇总当天记录，抓取全部分类需要确认。
          </Text>
        ) : m.mode() === "auto" ? (
          <Text class={note}>每天自动补抓最近看过的榜单，最多 6 个。</Text>
        ) : !ready() ? (
          <Text class={note}>
            {m.fan()
              ? "默认读取首屏。滚动加载用临时窗口打开番茄榜单，最多滚动 12 次。"
              : m.qi()
                ? "仅访问起点公开榜单，遇到验证页将停止。也可导入已保存的 HTML 榜单。"
                : "点击榜单、类型或翻页时读取七猫公开数据，汇总会依次读取前五页。"}
          </Text>
        ) : null}
      </View>
      {confirming() && confirming() === m.fan()?.code && m.mode() !== "off" ? (
        <ConfirmAll
          app={app}
          cancel={() => confirming.set("")}
          confirm={() => {
            if (active && m.all() && confirming() === m.fan()?.code)
              void m.loadAll(true);
            confirming.set("");
          }}
        />
      ) : null}
      {job() && m.loading() && m.fan()?.code === job()?.code ? (
        <RankScroll job={job()!} />
      ) : null}
      {m.external() ? (
        <View
          class={box + (narrow() ? "p-3" : "p-6")}
          style={{ backgroundColor: colors().surface }}
        >
          <Text class={body}>
            {m.external()!.name} · {m.sourceName()} ·{" "}
            {m.external()!.rows.length} 本作品
          </Text>
          <Text class={note}>
            {m
              .external()!
              .rows.slice(0, 3)
              .map((row) => row.title)
              .join(" · ")}
          </Text>
          <Text class={note}>
            请核对来源。确认后按当前分类记录到今天的榜单历史，仅在本机处理。
          </Text>
          <View class={line}>
            <Action
              compact
              label="确认导入榜单"
              tone="primary"
              run={m.importFile}
            />
            <Action compact label="取消导入" run={() => m.external.set(null)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
