import { StudyRecipes } from "./StudyRecipes";
import { Text, View, signal, windowSize } from "nsh";
import type { ApplicationState } from "../state/application";
import type { indexProfile } from "../core/indexPacing";
import { ink, subtle } from "./StudySource";
import { PacingChart } from "./PacingChart";
import { PacingComparison } from "./PacingComparison";
type Profile = ReturnType<typeof indexProfile>;
export const section =
  "text-sm font-semibold text-[#322a23] dark:text-[#efeae0]";
function Metric(p: { label: string; value: string }) {
  return (
    <View class="flex-1 gap-0.5 px-3 py-2.5 rounded-lg border border-[#998e7840]">
      <Text class={subtle}>{p.label}</Text>
      <Text class="text-xl font-semibold text-[#322a23] dark:text-[#efeae0]">
        {p.value}
      </Text>
    </View>
  );
}
function Bars(p: {
  title: string;
  empty: string;
  rows: Profile["summary"]["payoffTypes"];
}) {
  const max = () => Math.max(1, p.rows[0]?.count ?? 1);
  return (
    <View class="flex-1 gap-1.5">
      <Text class={section}>{p.title}</Text>
      {p.rows.length ? (
        p.rows.map((t) => (
          <View class="flex-row items-center gap-2">
            <Text class={"w-14 " + ink}>{t.type}</Text>
            <View class="flex-1">
              <View
                class="h-2 rounded-r bg-[#7a3028] dark:bg-[#efa58c]"
                style={{
                  width: `${Math.max(6, Math.round((t.count / max()) * 100))}%`,
                }}
              />
            </View>
            <Text class={"w-10 text-right " + subtle}>{t.count}</Text>
          </View>
        ))
      ) : (
        <Text class={subtle}>{p.empty}</Text>
      )}
    </View>
  );
}
export function IndexPacing(p: { app: ApplicationState }) {
  const m = p.app.studio.breakdown,
    profile = () => m.ownStats().index,
    s = () => profile().summary;
  const width = signal(0),
    narrow = () => (width() ? width() < 550 : windowSize().width < 970);
  const interval = () =>
    profile().interval === "—"
      ? "—"
      : Math.round(Number(profile().interval)) + " 章后";
  return (
    <View class="gap-3.5" onLayout={(e) => width.set(e.bounds.size.width)}>
      <View class={narrow() ? "gap-2.5" : "flex-row gap-2.5"}>
        <View class={"flex-row gap-2.5" + (narrow() ? "" : " flex-1")}>
          <Metric label="每章爽点" value={String(s().payoffsPerChapter)} />
          <Metric
            label="章末留钩子"
            value={Math.round(s().endHookRate * 100) + "%"}
          />
        </View>
        <View class={"flex-row gap-2.5" + (narrow() ? "" : " flex-1")}>
          <Metric
            label="最长爽点空窗"
            value={s().longestPayoffGap.length + " 章"}
          />
          <Metric label="伏笔平均回收" value={interval()} />
        </View>
      </View>
      <View class="flex-row flex-wrap items-center justify-between gap-1">
        <Text class={section}>每章爽点强度（1–5）</Text>
        <Text class={subtle}>
          已索引 {s().indexedChapters}/{s().totalChapters} 章 · 章均新信息{" "}
          {s().infoPerChapter}
        </Text>
      </View>
      <PacingChart primary={profile()} title={p.app.session.b().name} />
      <View class={narrow() ? "gap-4" : "flex-row gap-4"}>
        <Bars
          title="章末钩子类型"
          empty="没有提取到章末钩子"
          rows={s().endHookTypes}
        />
        <Bars title="爽点类型" empty="没有提取到爽点" rows={s().payoffTypes} />
      </View>
      <Text class={section}>开篇三章</Text>
      {profile().opening.map((row) => (
        <View class="gap-1 border-l-2 border-[#9a463265] pl-3">
          <Text class={section}>第 {row.no} 章</Text>
          {row.card?.oneLine ? (
            <Text class={ink}>{row.card.oneLine}</Text>
          ) : null}
          <Text class={subtle}>
            {row.card?.payoffTypes.length
              ? "爽点 · " + row.card.payoffTypes.join("、")
              : "无爽点"}
            {row.card?.endHook
              ? " · 章末" + row.card.endHook.type + "钩"
              : " · 章末无钩子"}
          </Text>
        </View>
      ))}
      <StudyRecipes app={p.app} />
      <PacingComparison app={p.app} />
    </View>
  );
}
