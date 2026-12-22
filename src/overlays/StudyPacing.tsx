import { Text, View } from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action, feedback } from "../ui/Action";
import { card, ink, subtle, heading } from "./StudySource";
import { batchLimit } from "../core/studyWork";

export function StudyPacing(p: { app: ApplicationState }) {
  const m = p.app.studio.breakdown,
    own = m.ownStats,
    other = m.otherStats;
  const total = () => Math.max(own().rows.length, other()?.rows.length ?? 0);
  const points = () =>
    Array.from({ length: Math.min(10, total() - m.page() * 10) }, (_, n) => {
      const i = m.page() * 10 + n;
      return { i, left: own().rows[i], right: other()?.rows[i] };
    });
  const bar = (score: number | undefined, second: boolean) => (
    <View
      class={
        "rounded-sm " +
        (second
          ? "bg-[#627e70] dark:bg-[#98c0ad]"
          : "bg-[#904133] dark:bg-[#f1a893]")
      }
      style={{ width: 11, height: score ? score * 17 : 0 }}
    />
  );
  const opening = () =>
    m.plan().items.filter((row) => row.number <= 3 && row.analysis);
  return (
    <View class={card + " p-4"}>
      <View class="flex-row flex-wrap items-center gap-2">
        <Text class={"flex-1 " + heading}>每章爽点强度（1–5）</Text>
        {m.missing().length ? (
          <Action
            label={
              "预览缺少的 " + Math.min(m.missing().length, batchLimit) + " 章"
            }
            compact
            disabled={m.running()}
            run={() => m.prepare("next")}
          />
        ) : null}
      </View>
      <Text class={subtle}>
        本书 · 红色　{other() ? "对比书 · 绿色　" : ""}
        空白表示未评分，点击柱状图回到对应章节。
      </Text>
      {own().count || other()?.count ? (
        <View class="flex-row gap-1 items-end justify-center border-b border-[#998e7840] pb-2">
          {points().map((point) => (
            <Button
              testID={"studyBar-" + (point.i + 1)}
              class={
                "flex-1 items-center gap-1 py-1 rounded-md hover:bg-[#998e7817]" +
                feedback
              }
              style={{ maxWidth: 69 }}
              disabled={!point.left}
              onPress={() => m.choose(p.app.session.b().chapters[point.i])}
            >
              <Text class={subtle}>
                {point.left?.score ?? "–"}
                {other() ? "/" + (point.right?.score ?? "–") : ""}
              </Text>
              <View
                class="flex-row items-end justify-center gap-1"
                style={{ height: 85 }}
              >
                {bar(point.left?.score, false)}
                {other() ? bar(point.right?.score, true) : null}
              </View>
              <Text class={subtle}>{point.i + 1}</Text>
            </Button>
          ))}
        </View>
      ) : (
        <Text class={ink}>
          还没有强度评分。生成章节卡或填写离线笔记后可以对比节奏。
        </Text>
      )}
      {total() > 10 ? (
        <View class="flex-row gap-2">
          <Action
            compact
            label="上十章"
            disabled={!m.page()}
            run={() => m.page.set(m.page() - 1)}
          />
          <Action
            compact
            label="下十章"
            disabled={(m.page() + 1) * 10 >= total()}
            run={() => m.page.set(m.page() + 1)}
          />
        </View>
      ) : null}
      {opening().length ? (
        <View class="gap-2">
          <Text class={heading}>开篇三章</Text>
          {opening().map((row) => (
            <View class="gap-1">
              <Text class={ink}>
                第{row.number}章 · {row.title}
              </Text>
              <Text class={subtle}>
                {row.analysis!.golden?.hook300 ||
                  row.analysis!.summary ||
                  "暂无开篇钩子或细纲"}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
