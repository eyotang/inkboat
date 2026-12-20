import { View, Text, signal, computed } from "nsh";
import { Field } from "../ui/Field";
import { Action } from "../ui/Action";
import { bookLabel } from "../core/identity";
import { steps, type Plan } from "../core/plans";
import type { ApplicationState } from "../state/application";
import { launch } from "./launch";
const filters = ["全部方案", "未建书", "已建书"] as const;
const planName = (row: Plan) =>
  row.outline.trim().split(/\r?\n/)[0]?.trim() ||
  row.title?.trim() ||
  row.idea.trim().slice(0, 32) ||
  "未命名方案";
export function PlanHistory(p: { app: ApplicationState }) {
  const { app } = p,
    { data, b } = app.session;
  const query = signal(""),
    filter = signal<string>("全部方案"),
    count = signal(10),
    only = signal(false);
  const label = (owner: ReturnType<typeof b>) => bookLabel(data(), owner);
  const records = computed(() => {
    const library = data();
    const books = new Map(library.books.map((x) => [x.localBookId, x]));
    return (only() ? [b()] : library.books).flatMap((owner) =>
      owner.plans
        .map((row, i) => ({
          row,
          owner,
          number: i + 1,
          title: planName(row),
          target: row.resultBookId ? books.get(row.resultBookId) : undefined,
        }))
        .reverse(),
    );
  });
  const matches = computed(() => {
    const q = query().trim().toLowerCase();
    return records().filter(
      (r) =>
        (filter() === "全部方案" ||
          (filter() === "已建书") === r.row.created) &&
        (!q ||
          [
            r.title,
            r.row.title,
            r.row.idea,
            label(r.owner),
            r.target && label(r.target),
          ].some((t) => t?.toLowerCase().includes(q))),
    );
  });
  function select(owner: ReturnType<typeof b>, row: Plan) {
    const i = data().books.indexOf(owner);
    if (i < 0 || !owner.plans.includes(row) || app.plans.busy()) return;
    if (owner !== b()) app.manuscript.selectBook(i);
    if (row.created) app.plans.fork(row);
    else app.plans.select(row);
    launch(app, "工作流建书", true);
  }
  function enter(target: ReturnType<typeof b>) {
    const i = data().books.indexOf(target);
    if (i >= 0) app.manuscript.selectBook(i);
  }
  return (
    <View class="gap-3">
      <Field
        testID="workflowFind"
        placeholder="搜索方案、灵感或作品名"
        value={query()}
        change={(v) => {
          query.set(v);
          count.set(10);
        }}
      />
      <View class="flex-row flex-wrap gap-2">
        {filters.map((name) => (
          <Action
            label={(filter() === name ? "● " : "") + name}
            run={() => {
              filter.set(name);
              count.set(10);
            }}
          />
        ))}
        <Action
          label={only() ? "查看全部作品" : "只看本书"}
          run={() => {
            only.set(!only());
            count.set(10);
          }}
        />
      </View>
      <Text class="text-sm text-[#696356] dark:text-[#d8d6ca]">
        共 {matches().length} 份方案 · 按发起作品归组
      </Text>
      {!matches().length ? (
        <View class="gap-2">
          <Text class="dark:text-white">
            {records().length ? "没有匹配的方案" : "当前范围还没有建书方案"}
          </Text>
          <Action
            label="前往工作流建书"
            run={() => launch(app, "工作流建书", true)}
          />
        </View>
      ) : null}
      {matches()
        .slice(0, count())
        .map((r) => (
          <View class="gap-2 p-4 bg-[#f4f2eb] dark:bg-[#1b3333] rounded-lg">
            <Text class="font-bold text-base dark:text-white">{r.title}</Text>
            <Text class="text-sm dark:text-[#d8d6ca]">
              发起作品 · {label(r.owner)}
            </Text>
            <Text class="text-sm dark:text-[#d8d6ca]">
              方案 {r.number} ·{" "}
              {r.row.created
                ? "已建书"
                : "第 " + (r.row.step + 1) + " 步 · " + steps[r.row.step]}
            </Text>
            {r.row.created && !r.target ? (
              <Text class="dark:text-white">
                {r.row.resultBookId
                  ? "作品在回收站，恢复后可继续写作"
                  : "旧方案无关联编号，请从书架核对作品"}
              </Text>
            ) : null}
            <View class="flex-row flex-wrap gap-2">
              {r.target ? (
                <Action
                  label={"继续写作 · " + label(r.target)}
                  run={() => enter(r.target!)}
                />
              ) : null}
              {app.plans.busy() ? (
                <Text class="dark:text-white">请等待当前方案生成完成</Text>
              ) : (
                <Action
                  label={r.row.created ? "复制为新方案" : "继续方案"}
                  run={() => select(r.owner, r.row)}
                />
              )}
            </View>
          </View>
        ))}
      {matches().length > count() ? (
        <Action label="加载更多方案" run={() => count.set(count() + 10)} />
      ) : null}
    </View>
  );
}
