import { interfaceFont } from "../ui/typography";
import { rankMetric, heat, metricDelta } from "../core/charts";
import { Text, View } from "nsh";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import { createRankAnalysis } from "../state/rankAnalysis";
import { CategoryPlot, RankPlot } from "./RankPlots";

type Charts = ApplicationState["charts"];
const card =
  "p-4 gap-3 border border-[#ddd9d1] dark:border-[#514f49] rounded-2xl bg-[#fbfaf6] dark:bg-[#282722]";
const heading = "text-base font-bold text-[#342d24] dark:text-[#f3ecde]";
const label = "text-sm text-[#665b50] dark:text-[#ded4c4]";
export const movement = (change: number | null, incoming: boolean) =>
  incoming
    ? "新上榜"
    : !change
      ? "—"
      : change > 0
        ? "↑" + change
        : "↓" + Math.abs(change);

function Title(p: { title: string; hint: string }) {
  return (
    <View class="flex-row items-center flex-wrap gap-2 justify-between">
      <Text class={heading}>{p.title}</Text>
      <Text class={small}>{p.hint}</Text>
    </View>
  );
}
const small = "text-xs text-[#78716c] dark:text-[#c9beb1]";
function Empty(p: { text: string }) {
  return (
    <View class="justify-center items-center" style={{ height: 222 }}>
      <Text class={label}>{p.text}</Text>
    </View>
  );
}

export function RankAnalysis(p: {
  m: Charts;
  wide: boolean;
  report: ReturnType<ApplicationState["openRankReport"]>;
}) {
  const m = p.m;
  const a = createRankAnalysis(m);
  const report = p.report;
  const panel = (ratio = 1) => ({
    minHeight: 320,
    flex: p.wide ? ratio : undefined,
  });
  const group = () => (p.wide ? "flex-row gap-4" : "gap-4");
  const status = (fallback: string) =>
    a.loading() ? "加载中..." : a.error() ? "加载失败" : fallback;
  const changes = () => a.result().change;
  return (
    <View
      testID="rankAnalysis"
      class="gap-4 pt-3"
      ref={(ref) => ref.reveal({ vertical: "start" })}
    >
      <View
        class={
          p.wide
            ? "flex-row flex-wrap items-center justify-between gap-3"
            : "gap-3"
        }
      >
        <View class="gap-1">
          <Text class={heading} style={{ fontFamily: interfaceFont }}>
            数据分析
          </Text>
          <Text class={small}>{m.analysisSubtitle()}</Text>
          {a.error() ? (
            <Text class={small}>本机榜单读取失败，请重试</Text>
          ) : a.result().invalid ? (
            <Text class={small}>
              已跳过 {a.result().invalid} 个分类中的无效记录
            </Text>
          ) : null}
        </View>
        <View class="flex-row flex-wrap gap-1.5">
          {[7, 15, 30].map((days) => (
            <Action
              compact
              selected={m.days() === days}
              label={days + "天"}
              run={() => {
                if (days !== m.days()) {
                  m.days.set(days);
                  void a.refresh();
                  if (m.selected().length) a.start();
                }
              }}
            />
          ))}
          <Action
            compact
            testID="rankAnalysisRefresh"
            disabled={a.loading()}
            label={a.error() ? "重试" : "刷新"}
            run={a.refresh}
          />
          <Action
            compact
            testID="rankReport"
            label={report.busy() ? "解读中..." : "AI 解读"}
            disabled={a.loading() || report.busy()}
            run={() => {
              m.preview.set("");
              void report.start(a.result());
            }}
          />
          {report.busy() ? (
            <Action compact label="停止解读" run={report.cancel} />
          ) : null}
        </View>
      </View>
      {report.notice() ? (
        <Text class="text-sm text-[#963f27] dark:text-[#ffad91]">
          {report.notice()}
        </Text>
      ) : null}
      {report.text() ? (
        <View testID="rankReportCard" class={card}>
          <View class="flex-row items-center justify-between">
            <Text class={heading}>AI 趋势解读</Text>
            <Action
              compact
              label="收起"
              testID="rankReportClose"
              run={report.close}
            />
          </View>
          <Text class={label} style={{ lineHeight: 24 }}>
            {report.text()}
          </Text>
        </View>
      ) : null}
      <View class={group()}>
        <View class={card} style={panel()}>
          <Title title="分类占比" hint="Top 10" />
          {a.result().distribution.length ? (
            <CategoryPlot items={a.result().distribution} />
          ) : (
            <Empty text={status("暂无分类数据")} />
          )}
        </View>
        <View class={card} style={panel()}>
          <Title title="标签风向" hint="Top 6" />
          {a.tags().lines.length ? (
            <>
              <RankPlot data={a.tags()} />
              <View class="flex-row flex-wrap gap-2">
                {a.tags().lines.map((line) => (
                  <View
                    accessibilityLabel={
                      line.name + " · 共 " + line.total + " 次"
                    }
                    class="flex-row items-center gap-2 px-2 py-1 rounded-full bg-[#92400e0e] dark:bg-[#e8c69c1a]"
                  >
                    <Text class={small}>{line.name}</Text>
                    <Text class="text-xs font-bold text-[#7a3028] dark:text-[#e7b594]">
                      {line.total}
                    </Text>
                  </View>
                ))}
              </View>
            </>
          ) : (
            <Empty text={status("暂无标签趋势")} />
          )}
        </View>
      </View>
      <View class={group()}>
        <View class={card} style={panel()}>
          <Title
            title="榜单变化"
            hint={
              (a.result().day || "-") + " / " + (a.result().prior || "上期")
            }
          />
          {a.result().category ? (
            <Text class={small}>
              {(m.all() ? "默认分类：" : "") + a.result().category}
            </Text>
          ) : null}
          {changes().length ? (
            changes().map((row) => (
              <View class="flex-row gap-2 items-center">
                <Text class={"w-7 " + small}>{row.rank}</Text>
                <Text class={"flex-1 line-clamp-1 " + label}>{row.title}</Text>
                <Text
                  class={
                    row.change === 0
                      ? small
                      : row.change > 0
                        ? "text-sm text-[#a83f2f] dark:text-[#ffa88c]"
                        : "text-sm text-[#316d4c] dark:text-[#a7d7bc]"
                  }
                >
                  {movement(row.change, false)}
                </Text>
              </View>
            ))
          ) : (
            <Empty text={status("暂无变化数据")} />
          )}
        </View>
        <View class={card} style={panel(1.4)}>
          <Title title="竞品对比" hint="从榜单中添加作品进行对比" />
          <View class="flex-row flex-wrap gap-2 items-center">
            {m.selected().length ? (
              m
                .comparisons()
                .map((row) => (
                  <Action
                    compact
                    label={row.title + " ×"}
                    run={() => m.removeCompare(row.id)}
                  />
                ))
            ) : (
              <Text class={small}>暂无对比对象</Text>
            )}
            <Action
              compact
              tone="primary"
              disabled={!m.selected().length || a.loading()}
              label="开始对比"
              run={a.start}
            />
            <Action
              compact
              disabled={!m.selected().length}
              label="清空"
              run={() => m.removeCompare()}
            />
          </View>
          {a.competitors() ? (
            <RankPlot inverse data={a.competitors()!} />
          ) : (
            <Empty text={status("暂无竞品趋势")} />
          )}
        </View>
      </View>
    </View>
  );
}

export function Competitors(p: { m: Charts }) {
  const m = p.m;
  return (
    <View class={card}>
      <View class="flex-row gap-2 items-center">
        <Text class={"flex-1 " + heading}>
          竞品对比 · {m.selected().length}/5
        </Text>
        <Action compact label="清空对比" run={() => m.removeCompare()} />
      </View>
      {m.compareDay() ? (
        <Text class={label}>
          各日样本名次 ·{" "}
          {m
            .trends()
            .dates.map((d) => d.slice(5))
            .join("  ·  ")}
        </Text>
      ) : null}
      {m.comparisons().map((row) => (
        <View class="flex-row gap-3 items-center">
          <View class="flex-1 gap-1">
            <Text class={label}>
              {row.active ? "第 " + row.active.rank + " 名" : "未在当前榜单"} ·{" "}
              {row.title} · {row.author} ·{" "}
              {row.active?.category ?? row.category}
            </Text>
            {m.compareDay() ? (
              <Text class={label}>
                {m
                  .trends()
                  .books.find((item) => item.id === row.id)
                  ?.values.map((n) => n ?? "—")
                  .join("  ·  ")}
              </Text>
            ) : null}
            {m.metric() && row.active ? (
              <Text class={label}>
                {m.metric()} {rankMetric(heat(row.active.value))} · 变化{" "}
                {metricDelta(row.active.heatChange) || "—"}
              </Text>
            ) : null}
          </View>
          <Action label="移除" compact run={() => m.removeCompare(row.id)} />
        </View>
      ))}
    </View>
  );
}
