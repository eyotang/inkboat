import { View, Text, signal, computed } from "nsh";
import { Input } from "nsh/base";
import {
  changeRange,
  outlineRange,
  outlineTarget,
  type OutlineVolume,
} from "../core/planOutline";
import type { WorkflowStage } from "../core/workflowVolume";
import { Action } from "../ui/Action";
import { heading, muted, serif, accent } from "./PlanFields";
type Props = {
  selected: () => number;
  volume: () => OutlineVolume | undefined;
  update: (change: (v: OutlineVolume) => void) => void;
};
const row = "flex-row items-center flex-wrap gap-2";
const field =
  "px-2 border border-[#d7cebf] dark:border-[#70675d] rounded-md text-sm text-[#302820] dark:text-[#faf7ef] bg-[#fffefa] dark:bg-[#302d28]";
const labels = {
  title: "阶段名",
  goal: "阶段目标",
  startState: "起点状态",
  endState: "终点状态",
  mustHappen: "必须发生",
  forbidden: "本阶段禁止",
  allowedNewElements: "允许新增元素",
};
const keys = Object.keys(labels) as (keyof typeof labels)[];

function Range(p: Props & { bound: "min" | "max" }) {
  const key = p.bound;
  const input = signal<{ value: string; volume: number } | null>(null);
  const value = () =>
    input()?.volume === p.selected()
      ? input()!.value
      : p.volume()
        ? String(outlineRange(p.volume()!)[key])
        : "";
  const commit = () => {
    const draft = input();
    input.set(null);
    if (
      !draft ||
      !p.volume() ||
      draft.volume !== p.selected() ||
      !/^\d+$/.test(draft.value)
    )
      return;
    const amount = Number(draft.value);
    if (amount === outlineRange(p.volume()!)[key]) return;
    p.update((v) => changeRange(v, key, amount));
  };
  return (
    <Input
      testID={"plan-range-" + key}
      accessibilityLabel={key === "min" ? "预计最少章数" : "预计最多章数"}
      class={field}
      style={{ height: 34, width: 68, fontFamily: serif }}
      value={value()}
      onChange={(e) => input.set({ value: e.value, volume: p.selected() })}
      onBlur={commit}
      onSubmit={commit}
    />
  );
}
export function PlanAnchors(p: Props) {
  const position = signal({ volume: -1, stage: 0 });
  const stages = () => p.volume()?.stages ?? [];
  const hasStage = computed<boolean>(() => !!stages().length);
  const index = () =>
    position().volume === p.selected()
      ? Math.max(0, Math.min(position().stage, stages().length - 1))
      : 0;
  const current = () => stages()[index()];
  const text = (key: keyof typeof labels) => {
    const value = current()?.[key];
    return typeof value === "string"
      ? value
      : Array.isArray(value)
        ? value.join("；")
        : "";
  };
  function update(key: keyof typeof labels, value: string) {
    if (text(key) === value) return;
    const i = index();
    p.update((v) => {
      const s: WorkflowStage | undefined = v.stages?.[i];
      if (!s) return;
      if (
        key === "mustHappen" ||
        key === "forbidden" ||
        key === "allowedNewElements"
      )
        s[key] = value.split(/[；;\n]/).slice(0, 8);
      else s[key] = value;
    });
  }
  return (
    <View class="gap-2">
      <View class={row}>
        <Text class={heading} style={{ fontFamily: serif }}>
          阶段锚点
        </Text>
        <View class="flex-1" />
        <Text class={muted}>预计</Text>
        <Range {...p} bound="min" />
        <Text class={muted}>–</Text>
        <Range {...p} bound="max" />
        <Text class={muted}>章，可随剧情调整</Text>
      </View>
      <Text class={accent}>
        当前预计 {p.volume() ? outlineTarget(p.volume()!) : 0} 章，已有{" "}
        {p.volume()?.chapters.length ?? 0} 章章纲
      </Text>
      {hasStage() ? (
        <>
          <View class={row}>
            {stages().map((stage, i) => (
              <Action
                compact
                label={
                  "阶段 " + (i + 1) + (stage.title ? " · " + stage.title : "")
                }
                testID={"plan-stage-" + i}
                selected={index() === i}
                run={() => position.set({ volume: p.selected(), stage: i })}
              />
            ))}
          </View>
          {keys.map((key) => (
            <View class="gap-1">
              <Text class={muted}>{labels[key]}</Text>
              <Input
                testID={"plan-stage-" + key}
                accessibilityLabel={labels[key]}
                class={field}
                style={{
                  height: key === "title" ? 36 : 56,
                  fontFamily: serif,
                  paddingVertical: 7,
                }}
                multiline={key !== "title"}
                value={text(key)}
                placeholder={
                  ["mustHappen", "forbidden", "allowedNewElements"].includes(
                    key,
                  )
                    ? "多项用分号隔开，最多 8 项"
                    : labels[key]
                }
                onChange={(e) => update(key, e.value)}
              />
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}
