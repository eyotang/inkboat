import { ratioLabel, statLabel } from "../core/calendar";
import type { ApplicationState } from "../state/application";
import { View, Text, Canvas, computed, signal } from "nsh";
import { Action, dark } from "../ui/Action";
import { themes } from "../core/skin";
import { grouped } from "../core/home";
import { chartStep, dateMark } from "../core/statistics";

export type StatsProps = { app: ApplicationState; wide: boolean };
export const panel =
  "gap-3 rounded-2xl border border-[#998e7842] shadow-sm p-4";
export const heading = "text-sm font-bold text-[#241f1b] dark:text-[#ece7dc]";
export const muted = "text-xs text-[#655e56] dark:text-[#c9c2b8]";
export const tint = (app: ApplicationState) =>
  themes[dark() ? "dark" : app.desk.prefs().paperTone];
export const seriesColor = (ai: boolean) =>
  ai ? (dark() ? "#ffc477" : "#995b17") : dark() ? "#ffa789" : "#7a3028";

function Overview(p: StatsProps) {
  const { today, progress } = p.app.backups;
  const source = (ai: boolean) => {
    const n = () => (ai ? progress().todayAI : progress().todayManual);
    const ratio = () => ratioLabel(n(), progress().today, 10);
    return (
      <View
        class="flex-1 gap-2 p-3 rounded-xl border"
        style={{
          backgroundColor: seriesColor(ai) + "08",
          borderColor: seriesColor(ai) + "43",
        }}
      >
        <Text class="text-sm font-bold" style={{ color: seriesColor(ai) }}>
          {ai ? "AI码字" : "古法码字"}
        </Text>
        <Text
          class="font-bold"
          style={{
            color: tint(p.app).ink,
            fontSize: (n() ?? 0) > 9999 ? 17 : 24,
          }}
        >
          {grouped(n())} 字
        </Text>
        <Text class="text-xs font-bold" style={{ color: seriesColor(ai) }}>
          {ratio()}
        </Text>
      </View>
    );
  };
  return (
    <View
      testID="stats-today"
      class={panel}
      style={{
        flex: p.wide ? 1 : undefined,
        backgroundColor: tint(p.app).surface,
      }}
    >
      <Text class={heading}>
        今日概览 · 共 {statLabel(progress().today)} 字
      </Text>
      <View>
        <Text
          class="font-bold"
          style={{ color: tint(p.app).ink, fontSize: 30 }}
        >
          {dateMark(today())}
        </Text>
        <View class="items-center gap-1">
          <Text class={muted}>今日总字数</Text>
          <Text
            class="font-bold"
            style={{ color: tint(p.app).ink, fontSize: 34 }}
          >
            {grouped(progress().today)} 字
          </Text>
        </View>
      </View>
      <View class="flex-row gap-3">
        {source(false)}
        {source(true)}
      </View>
      <Text class={muted}>
        今日手写输入 {statLabel(progress().todayKeys)} · 粘贴{" "}
        {statLabel(progress().todayPasted)} · 来源未明{" "}
        {statLabel(progress().todayUnknown)}
      </Text>
    </View>
  );
}

function LineChart(p: StatsProps) {
  const { progress, dates, range } = p.app.backups;
  const series = () => progress().series;
  const width = signal(0),
    pointer = signal<number | null>(null);
  const left = 48,
    right = 23;
  const step = computed(() =>
    chartStep(
      Math.max(
        1,
        ...series().map((row) => Math.max(row.ai ?? 0, row.other ?? 0)),
      ),
    ),
  );
  const index = () => {
    const x = pointer();
    if (x === null || width() <= left + right) return -1;
    return Math.max(
      0,
      Math.min(
        range() - 1,
        Math.round(((x - left) / (width() - left - right)) * (range() - 1)),
      ),
    );
  };
  const label = () => {
    const i = index(),
      row = series()[i];
    return row
      ? dates()[i] +
          " · 古法码字 " +
          grouped(row.other) +
          " · AI码字 " +
          grouped(row.ai)
      : "";
  };
  return (
    <View
      testID="stats-chart"
      style={{ height: 200 }}
      onLayout={(e) => width.set(e.bounds.size.width)}
      onMouseMove={(e) => pointer.set(e.position.x)}
      onMouseLeave={() => pointer.set(null)}
    >
      <Canvas
        class="absolute inset-0"
        style={{ pointerEvents: "none" }}
        draw={(cx, size) => {
          const rows = series(),
            bottom = size.height - 25,
            top = 19;
          const dx = Math.max(0, size.width - right - left) / (rows.length - 1);
          const x = (i: number) => left + i * dx;
          const y = (n: number) => bottom - ((bottom - top) * n) / (step() * 4);
          cx.font = "11px sans-serif";
          cx.textAlign = "right";
          cx.fillStyle = tint(p.app).secondary;
          cx.strokeStyle = tint(p.app).secondary + "36";
          cx.setLineDash([4, 4]);
          for (let i = 0; i <= 4; i++) {
            const n = i * step();
            cx.fillText(grouped(n), left - 6, y(n) + 3, left - 8);
            cx.beginPath();
            cx.moveTo(left, y(n));
            cx.lineTo(size.width - right, y(n));
            cx.stroke();
          }
          cx.setLineDash([]);
          cx.textAlign = "center";
          const every = Math.max(1, Math.ceil(42 / Math.max(dx, 1)));
          dates().forEach((date, i) => {
            if ((rows.length - 1 - i) % every === 0)
              cx.fillText(date, x(i), bottom + 18, 42);
          });
          for (const ai of [false, true]) {
            const values = rows.map((row) => (ai ? row.ai : row.other));
            const color = seriesColor(ai);
            cx.lineWidth = 2.5;
            cx.strokeStyle = color;
            // Unknown history leaves a gap rather than a false zero.
            let first = 0;
            values.forEach((n, i) => {
              if (n === null) return;
              const previous = values[i - 1];
              if (previous == null) {
                first = i;
                cx.beginPath();
                cx.moveTo(x(i), y(n));
              } else {
                const mid = x(i) - dx / 2;
                cx.bezierCurveTo(mid, y(previous), mid, y(n), x(i), y(n));
              }
              if (values[i + 1] != null) return;
              cx.stroke();
              cx.lineTo(x(i), bottom);
              cx.lineTo(x(first), bottom);
              cx.closePath();
              cx.fillStyle = color + "24";
              cx.fill();
            });
            cx.fillStyle = color;
            values.forEach((n, i) => {
              if (n === null) return;
              cx.beginPath();
              cx.arc(x(i), y(n), index() === i ? 4.5 : 2.8, 0, 2 * Math.PI);
              cx.fill();
            });
          }
          if (index() >= 0) {
            cx.beginPath();
            cx.lineWidth = 1;
            cx.strokeStyle = tint(p.app).secondary + "88";
            cx.moveTo(x(index()), top);
            cx.lineTo(x(index()), bottom);
            cx.stroke();
          }
        }}
      />
      {label() ? (
        <View
          class="absolute top-0 self-center px-3 py-1 rounded-lg shadow border border-[#9f938445]"
          style={{
            pointerEvents: "none",
            backgroundColor: tint(p.app).surface,
          }}
        >
          <Text class={muted}>{label()}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function Trend(p: StatsProps) {
  const { progress, range } = p.app.backups;
  return (
    <View class={p.wide ? "flex-row gap-4" : "gap-4"}>
      <Overview app={p.app} wide={p.wide} />
      <View
        testID="stats-trend"
        class={panel}
        style={{
          flex: p.wide ? 2 : undefined,
          backgroundColor: tint(p.app).surface,
        }}
      >
        <View class="flex-row flex-wrap items-center gap-2">
          {([7, 15, 30] as const).map((n) => (
            <Action
              compact
              label={n + " 天"}
              selected={range() === n}
              run={() => range.set(n)}
            />
          ))}
          <View class="flex-1" />
          <Text class={heading}>
            {range()}日累计 {grouped(progress().total)} 字
          </Text>
        </View>
        <Text class={muted}>
          近 {range()} 天 · 其他输入 {statLabel(progress().other)} · 模型采纳{" "}
          {statLabel(progress().ai)}
        </Text>
        <View class="flex-row items-center justify-center gap-2">
          {[false, true].map((ai) => (
            <View class="flex-row items-center gap-2 px-3">
              <View
                class="h-[3px] w-5 rounded-full"
                style={{ backgroundColor: seriesColor(ai) }}
              />
              <Text class={muted}>{ai ? "AI码字" : "古法码字"}</Text>
            </View>
          ))}
        </View>
        <LineChart app={p.app} wide={p.wide} />
      </View>
    </View>
  );
}
