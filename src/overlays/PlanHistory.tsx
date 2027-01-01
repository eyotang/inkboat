import { View, Text, signal, computed, Scroll, windowSize } from "nsh";
import { Button, Input, Select } from "nsh/base";
import { Action, dark, feedback } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";
import { bookLabel } from "../core/identity";
import { themes } from "../core/skin";
import { steps, type Plan } from "../core/plans";
import { readOutline } from "../core/planOutline";
import { unchanged } from "../core/queue";
import { isUnfinished } from "../core/workflowTask";
import type { ApplicationState } from "../state/application";
import { launch } from "../state/commands";
import { card, serif, muted } from "./PlanFields";

type App = ApplicationState;
type Book = ReturnType<App["session"]["b"]>;
const filters = ["全部方案", "未建书", "已建书"] as const;
const statuses = [
  "全部状态",
  "生成中",
  "已暂停",
  "需要处理",
  "已完成",
  "已停止",
  "草稿",
] as const;
const stats = [
  ["全部状态", "folderSolid", "#753629"],
  ["生成中", "rocket", "#416edc"],
  ["已完成", "circleCheck", "#3f9e57"],
  ["需要处理", "triangleExclamation", "#c65440"],
] as const;
const control =
  "flex-row items-center justify-center gap-2 rounded-lg border border-[#bdb5aa] dark:border-[#776e62] hover:opacity-80 disabled:opacity-50" +
  feedback;
const ink = "text-[#2b241e] dark:text-[#f7f3ed]";
const picker =
  "bg-[#fffefa] dark:bg-[#352f29] rounded-lg border border-[#bdb5aa] dark:border-[#776e62]";
const planName = (row: Plan) => {
  let title = "";
  try {
    title = readOutline(row.outline).title.trim();
  } catch {
    // Unfinished JSON is still searchable by its original idea.
  }
  return (
    title || row.title?.trim() || row.idea.trim().slice(0, 32) || "未命名作品"
  );
};
function stamp(value: number) {
  const d = new Date(value),
    pad = (v: number) => String(v).padStart(2, "0");
  return (
    pad(d.getMonth() + 1) +
    "/" +
    pad(d.getDate()) +
    " " +
    pad(d.getHours()) +
    ":" +
    pad(d.getMinutes())
  );
}

function progress(app: App, row: Plan, target?: Book) {
  const t = target && app.workflow.task(target);
  if (t && (!t.single || isUnfinished(t))) {
    const status = {
      queued: "生成中",
      running: "生成中",
      paused: "已暂停",
      interrupted: "已暂停",
      failed: "需要处理",
      review_required: "需要处理",
      canceled: "已停止",
      succeeded: "已完成",
    } as const;
    return {
      status: status[t.status],
      done: t.finishedChapters,
      total: t.totalChapters,
      generated: t.totalGeneratedWords,
      pending: isUnfinished(t),
      percentage: t.progress,
      automatic: true,
    };
  }
  const chapters = target?.chapters ?? [];
  const total = chapters.length;
  let done = 0,
    generated = 0,
    pending = false,
    attention = false;
  for (const c of chapters) {
    generated += Object.values(c.aiDays).reduce((sum, n) => sum + n, 0);
    if (c.body.trim()) done++;
    if (c.step) {
      pending = true;
      if (c.step.key || !unchanged(c)) attention = true;
    }
  }
  const running =
    app.plans.running()?.row === row ||
    (pending && app.queue.busy() && target === app.session.b());
  const status = running
    ? "生成中"
    : !row.created
      ? row.issue || "草稿"
      : !target || attention
        ? "需要处理"
        : pending
          ? "已暂停"
          : total && done === total
            ? "已完成"
            : "草稿";
  const percentage = total ? Math.round((done * 100) / total) : 0;
  return {
    status,
    done,
    total,
    generated,
    pending,
    percentage,
    automatic: false,
  };
}

function Dropdown(p: {
  choices: readonly string[];
  value: string;
  change: (s: string) => void;
  width: number;
  id: string;
}) {
  return (
    <Select
      testID={p.id}
      accessibilityLabel={p.choices[0]}
      items={p.choices.map((title) => ({ title, value: title }))}
      value={p.value}
      onChange={(e) => {
        if (e.value) p.change(e.value);
      }}
      cover={false}
      placement="bottom"
      align="start"
      popupClass={picker + " p-1"}
      popupStyle={{ minWidth: p.width }}
      itemClass={
        "flex-row items-center h-8 px-3 rounded text-sm focus:bg-[#f3e6de] dark:focus:bg-[#425c59] selected:font-bold " +
        ink
      }
      trigger={
        <View
          class={picker + " flex-row h-10 items-center px-3"}
          style={{ width: p.width }}
        >
          <Text class={"flex-1 text-sm " + ink} style={{ fontFamily: serif }}>
            {p.value}
          </Text>
          <Glyph name="down" size={11} color={dark() ? "#ccc1b3" : "#81766c"} />
        </View>
      }
    />
  );
}
function HistoryButton(p: {
  label: string;
  accessibleLabel?: string;
  icon?: IconName;
  primary?: boolean;
  run: () => void;
  disabled?: boolean;
  width?: number;
  height?: number;
}) {
  return (
    <Button
      testID={p.accessibleLabel}
      accessibilityLabel={p.accessibleLabel ?? p.label}
      class={control + (p.primary ? " shadow-md" : "")}
      style={{
        borderColor: p.primary ? (dark() ? "#bd7459" : "#753629") : undefined,
        backgroundColor: p.primary
          ? dark()
            ? "#9f472f"
            : "#753629"
          : dark()
            ? "#302d28"
            : "#fbfaf6bb",
        height: p.height ?? 36,
        width: p.width,
        paddingHorizontal: p.width ? 0 : 16,
      }}
      onPress={p.run}
      disabled={p.disabled}
    >
      {p.icon ? (
        <Glyph
          name={p.icon}
          size={13}
          color={p.primary ? "#ffffff" : dark() ? "#f7f3ed" : "#302820"}
        />
      ) : null}
      <Text
        class={p.primary ? "font-bold text-white text-sm" : ink + " text-sm"}
        style={{ fontFamily: serif }}
      >
        {p.label}
      </Text>
    </Button>
  );
}

export function PlanHistory(p: { app: App }) {
  const { app } = p,
    { data, b } = app.session;
  const query = signal(""),
    filter = signal<string>("全部方案"),
    status = signal<string>("全部状态"),
    page = signal(10),
    only = signal(false),
    refresh = signal(0),
    deleting = signal<Plan | null>(null),
    width = signal(720);
  const large = () => width() >= 1000,
    compact = () => width() < 670;
  const medium = () => !large() && !compact();
  const half = () => Math.floor((width() - 38) / 2);
  const theme = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const label = (owner: Book) => bookLabel(data(), owner);
  const records = computed(() => {
    refresh();
    const library = data();
    const books = new Map(library.books.map((x) => [x.localBookId, x]));
    return (only() ? [b()] : library.books)
      .flatMap((owner) =>
        owner.plans
          .map((row) => {
            const target = row.resultBookId
              ? books.get(row.resultBookId)
              : undefined;
            return {
              row,
              owner,
              title: planName(row),
              target,
              ...progress(app, row, target),
            };
          })
          .reverse(),
      )
      .sort((a, b) => (b.row.updatedAt ?? 0) - (a.row.updatedAt ?? 0));
  });
  const matches = computed(() => {
    const q = query().trim().toLowerCase();
    return records().filter(
      (r) =>
        (status() === "全部状态" || status() === r.status) &&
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
  const reset = () => {
    page.set(10);
    deleting.set(null);
  };
  function select(owner: Book, row: Plan) {
    const i = data().books.indexOf(owner);
    if (i < 0 || !owner.plans.includes(row) || app.plans.busy()) return;
    if (owner !== b()) {
      if (!app.session.canChangeBook()) return;
      if (app.navigation.shelf())
        app.session.edit(() => {
          data().index = i;
        });
      else app.manuscript.selectBook(i);
    }
    if (row.created) app.plans.fork(row);
    else app.plans.select(row);
    launch(app, "工作流建书", true);
  }
  function enter(target: Book, queue = false) {
    const i = data().books.indexOf(target);
    if (i < 0 || (target !== b() && !app.session.canChangeBook())) return;
    app.manuscript.selectBook(i);
    if (queue) app.navigation.section.set("模型草稿");
  }
  const create = () => {
    if (app.plans.busy()) return;
    app.plans.start();
    launch(app, "工作流建书", true);
  };
  const hasFilter = () =>
    !!query().trim() ||
    status() !== "全部状态" ||
    filter() !== "全部方案" ||
    only();
  const area = () => Math.max(240, windowSize().height - (large() ? 348 : 494));
  return (
    <View
      class="gap-3.5"
      style={{ paddingTop: app.navigation.shelf() ? 6 : 0 }}
      onLayout={(e) => width.set(Math.floor(e.bounds.size.width))}
    >
      <View class="flex-row items-center gap-2">
        <HistoryButton
          label="返回"
          icon="arrowLeft"
          width={83}
          run={() => launch(app, "工作流建书", true)}
        />
        <View class="flex-1" />
        <HistoryButton
          primary
          label="创建工作流"
          icon="plus"
          width={124}
          run={create}
          disabled={app.plans.busy()}
        />
      </View>
      <View class="flex-row flex-wrap" style={{ gap: compact() ? 8 : 16 }}>
        {stats.map(([name, icon, tint]) => (
          <Button
            onPress={() => {
              reset();
              status.set(name);
            }}
            selected={status() === name}
            class={
              "flex-row items-center rounded-xl shadow-sm gap-3.5 border hover:opacity-80" +
              feedback
            }
            style={{
              width: large()
                ? Math.floor((width() - 48) / 4)
                : Math.floor((width() - (compact() ? 8 : 16)) / 2),
              height: compact() ? 52 : 78,
              paddingHorizontal: compact() ? 10 : 20,
              backgroundColor:
                status() === name
                  ? dark()
                    ? "#473730"
                    : "#f5f1ec"
                  : theme().surface,
              borderColor:
                status() === name
                  ? dark()
                    ? "#ffc4aa"
                    : tint
                  : dark()
                    ? "#534f48"
                    : "#ded9ce",
            }}
          >
            <View
              class="items-center justify-center rounded-[10px]"
              style={{
                width: compact() ? 31 : 40,
                height: compact() ? 31 : 40,
                backgroundColor: tint + (dark() ? "49" : "20"),
              }}
            >
              <Glyph
                name={icon}
                color={dark() && name === "全部状态" ? "#ffb8a2" : tint}
                size={16}
              />
            </View>
            <Text class={"flex-1 text-sm " + ink}>
              {name === "全部状态" ? "全部方案" : name}
            </Text>
            <Text
              class={"font-bold " + ink}
              style={{ fontSize: compact() ? 19 : 25 }}
            >
              {name === "全部状态"
                ? records().length
                : records().filter((r) => r.status === name).length}
            </Text>
          </Button>
        ))}
      </View>
      <View
        class={card + " flex-row flex-wrap items-center gap-3 p-3"}
        style={{ backgroundColor: theme().surface }}
      >
        <View
          class={
            picker +
            " items-center gap-2 flex-row px-3 h-11" +
            (large() ? " flex-1" : "")
          }
          style={{
            width: compact() ? width() - 26 : medium() ? half() : undefined,
          }}
        >
          <Glyph name="search" size={14} color={theme().secondary} />
          <Input
            testID="workflowFind"
            placeholder="搜索方案标题"
            value={query()}
            onChange={(e) => {
              reset();
              query.set(e.value);
            }}
            class={"flex-1 h-10 text-sm " + ink}
            style={{ placeholderColor: theme().secondary }}
          />
          {query() ? (
            <Button
              testID="清空方案搜索"
              accessibilityLabel="清空方案搜索"
              onPress={() => {
                query.set("");
                reset();
              }}
            >
              <Glyph name="close" size={13} color={theme().secondary} />
            </Button>
          ) : null}
        </View>
        <Dropdown
          id="workflowStatus"
          choices={statuses}
          value={status()}
          change={(s) => {
            status.set(s);
            reset();
          }}
          width={large() ? 200 : medium() ? half() : 116}
        />
        {compact() ? (
          <View class="flex-row gap-1 flex-wrap">
            {filters.map((name) => (
              <Action
                compact
                label={name}
                selected={filter() === name}
                run={() => {
                  filter.set(name);
                  reset();
                }}
              />
            ))}
          </View>
        ) : (
          <Dropdown
            id="workflowBook"
            choices={filters}
            value={filter()}
            change={(s) => {
              filter.set(s);
              reset();
            }}
            width={large() ? 200 : medium() ? half() : 116}
          />
        )}
        <HistoryButton
          icon="sync"
          label="刷新"
          width={medium() ? half() : 92}
          height={40}
          run={() => {
            reset();
            refresh.update((v) => v + 1);
          }}
        />
      </View>
      <Scroll
        style={{ height: area() }}
        onScroll={(e) => {
          if (
            e.offset.y + e.size.height >= e.contentSize.height - 45 &&
            matches().length > page()
          )
            page.update((v) => v + 10);
        }}
      >
        <View class="gap-3">
          {!matches().length ? (
            <View
              class="gap-2.5 items-center justify-center rounded-xl border border-[#ded9ce] dark:border-[#534f48] px-4"
              style={{
                minHeight: 260,
                backgroundColor: theme().surface + "bb",
              }}
            >
              <Glyph
                name="folderOpen"
                size={28}
                color={dark() ? "#ffb8a2" : theme().accent}
              />
              <Text
                class={ink + " text-base font-bold"}
                style={{ fontFamily: serif }}
              >
                {hasFilter() ? "没有匹配的方案" : "暂无工作流记录"}
              </Text>
              <Text class={muted} style={{ fontFamily: serif }}>
                {hasFilter()
                  ? "请调整搜索词或筛选条件。"
                  : "创建工作流后，可以在这里修改设定、查看自动生文进度和处理待确认事项。"}
              </Text>
              {hasFilter() ? (
                <HistoryButton
                  label="清空筛选"
                  run={() => {
                    query.set("");
                    filter.set("全部方案");
                    status.set("全部状态");
                    only.set(false);
                    reset();
                  }}
                />
              ) : (
                <HistoryButton
                  primary
                  label="创建工作流"
                  accessibleLabel="前往工作流建书"
                  run={create}
                  disabled={app.plans.busy()}
                />
              )}
            </View>
          ) : null}
          {matches()
            .slice(0, page())
            .map((r) => (
              <View
                class={card + " gap-2 py-4 px-[18px]"}
                style={{ backgroundColor: theme().surface }}
              >
                <View class={large() ? "flex-row items-center gap-5" : "gap-3"}>
                  <View
                    class="flex-row items-center gap-5"
                    style={{ flex: large() ? 1 : undefined }}
                  >
                    <View class="items-center gap-1.5 w-[74px]">
                      <View
                        class="items-center justify-center rounded-full border w-11 h-11"
                        style={{
                          borderColor: theme().accent + "60",
                          backgroundColor: theme().accent + "18",
                        }}
                      >
                        <Glyph
                          name={
                            r.status === "已完成"
                              ? "circleCheck"
                              : r.status === "生成中"
                                ? "nib"
                                : r.status === "需要处理"
                                  ? "triangleExclamation"
                                  : r.status === "草稿"
                                    ? "hourglassHalf"
                                    : "clock"
                          }
                          color={dark() ? "#ffb8a2" : theme().accent}
                          size={16}
                        />
                      </View>
                      <Text
                        class="text-xs"
                        style={{
                          color: dark() ? "#ffb8a2" : theme().accent,
                          fontFamily: serif,
                        }}
                      >
                        {r.status}
                      </Text>
                    </View>
                    <View class="flex-1 gap-2">
                      <Text
                        class={ink + " line-clamp-1 font-bold text-base"}
                        style={{ fontFamily: serif }}
                      >
                        {r.title}
                      </Text>
                      <View class="flex-row items-center flex-wrap gap-2">
                        <Glyph
                          name="openBook"
                          size={13}
                          color={theme().accent}
                        />
                        <Text class={muted} style={{ fontFamily: serif }}>
                          {steps[r.row.step]}
                        </Text>
                        <Glyph name="wand" size={13} color={theme().accent} />
                        <Text
                          class={muted + " line-clamp-1"}
                          style={{ fontFamily: serif }}
                        >
                          {r.row.model || "跟随默认模型"}
                        </Text>
                        {r.row.updatedAt ? (
                          <>
                            <Glyph
                              name="clock"
                              size={12}
                              color={theme().accent}
                            />
                            <Text class={muted} style={{ fontFamily: serif }}>
                              {stamp(r.row.updatedAt)}
                            </Text>
                          </>
                        ) : null}
                      </View>
                      {data().books.length > 1 ? (
                        <Text class={muted} style={{ fontFamily: serif }}>
                          发起作品 · {label(r.owner)}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  <View
                    class={large() ? "flex-row items-center gap-5" : "gap-3"}
                  >
                    <View
                      class="gap-3"
                      style={{
                        width: large()
                          ? Math.min(250, Math.round(width() * 0.2))
                          : undefined,
                      }}
                    >
                      <Text
                        class={ink + " text-base font-bold"}
                        style={{ fontFamily: serif }}
                      >
                        {r.percentage}%
                      </Text>
                      <View class="rounded-full h-1.5 bg-[#e1ded7] dark:bg-[#534f48]">
                        <View
                          class="h-1.5 rounded-full"
                          style={{
                            width: (r.percentage + "%") as `${number}%`,
                            backgroundColor: theme().accent,
                          }}
                        />
                      </View>
                    </View>
                    <View class="gap-1" style={{ width: large() ? 175 : 104 }}>
                      <Text class={muted} style={{ fontFamily: serif }}>
                        已生成 {r.generated} 字 · {r.done}/{r.total} 章
                      </Text>
                      {r.row.created ? <Text class={muted}>已建书</Text> : null}
                    </View>
                  </View>
                  <View
                    class="flex-row items-center justify-end gap-2 flex-wrap"
                    style={{
                      maxWidth: large() ? 240 : undefined,
                      marginTop: large() ? 0 : -42,
                      marginLeft: large() ? 0 : compact() ? 130 : 180,
                    }}
                  >
                    {r.target ? (
                      <HistoryButton
                        primary
                        label={"继续写作 · " + label(r.target)}
                        run={() => enter(r.target!)}
                      />
                    ) : null}
                    {r.automatic && r.target ? (
                      <Action
                        label={
                          r.status === "需要处理"
                            ? "处理生成任务"
                            : "查看生成任务"
                        }
                        compact
                        run={() => {
                          enter(r.target!);
                          app.workflow.open.set(true);
                        }}
                      />
                    ) : r.pending && r.target ? (
                      <Action
                        label="查看逐章断点"
                        compact
                        run={() => enter(r.target!, true)}
                      />
                    ) : null}
                    {app.plans.running()?.row === r.row ? (
                      <Action label="停止生成" run={app.plans.stop} />
                    ) : (
                      <HistoryButton
                        primary={!r.row.created}
                        label={r.row.created ? "复制为新方案" : "继续方案"}
                        disabled={app.plans.busy()}
                        run={() => select(r.owner, r.row)}
                      />
                    )}
                    <Button
                      class={
                        "px-3 h-9 items-center justify-center disabled:opacity-50" +
                        feedback
                      }
                      disabled={app.plans.busy() || r.pending}
                      onPress={() => deleting.set(r.row)}
                    >
                      <Text
                        class="text-sm text-[#b54a35] dark:text-[#ffb8a2]"
                        style={{ fontFamily: serif }}
                      >
                        删除
                      </Text>
                    </Button>
                  </View>
                </View>
                {r.row.created && !r.target ? (
                  <Text class={muted}>
                    {r.row.resultBookId
                      ? "作品在回收站，恢复后可继续写作"
                      : "旧方案无关联编号，请从书架核对作品"}
                  </Text>
                ) : null}
                {deleting() === r.row ? (
                  <View class="flex-row flex-wrap items-center gap-2">
                    <Text class={ink}>
                      删除方案「{r.title}」后不可恢复，已建作品不会被删除。
                    </Text>
                    <Action label="保留方案" run={() => deleting.set(null)} />
                    <Action
                      tone="destructive"
                      label="确认删除方案"
                      run={() => {
                        app.plans.removeRecord(r.owner, r.row);
                        deleting.set(null);
                      }}
                      disabled={app.plans.busy() || r.pending}
                    />
                  </View>
                ) : null}
              </View>
            ))}
          {matches().length > page() ? (
            <Action
              label="加载更多方案"
              run={() => page.update((n) => n + 10)}
            />
          ) : null}
          {data().books.length > 1 ? (
            <View class="items-start">
              <Action
                compact
                label={only() ? "查看全部作品" : "只看本书"}
                run={() => {
                  only.set(!only());
                  reset();
                }}
              />
            </View>
          ) : null}
        </View>
      </Scroll>
    </View>
  );
}
