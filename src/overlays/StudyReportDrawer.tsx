import { Scroll, Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import type { Review } from "../core/analysis";
import { feedback } from "../ui/Action";
import { StudyDrawer } from "./StudyDrawer";

const main = "text-[#322a23] dark:text-[#f3ede4]";
const body = "text-[13px] text-[#645d53] dark:text-[#d9cfc2]";
const card =
  "rounded-lg border border-[#998e7840] bg-[#fffefa] dark:bg-[#322f2a]";
const title = "mt-[18px] mb-2.5 text-[15px] font-bold " + main;

function Dimension(p: {
  name: string;
  detail: string;
  note?: string;
  pending?: boolean;
}) {
  return (
    <View class={card + " gap-1 px-3 py-2"}>
      <View class="flex-row flex-wrap gap-1.5 items-center">
        <Text class={"text-[13px] font-semibold " + main}>{p.name}</Text>
        {p.note ? (
          <Text
            class={
              p.pending
                ? "text-[13px] text-[#af4134] dark:text-[#ff9986]"
                : body
            }
          >
            {p.note}
          </Text>
        ) : null}
      </View>
      <Text class={body} style={{ lineHeight: 22 }}>
        {p.detail}
      </Text>
    </View>
  );
}

type Point = Review["pacingCurve"][number];
function Curve(p: { points: Point[] }) {
  const selected = signal(0);
  const width = signal(0);
  const bar = () =>
    Math.max(6, Math.min(14, (width() + 2) / p.points.length - 2));
  const caption = (row: Point) =>
    "第" + row.chapterNo + "章 " + row.label + "（" + row.score + "）";
  const point = () => p.points.find((row) => row.chapterNo === selected());
  return (
    <View>
      <Text class={title}>爽点强度曲线（1-5）</Text>
      <View class={card + " p-2 h-24"}>
        <Scroll
          horizontal
          class="flex-1"
          testID="reportCurve"
          onLayout={(e) => width.set(e.bounds.size.width)}
        >
          <View class="flex-row gap-0.5 items-end">
            {p.points.map((row) => (
              <Button
                testID={"reportPoint-" + row.chapterNo}
                accessibilityLabel={caption(row)}
                tooltip={<Text class="text-sm p-1">{caption(row)}</Text>}
                class={"justify-end hover:opacity-100 " + feedback}
                selected={row.chapterNo === selected()}
                onPress={() =>
                  selected.set(row.chapterNo === selected() ? 0 : row.chapterNo)
                }
                style={{ width: bar(), height: 78 }}
              >
                <View
                  testID={"reportFill-" + row.chapterNo}
                  class="rounded-t-sm bg-[#8d382b] dark:bg-[#f29d7d]"
                  style={{
                    height: (78 * row.score) / 5,
                    opacity: row.chapterNo === selected() ? 1 : 0.75,
                  }}
                />
              </Button>
            ))}
          </View>
        </Scroll>
      </View>
      {point() ? <Text class={"mt-1 " + body}>{caption(point()!)}</Text> : null}
    </View>
  );
}

export function StudyReportDrawer(p: {
  report: Review;
  close: () => void;
  coverage?: string;
}) {
  return (
    <StudyDrawer id="studyReport" title="全书拆解报告" close={p.close}>
      <View>
        {p.coverage ? <Text class={body}>{p.coverage}</Text> : null}
        {p.report.editorNotes ? (
          <>
            <Text class={title}>编辑手记</Text>
            <Text
              class={
                body +
                " px-3.5 py-3 rounded-r-lg border-l-[3px] border-[#933f31] dark:border-[#ec9778] bg-[#fffefa] dark:bg-[#322f2a]"
              }
              style={{ lineHeight: 23.4 }}
            >
              {p.report.editorNotes}
            </Text>
          </>
        ) : null}
        {p.report.outlineRecovery.length ? (
          <View>
            <Text class={title}>大纲反推</Text>
            <View class="gap-2">
              {p.report.outlineRecovery.map((row) => (
                <Dimension
                  name={row.stage}
                  note={row.chapters ? "·" + row.chapters + "章" : ""}
                  detail={
                    row.goal + (row.payoff ? "；兑现：" + row.payoff : "")
                  }
                />
              ))}
            </View>
          </View>
        ) : null}
        {p.report.characterArcs.length ? (
          <View>
            <Text class={title}>人物弧线</Text>
            <View class="gap-2">
              {p.report.characterArcs.map((row) => (
                <Dimension
                  name={row.name}
                  note={
                    row.keyChapters.length
                      ? "·关键章 " + row.keyChapters.join("/")
                      : ""
                  }
                  detail={row.arc}
                />
              ))}
            </View>
          </View>
        ) : null}
        {p.report.foreshadowLedger.length ? (
          <View>
            <Text class={title}>伏笔账本</Text>
            <View class="gap-2">
              {p.report.foreshadowLedger.map((row) => (
                <Dimension
                  name={"第" + row.plantChapter + "章埋设"}
                  note={
                    row.status === "recovered"
                      ? "→ 第" + row.payoffChapter + "章回收"
                      : "未回收"
                  }
                  pending={row.status !== "recovered"}
                  detail={row.item}
                />
              ))}
            </View>
          </View>
        ) : null}
        {p.report.pacingCurve.length ? (
          <Curve points={p.report.pacingCurve} />
        ) : null}
        {p.report.reusableTechniques.length ? (
          <View>
            <Text class={title}>可复用技巧</Text>
            {p.report.reusableTechniques.map((item, i) => (
              <View class="flex-row gap-2">
                <Text class={body} style={{ lineHeight: 26 }}>
                  {i + 1}.
                </Text>
                <Text class={"flex-1 " + body} style={{ lineHeight: 26 }}>
                  {item}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </StudyDrawer>
  );
}
