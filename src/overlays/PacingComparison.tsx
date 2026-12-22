import { List, Text, View, signal, computed } from "nsh";
import type { ApplicationState } from "../state/application";
import { findings, type indexProfile } from "../core/indexPacing";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";
import { ink, subtle, heading } from "./StudySource";
import { PacingChart, hookLabel, peakLabel } from "./PacingChart";
type Profile = ReturnType<typeof indexProfile>;
function Row(p: { values: string[]; header?: boolean }) {
  return (
    <View
      class={
        "flex-row items-center border-b border-[#998e7838] py-2" +
        (p.header ? " bg-[#998e7816]" : "")
      }
    >
      {p.values.map((v, i) => (
        <Text
          class={
            (i ? "flex-1 " : "w-14 ") +
            "text-center " +
            subtle +
            (p.header ? " font-semibold" : "")
          }
        >
          {v}
        </Text>
      ))}
    </View>
  );
}
function ChapterTable(p: { mine: Profile; benchmark: Profile }) {
  const rows = computed(() =>
    Array.from(
      { length: Math.max(p.mine.points.length, p.benchmark.points.length) },
      (_, i) => {
        const a = p.mine.points[i],
          b = p.benchmark.points[i];
        return [
          "第 " + (i + 1) + " 章",
          peakLabel(a),
          hookLabel(a),
          peakLabel(b),
          hookLabel(b),
        ];
      },
    ),
  );
  return (
    <View testID="pacingTable">
      <Row
        header
        values={[
          "章",
          "我的书·爽点",
          "我的书·章末钩",
          "对标书·爽点",
          "对标书·章末钩",
        ]}
      />
      {rows().length > 30 ? (
        <List
          testID="pacingTableList"
          each={rows()}
          estimatedItemSize={34}
          style={{ height: 340 }}
          keyExtractor={(v) => v[0]}
        >
          {(row) => <Row values={row()} />}
        </List>
      ) : (
        rows().map((values) => <Row values={values} />)
      )}
    </View>
  );
}
export function PacingComparison(p: { app: ApplicationState }) {
  const m = p.app.studio.breakdown,
    session = p.app.session;
  const reference = () => !!session.b().studySource;
  const options = computed(() =>
    session
      .data()
      .books.filter(
        (b) => b !== session.b() && (!reference() || !b.studySource),
      ),
  );
  const query = signal(""),
    open = signal(false),
    selected = signal(m.other()),
    expanded = signal(false);
  const matches = computed(() =>
    options().filter((b) =>
      m.label(b).toLowerCase().includes(query().trim().toLowerCase()),
    ),
  );
  const valid = () => options().find((b) => b === selected());
  const applied = () => m.other() && options().includes(m.other()!);
  const mine = () => (reference() ? m.otherStats()!.index : m.ownStats().index);
  const benchmark = () =>
    reference() ? m.ownStats().index : m.otherStats()!.index;
  const title = () => m.label(reference() ? session.b() : m.other()!);
  function choose(b: ReturnType<typeof session.b>) {
    selected.set(b);
    open.set(false);
    query.set("");
  }
  function clear() {
    m.compareWith(session.b());
    selected.set(undefined);
    expanded.set(false);
    open.set(false);
    query.set("");
  }
  return (
    <View class="gap-3">
      <Text class={heading}>
        {reference() ? "与我的书对比" : "与对标书对比"}
      </Text>
      {options().length ? (
        <View class="flex-row flex-wrap items-center gap-2">
          <Action
            label={
              valid()
                ? m.label(valid()!)
                : reference()
                  ? "选择你的作品"
                  : "选择对标书"
            }
            testID="pacingBookPicker"
            run={() => open.set(!open())}
          />
          <Action
            label="对比节奏"
            disabled={!valid() || m.running()}
            run={() => {
              if (valid()) {
                m.compareWith(valid()!);
                expanded.set(false);
                open.set(false);
              }
            }}
          />
          {applied() ? <Action label="取消对比" run={clear} /> : null}
        </View>
      ) : (
        <Text class={subtle}>
          {reference()
            ? "请先新建或导入自己的作品"
            : "另建或导入第二本书即可对比"}
        </Text>
      )}
      {open() ? (
        <View class="gap-1 border rounded-md border-[#998e7840] p-2">
          <Field
            testID="pacingBookSearch"
            placeholder="按书名搜索"
            value={query()}
            change={query.set}
          />
          {matches().length ? (
            <List
              testID="pacingBookChoices"
              style={{ height: Math.min(5, matches().length) * 38 }}
              each={matches()}
              keyExtractor={(b) => String(b.localBookId)}
              estimatedItemSize={38}
            >
              {(b) => (
                <View class="h-[38px] justify-center">
                  <Action
                    compact
                    selected={b() === selected()}
                    label={"对比 · " + m.label(b())}
                    run={() => choose(b())}
                  />
                </View>
              )}
            </List>
          ) : (
            <Text class={subtle}>没有匹配的作品</Text>
          )}
        </View>
      ) : null}
      {applied() ? (
        <View class="gap-3">
          <Text class={ink}>
            我的书 · {m.label(reference() ? m.other()! : session.b())}　对标 ·{" "}
            {title()}
          </Text>
          {findings(mine().summary, benchmark().summary).map((f) => (
            <Text class={ink}>• {f}</Text>
          ))}
          {mine().summary.indexedChapters &&
          benchmark().summary.indexedChapters ? (
            <PacingChart
              primary={mine()}
              reference={benchmark()}
              title={title()}
            />
          ) : null}
          <Text class={subtle}>
            基于章节卡统计，未索引章节不参与计算。诊断仅供参考。
          </Text>
          <View class="flex-row">
            <Action
              compact
              label={expanded() ? "收起逐章数据" : "查看逐章数据"}
              run={() => expanded.set(!expanded())}
            />
          </View>
          {expanded() ? (
            <ChapterTable mine={mine()} benchmark={benchmark()} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
