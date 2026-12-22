import { statLabel, ratioLabel, type Stat } from "../core/calendar";
import { wordCountLabel } from "../core/wordCount";
import { Canvas, Scroll, Text, View, signal, windowSize } from "nsh";
import { Button, Dialog, Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action, feedback } from "../ui/Action";
import { grouped } from "../core/home";
import { progressPercent } from "../core/statistics";
import { bookLabel } from "../core/identity";
import {
  heading,
  muted,
  panel,
  seriesColor,
  tint,
  Trend,
  type StatsProps,
} from "./Trend";

type Props = { app: ApplicationState; quick?: boolean };
const dialog =
  "m-auto max-w-full w-[380px] rounded-2xl p-5 gap-4 border border-[#998e7842]";

function BookFilter(p: Props) {
  const { session, backups } = p.app;
  const { selectedBook, chooseBook, toggleScope } = backups;
  const open = signal(false);
  const selected = () => {
    const book = selectedBook();
    return !book
      ? "全部"
      : book === session.b()
        ? "本书"
        : bookLabel(session.data(), book);
  };
  return (
    <View class="flex-row gap-2 items-center">
      <Button
        class={
          "flex-row items-center h-8 px-2 rounded-md hover:bg-[#96887518]" +
          feedback
        }
        selected={!!selectedBook()}
        onPress={toggleScope}
      >
        <Text class={muted} style={{ maxWidth: 144, numberOfLines: 1 }}>
          范围 · {selected()}
        </Text>
      </Button>
      <Action compact label="选择作品" run={() => open.set(true)} />
      {open() ? (
        <Dialog
          open
          animation="fade"
          accessibilityLabel="筛选统计作品"
          backdropClass="bg-[#00000042]"
          class={dialog}
          style={{ backgroundColor: tint(p.app).surface }}
          onOpenChange={(e) => open.set(e.open)}
        >
          <Text class={heading}>筛选统计作品</Text>
          <Scroll
            style={{ maxHeight: Math.max(90, windowSize().height - 188) }}
          >
            <View class="gap-2">
              <Action
                label="全部作品"
                selected={!selectedBook()}
                row
                run={() => {
                  chooseBook();
                  open.set(false);
                }}
              />
              {session.data().books.map((book) => (
                <Action
                  label={bookLabel(session.data(), book)}
                  row
                  selected={book === selectedBook()}
                  run={() => {
                    chooseBook(book);
                    open.set(false);
                  }}
                />
              ))}
            </View>
          </Scroll>
          <Action label="取消" run={() => open.set(false)} />
        </Dialog>
      ) : null}
    </View>
  );
}

function Calendar(p: StatsProps) {
  const m = p.app.backups,
    { grid, month, shift, monthLabel, average, isSelected, isToday } = m;
  const summary = (name: string, total: Stat, color: string) => (
    <View
      class="flex-1 p-2 gap-1 rounded-lg border"
      style={{ borderColor: color + "35", backgroundColor: color + "08" }}
    >
      <Text class="text-sm font-bold" style={{ color }}>
        {name}
      </Text>
      <Text class={heading}>{grouped(total)} 字</Text>
      <Text class={muted}>
        日均 {grouped(total === null ? null : average(total))} 字
      </Text>
    </View>
  );
  const value = (n: Stat, ai: boolean) =>
    n !== 0 ? (
      <Text
        class="font-bold line-clamp-1"
        style={{ fontSize: 11, color: seriesColor(ai) }}
      >
        {grouped(n)}
      </Text>
    ) : null;
  return (
    <View
      testID="stats-calendar"
      class={panel}
      style={{
        flex: p.wide ? 2 : undefined,
        backgroundColor: tint(p.app).surface,
      }}
    >
      <View class="flex-row flex-wrap gap-2 items-center">
        <Text class={heading}>码字日历</Text>
        <View class="flex-row gap-1">
          <Action compact label="上月" run={() => shift(-1)} />
          <Action
            compact
            label="本月"
            selected={monthLabel() === "本月"}
            run={() => month.set(new Date())}
          />
          <Action compact label="下月" run={() => shift(1)} />
        </View>
        <View class="flex-1" />
        <BookFilter app={p.app} />
      </View>
      <Text class={heading}>{grid().title}</Text>
      <View class="flex-row gap-2">
        {summary("古法码字", grid().other, seriesColor(false))}
        {summary("AI码字", grid().ai, seriesColor(true))}
        {summary("合计", grid().total, tint(p.app).ink)}
      </View>
      <View class="rounded-lg border border-[#9b8c762d] overflow-hidden">
        <View class="flex-row bg-[#998e7814]">
          {"一二三四五六日".split("").map((day) => (
            <Text class={"flex-1 text-center py-2 " + muted}>{day}</Text>
          ))}
        </View>
        {grid().weeks.map((week) => (
          <View class="flex-row">
            {week.map((d) =>
              d ? (
                <Button
                  class={
                    "flex-1 h-[68px] p-1 gap-1 border hover:opacity-70" +
                    feedback
                  }
                  style={{
                    backgroundColor: isSelected(d)
                      ? seriesColor(false) + "29"
                      : isToday(d)
                        ? seriesColor(false) + "12"
                        : "transparent",
                    borderColor:
                      isSelected(d) || isToday(d)
                        ? seriesColor(false)
                        : "#998e781d",
                  }}
                  selected={isSelected(d)}
                  accessibilityLabel={
                    d +
                    " 日，古法码字 " +
                    statLabel(grid().manual[d - 1]) +
                    " 字，AI码字 " +
                    statLabel(grid().models[d - 1]) +
                    " 字"
                  }
                  testID={"calendar-" + d}
                  onPress={() => m.chooseDay(d)}
                >
                  <Text class={isToday(d) ? heading : muted}>{d}</Text>
                  {value(grid().manual[d - 1], false)}
                  {value(grid().models[d - 1], true)}
                </Button>
              ) : (
                <View class="flex-1 h-[68px] bg-[#998e7809] border border-[#998e781d]" />
              ),
            )}
          </View>
        ))}
      </View>
      <Text class={heading}>{m.selected()}</Text>
      <Text class={muted}>
        {monthLabel()}累计输入 {statLabel(grid().gross)} 字 · {monthLabel()}
        模型采纳 {statLabel(grid().ai)} 字 · 其他输入 {statLabel(grid().other)}
        字（含粘贴和旧记录）
      </Text>
      <Text class={muted}>
        {monthLabel()}手写输入 {statLabel(grid().keys)} · 粘贴{" "}
        {statLabel(grid().pasted)} · 来源未明 {statLabel(grid().unknown)}
      </Text>
    </View>
  );
}

function GoalEditor(p: Props & { close: () => void }) {
  const { prefs, setPlan } = p.app.backups;
  const manual = signal(
    p.app.backups.otherInput() || String(prefs().otherDaily),
  );
  const ai = signal(p.app.backups.aiInput() || String(prefs().modelDaily));
  const error = signal("");
  function save() {
    if (
      ![manual(), ai()].every((v) => /^\d+$/.test(v.trim())) ||
      !setPlan(Number(manual()), Number(ai()))
    ) {
      error.set("每项请输入 0 至 50000 的整数");
      return;
    }
    p.close();
  }
  const field = (model: boolean) => {
    const value = model ? ai : manual;
    const change = (step: number) =>
      value.set(
        String(
          Math.min(50000, Math.max(0, Math.round(Number(value()) || 0) + step)),
        ),
      );
    const label = model ? "AI码字目标" : "古法码字目标";
    return (
      <View class="gap-2">
        <Text class={heading}>{label}</Text>
        <View class="flex-row items-center gap-2">
          <Input
            class="flex-1 h-9 rounded-md px-3 border border-[#998e7866]"
            style={{ color: tint(p.app).ink }}
            testID={model ? "targetAI" : "targetManual"}
            value={value()}
            onChange={(e) => value.set(e.value)}
          />
          <Button
            class={
              "h-9 px-3 justify-center rounded-md bg-[#998e7822]" + feedback
            }
            accessibilityLabel={label + "减少一百"}
            onPress={() => change(-100)}
          >
            <Text class={heading}>−</Text>
          </Button>
          <Button
            class={
              "h-9 px-3 justify-center rounded-md bg-[#998e7822]" + feedback
            }
            accessibilityLabel={label + "增加一百"}
            onPress={() => change(100)}
          >
            <Text class={heading}>+</Text>
          </Button>
        </View>
      </View>
    );
  };
  return (
    <Dialog
      open
      animation="fade"
      accessibilityLabel="设置每日码字计划"
      backdropClass="bg-[#00000042]"
      class={dialog}
      style={{ backgroundColor: tint(p.app).surface }}
      closeOnBackdropPress={false}
      onOpenChange={(e) => {
        if (!e.open) p.close();
      }}
    >
      <Text class="text-base font-bold" style={{ color: tint(p.app).ink }}>
        设置每日码字计划
      </Text>
      {field(false)}
      {field(true)}
      <Text class={muted}>
        {error() || "每日总目标将更新为两项目标之和。填 0 可关闭对应目标。"}
      </Text>
      <View class="flex-row gap-2 justify-end">
        <Action label="取消" run={p.close} />
        <Action label="保存" tone="primary" run={save} />
      </View>
    </Dialog>
  );
}

function ProgressBlock(p: Props & { model: boolean }) {
  const { progress, grid, prefs, monthLabel } = p.app.backups;
  const n = () => (p.model ? progress().todayAI : progress().todayManual);
  const target = () => (p.model ? prefs().modelDaily : prefs().otherDaily);
  const percent = () => progressPercent(n() ?? 0, target());
  const percentLabel = () => (n() === null ? "—" : percent() + "%");
  const draft = p.model ? p.app.backups.aiInput : p.app.backups.otherInput;
  const color = () => seriesColor(p.model);
  const line = (label: string, v: string) => (
    <View class="flex-row gap-2 items-center justify-between">
      <Text class={muted}>{label}</Text>
      <Text class={heading}>{v}</Text>
    </View>
  );
  return (
    <View class="gap-3">
      <Text class={heading}>{p.model ? "AI码字进度" : "古法码字进度"}</Text>
      <View class="flex-row items-center gap-3">
        <View class="w-[76px] h-[76px] items-center justify-center">
          <Canvas
            class="absolute inset-0"
            draw={(cx, size) => {
              const radius = Math.min(size.width, size.height) / 2;
              cx.lineWidth = 7;
              for (const track of [true, false]) {
                if (!track && !percent()) continue;
                cx.beginPath();
                cx.strokeStyle = track ? "#998e7833" : color();
                cx.arc(
                  radius,
                  radius,
                  radius - 5,
                  -Math.PI / 2,
                  -Math.PI / 2 + Math.PI * 2 * (track ? 1 : percent() / 100),
                );
                cx.stroke();
              }
            }}
          />
          <Text class={heading}>{percentLabel()}</Text>
        </View>
        <View class="flex-1 gap-2">
          {line("今日进度", percentLabel())}
          {p.quick ? (
            <View class="flex-row items-center gap-2">
              <Text class={muted}>目标</Text>
              <Input
                class="flex-1 h-7 px-2 rounded border border-[#998e7842]"
                testID={p.model ? "aiDaily" : "otherDaily"}
                placeholder={grouped(target()) + " 字"}
                value={draft()}
                style={{
                  fontSize: 13,
                  color: tint(p.app).ink,
                  placeholderColor: tint(p.app).secondary,
                }}
                onChange={(e) => draft.set(e.value)}
              />
            </View>
          ) : (
            line("目标", grouped(target()) + " 字")
          )}
          {line("已完成", grouped(n()) + " 字")}
        </View>
      </View>
      <View class="h-1.5 rounded-full bg-[#998e7833]">
        <View
          class="h-1.5 rounded-full"
          style={{
            backgroundColor: color(),
            width: (percent() + "%") as `${number}%`,
          }}
        />
      </View>
      <Text class={muted}>
        {monthLabel()}累计 {grouped(p.model ? grid().ai : grid().other)} 字 /
        月目标 {grouped(target() * grid().totals.length)} 字
      </Text>
    </View>
  );
}
function Goals(p: StatsProps & { quick?: boolean }) {
  const { prefs, grid, progress } = p.app.backups;
  const editing = signal(false);
  const total = () => grid().total;
  return (
    <View
      testID="stats-goals"
      class={panel}
      style={{
        flex: p.wide ? 1 : undefined,
        backgroundColor: tint(p.app).surface,
      }}
    >
      <ProgressBlock app={p.app} quick={p.quick} model={false} />
      <View class="h-px bg-[#998e7833] my-2" />
      <ProgressBlock app={p.app} quick={p.quick} model />
      <View class="flex-row items-center py-4 border-t border-[#998e7833]">
        {["每日目标", "今日总字数", "当月累计"].map((label, i) => (
          <View class="flex-1 items-center gap-2">
            <Text class={muted}>{label}</Text>
            <Text class={heading}>
              {grouped([prefs().daily, progress().today, total()][i])} 字
            </Text>
          </View>
        ))}
      </View>
      {p.quick && (p.app.backups.aiInput() || p.app.backups.otherInput()) ? (
        <Text class={muted}>目标尚未保存，请打开计划确认。</Text>
      ) : null}
      <Button
        class={"items-center rounded-md py-3 hover:opacity-90" + feedback}
        style={{ backgroundColor: tint(p.app).accent }}
        onPress={() => editing.set(true)}
      >
        <Text class="text-sm text-white font-bold">
          {prefs().daily ? "修改计划" : "设置计划"}
        </Text>
      </Button>
      <Text class={muted}>
        今日 {statLabel(progress().today)} / {prefs().daily} 字 · 连续{" "}
        {progress().streak} 天 · 所选月 {statLabel(total())} / {prefs().monthly}{" "}
        字
      </Text>
      {editing() ? (
        <GoalEditor app={p.app} close={() => editing.set(false)} />
      ) : null}
    </View>
  );
}

export function Statistics(p: Props) {
  const m = p.app.backups,
    { progress, grid, prefs } = m;
  const width = signal(0);
  const wide = () => width() >= 900;
  const portion = (n: Stat) => ratioLabel(n, progress().today);
  const missing = () => progress().total === null || grid().total === null;
  return (
    <View class="gap-4 pb-5" onLayout={(e) => width.set(e.bounds.size.width)}>
      <Text testID="stats-count-mode" class={muted}>
        统计口径：{wordCountLabel(prefs().wordCountMode)}
        {missing() ? " · 部分旧记录无法补算，缺失值显示「—」" : ""}
      </Text>
      <Trend app={p.app} wide={wide()} />
      <View class={wide() ? "flex-row gap-4" : "gap-4"}>
        <Calendar app={p.app} wide={wide()} />
        <Goals app={p.app} quick={p.quick} wide={wide()} />
      </View>
      <View class="gap-1">
        <Text class={muted}>
          今日累计输入 {statLabel(progress().todayGross)} 字 ·
          概览和目标按会话净增入账，删除不抵扣上次记录
        </Text>
        <Text class={muted}>
          其他输入 {statLabel(progress().todayManual)} / {prefs().otherDaily} 字
          · 占比 {portion(progress().todayManual)}
        </Text>
        <Text class={muted}>
          模型采纳 {statLabel(progress().todayAI)} / {prefs().modelDaily} 字 ·
          占比 {portion(progress().todayAI)}
        </Text>
        <Text class={muted}>
          所选月 · 其他输入 {statLabel(grid().other)} /{" "}
          {grid().totals.length * prefs().otherDaily} · 模型采纳{" "}
          {statLabel(grid().ai)} / {grid().totals.length * prefs().modelDaily}
        </Text>
      </View>
    </View>
  );
}
