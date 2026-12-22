import { View, Text } from "nsh";
import type { ApplicationState } from "../state/application";
import { batchLimit, selectionLabel, studyPosition } from "../core/studyWork";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";

export function StudyControls(p: { app: ApplicationState; compact?: boolean }) {
  const m = p.app.studio.breakdown,
    d = m.directory;
  return (
    <View class="flex-row flex-wrap gap-2">
      <Action
        compact={p.compact}
        label={d.expanded() ? "收起选章" : "筛选与选章"}
        run={() => d.expanded.set(!d.expanded())}
      />
      {!m.running() && d.resumable().length ? (
        <Action
          compact={p.compact}
          label={
            "预览续拆 " + Math.min(batchLimit, d.resumable().length) + " 章"
          }
          run={() => m.prepare("resume")}
        />
      ) : null}
    </View>
  );
}

export function StudyIndex(p: {
  app: ApplicationState;
  expandedOnly?: boolean;
}) {
  const m = p.app.studio.breakdown,
    d = m.directory;
  return (
    <View class="gap-2">
      {!p.expandedOnly ? <StudyControls app={p.app} /> : null}
      {!m.running() && d.resumable().length ? (
        <Text class="text-xs text-[#655e52] dark:text-[#d8d6ca]">
          上次未完成 {d.resumable().length}{" "}
          章，确认后才会继续。修改过的章节请重新选择。
        </Text>
      ) : null}
      {d.expanded() ? (
        <View class="gap-2">
          <Field
            testID="studyFind"
            placeholder="按全书序号、章名或卷名查找"
            value={d.query()}
            change={d.search}
          />
          <View class="flex-row flex-wrap gap-2">
            {d.counts().map((r) => (
              <Action
                label={
                  (d.filter() === r.value ? "● " : "") + r.value + " " + r.total
                }
                run={() => d.setFilter(r.value)}
              />
            ))}
          </View>
          {!d.list().length ? (
            <Text class="dark:text-[#faf7ef]">没有匹配的章节</Text>
          ) : null}
          {d.list().map((r) => (
            <View class="gap-1 p-2 rounded bg-[#f2efe6] dark:bg-[#20393a]">
              <Text class="text-sm dark:text-[#faf7ef]">
                {studyPosition(
                  r.number,
                  p.app.session.b().chapters.length,
                  r.chapter,
                )}
              </Text>
              <View class="flex-row flex-wrap items-center gap-2">
                <Text class="text-xs text-[#655e52] dark:text-[#d8d6ca]">
                  {r.state} · {r.words} 字
                </Text>
                <Action
                  label={"查看第" + r.number + "章"}
                  run={() => {
                    m.choose(r.chapter);
                    d.expanded.set(false);
                  }}
                />
                {r.key &&
                !m.running() &&
                (d.selected().includes(r) ||
                  d.selected().length < batchLimit) ? (
                  <Action
                    label={
                      (d.selected().includes(r) ? "取消选第" : "选第") +
                      r.number +
                      "章"
                    }
                    run={() => d.toggle(r)}
                  />
                ) : null}
                {r.error && !m.running() ? (
                  <Action
                    label={"重试第" + r.number + "章"}
                    run={() => {
                      m.choose(r.chapter);
                      m.prepare("chapter");
                    }}
                  />
                ) : null}
              </View>
              {r.error ? (
                <Text class="text-xs text-[#993727] dark:text-[#ffb89c]">
                  {r.error}
                  {r.done ? "，已保留原卡" : ""}
                </Text>
              ) : null}
            </View>
          ))}
          <View class="flex-row flex-wrap gap-2">
            {d.start() > 0 ? (
              <Action label="上一页章节" run={() => d.move(-1)} />
            ) : null}
            {d.start() + d.size < d.filtered().length ? (
              <Action label="下一页章节" run={() => d.move(1)} />
            ) : null}
          </View>
          <Text class="text-xs text-[#655e52] dark:text-[#d8d6ca]">
            {d.selected().length
              ? selectionLabel(d.selected())
              : "可跨页选择至多五章，按目录顺序拆解。"}
          </Text>
          {d.selected().length === batchLimit ? (
            <Text class="text-xs dark:text-white">
              本批已选满五章，取消一章后可改选。
            </Text>
          ) : null}
          {d.selected().length ? (
            <View class="flex-row flex-wrap gap-2">
              <Action
                label={"预览所选 " + d.selected().length + " 章"}
                run={() => m.prepare("selection")}
              />
              <Action label="清空选择" run={d.clear} />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
