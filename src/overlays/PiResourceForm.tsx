import { interfaceFont } from "../ui/typography";
import { View, Text } from "nsh";
import { Input, Select } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import type { ResourceFormState } from "../state/piResourceForm";
import {
  kindLabels,
  scopeLabels,
  rightsLabels,
  statusLabels,
  conclusionLabels,
  canRecommendResource,
} from "../core/piResources";
import { bookLabel } from "../core/identity";
const ink = "text-sm text-[#40372f] dark:text-[#f4ede6]";
const hint = "text-[13px] text-[#6a6158] dark:text-[#cbc2b9]";
const field =
  "px-3 rounded-md bg-[#fffefa] dark:bg-[#352f29] border border-[#c5b9aa] dark:border-[#756958] ";
const font = { fontFamily: interfaceFont };
type Props = {
  app: ApplicationState;
  form: ResourceFormState;
  narrow: boolean;
};
export function PiResourceForm(p: Props) {
  const { app, form: f } = p,
    ctx = app.studio.context,
    m = ctx.catalog;
  const r = f.value,
    src = () => r().source,
    selected = f.selected;
  const ev = f.evaluation;
  const pair = () => (p.narrow ? "gap-3" : "flex-row gap-4");
  const col = () => (p.narrow ? "gap-1.5" : "flex-1 gap-1.5");
  const wrap = "flex-row flex-wrap gap-2 items-center";
  function entry(
    key: string,
    name: string,
    value: () => string,
    change: (v: string) => void,
    max = 20000,
    lines = 1,
    placeholder = "",
    disabled: () => boolean = () => false,
  ) {
    return (
      <View class="gap-1.5">
        <Text class={ink} style={font}>
          {name}
        </Text>
        <Input
          testID={"resource-" + key}
          accessibilityLabel={name}
          placeholder={placeholder}
          class={field + ink + " py-2"}
          style={{ height: lines === 1 ? 36 : lines * 22 + 18, ...font }}
          maxLength={max}
          disabled={disabled() || m.busy()}
          multiline={lines > 1}
          value={value()}
          onChange={(e) => change(e.value)}
        />
      </View>
    );
  }
  function choice<K extends string>(
    key: string,
    name: string,
    labels: () => Record<K, string>,
    value: () => K,
    change: (v: K) => void,
  ) {
    return (
      <View class="gap-1.5">
        <Text class={ink} style={font}>
          {name}
        </Text>
        <Select
          testID={"resource-" + key}
          disabled={m.busy()}
          cover={false}
          placement="bottom"
          align="start"
          value={value()}
          items={Object.entries(labels()).map(([value, title]) => ({
            value,
            title: String(title),
          }))}
          popupClass={"p-1 shadow-md " + field}
          popupStyle={{ minWidth: 182, maxHeight: 230 }}
          itemClass={
            "px-2 h-8 flex-row items-center rounded hover:bg-[#9f624721] selected:font-bold " +
            ink
          }
          trigger={
            <View class={"h-9 flex-row items-center gap-1 " + field}>
              <Text class={"flex-1 line-clamp-1 " + ink} style={font}>
                {labels()[value()] || "选择作品"}
              </Text>
              <Text class={hint}>⌄</Text>
            </View>
          }
          onChange={(e) => {
            if (e.value && Object.hasOwn(labels(), e.value))
              change(e.value as K);
          }}
        />
      </View>
    );
  }
  const list = (
    key: "conditions" | "exclusions" | "tags" | "aliases",
    name: string,
    lines: number,
  ) =>
    entry(
      key,
      name + "（每行一项）",
      () => r()[key].join("\n"),
      (v) => f.change({ [key]: v.split(/\r?\n/) }),
      20039,
      lines,
    );
  const source = (
    key: "title" | "url" | "locator" | "version" | "date" | "rightsNote",
    name: string,
    max: number,
    lines = 1,
    placeholder = "",
  ) =>
    entry(
      "source-" + key,
      name,
      () => src()[key],
      (v) => f.source({ [key]: v }),
      max,
      lines,
      placeholder,
    );
  const blocked = () => !m.writable() || f.dirty();
  const current = () => selected()!.current;
  const versions = () => selected()!.history.filter(r =>
    r.scope !== "book" || (current().scope === "book" && r.bookId === current().bookId));
  const referenced = () => ctx.resources().includes(m.projection(selected()!));
  return (
    <View class="gap-4 pb-5">
      {f.discard() ? (
        <View class="gap-2">
          <Text class={ink}>当前资源有未保存的修改，是否放弃？</Text>
          <View class={wrap}>
            <Action compact tone="primary" label="继续编辑" run={f.keep} />
            <Action compact label="放弃修改" disabled={m.busy()} run={f.abandon} />
          </View>
        </View>
      ) : (
      <View class="gap-4">
      <View class={pair()}>
        <View class={col()}>
          {entry(
            "title",
            "名称",
            () => r().title,
            (title) => f.change({ title }),
            120,
          )}
        </View>
        <View class={col()}>
          {choice(
            "kind",
            "类别",
            () => kindLabels,
            () => r().kind,
            (kind) => f.change({ kind }),
          )}
        </View>
      </View>
      <View class={pair()}>
        <View class={col()}>
          {choice(
            "scope",
            "使用范围",
            () => scopeLabels,
            () => r().scope,
            (scope) =>
              f.change({
                scope,
                bookId:
                  scope === "book" ? String(app.session.b().localBookId) : "",
              }),
          )}
        </View>
        {r().scope === "book" ? (
          <View class={col()}>
            {choice(
              "book",
              "所属作品",
              () =>
                Object.fromEntries(
                  [app.session.b()].map((b) => [
                      String(b.localBookId),
                      bookLabel(app.session.data(), b),
                    ]),
                ),
              () => r().bookId,
              (bookId) => f.change({ bookId }),
            )}
          </View>
        ) : null}
      </View>
      {entry(
        "problem",
        "要解决的问题",
        () => r().problem,
        (problem) => f.change({ problem }),
        1000,
        2,
      )}
      <View class={pair()}>
        <View class={col()}>{list("conditions", "适用条件", 3)}</View>
        <View class={col()}>{list("exclusions", "不适用情况", 3)}</View>
      </View>
      <View class={pair()}>
        <View class={col()}>{list("tags", "标签", 2)}</View>
        <View class={col()}>{list("aliases", "同义表达", 2)}</View>
      </View>
      {entry(
        "context",
        "必要前情与后果",
        () => r().context,
        (context) => f.change({ context }),
        12000,
        3,
      )}
      {entry(
        "content",
        "完整样本",
        () => r().content,
        (content) => f.change({ content }),
        100000,
        10,
        "保留完整场景。仅链接材料不存原文",
        () => src().rights === "link_only",
      )}
      {entry(
        "explanation",
        "方法说明与依据",
        () => r().explanation,
        (explanation) => f.change({ explanation }),
        12000,
        4,
        "区分观察、人工判断与尚未验证的假设",
      )}
      <View class="rounded-lg p-3 gap-3 border border-[#9c886955]">
        <Text class={"font-bold " + ink}>来源与使用范围</Text>
        <View class={pair()}>
          <View class={col()}>{source("title", "出处", 300)}</View>
          <View class={col()}>
            {source("url", "来源链接", 2000, 1, "https://")}
          </View>
        </View>
        <View class={pair()}>
          <View class={col()}>
            {source("locator", "原文位置", 1000, 1, "章节、场景起止或段落")}
          </View>
          <View class={col()}>{source("version", "来源版本", 200)}</View>
        </View>
        <View class={pair()}>
          <View class={col()}>{source("date", "来源日期", 80)}</View>
          <View class={col()}>
            {choice(
              "rights",
              "材料使用方式",
              () => rightsLabels,
              () => src().rights,
              (rights) => f.source({ rights }),
            )}
          </View>
        </View>
        {source("rightsNote", "使用范围说明", 2000, 2)}
      </View>
      <View class={wrap}>
        <Action
          compact
          label={selected() ? "保存为新版本" : "保存资源"}
          tone="primary"
          disabled={!m.writable()}
          run={f.save}
        />
        <Action compact label="关闭" disabled={m.busy()} run={f.close} />
        {selected() && m.allowed(selected()!) ? (
          <Action
            compact
            label={referenced() ? "取消本轮引用" : "引用到本轮"}
            selected={referenced()}
            disabled={blocked()}
            run={() => ctx.choose(m.projection(selected()!))}
          />
        ) : null}
      </View>
      {selected() ? (
        <View class="gap-3 border-t border-[#98835f44] pt-4">
          <Text class="text-base font-bold dark:text-white" style={font}>
            人工核对与效果验证
          </Text>
          <Text class={hint}>
            第 {current().version} 版 · {statusLabels[current().status]} ·{" "}
            {current().enabled ? "可在允许范围使用" : "已停用"}
          </Text>
          <Text class={hint}>
            {f.dirty()
              ? "有未保存的材料修改。请先保存新版本或重新载入，再记录验证结论。"
              : "改动材料后需重新人工核对和验证。"}
          </Text>
          {current().review ? (
            <Text class={ink}>
              原文核对 · {current().review!.reviewer} ·{" "}
              {current().review!.notes}
            </Text>
          ) : null}
          <View class={pair()}>
            <View class={col()}>
              {entry(
                "reviewer",
                "核对人",
                f.reviewer,
                (v) => f.reviewer.set(v),
                100,
              )}
            </View>
            <View class={col()}>
              {entry(
                "reviewNotes",
                "核对依据与结论",
                f.notes,
                (v) => f.notes.set(v),
                4000,
                1,
                "原文、解释与使用范围",
              )}
            </View>
          </View>
          <View class={wrap}>
            <Action
              compact
              label="记录人工核对"
              disabled={blocked() || !f.reviewer().trim() || !f.notes().trim()}
              run={() =>
                f.apply({
                  type: "review",
                  reviewer: f.reviewer(),
                  notes: f.notes(),
                })
              }
            />
            <Action
              compact
              label={f.expanded() ? "收起验证表单" : "记录一次人工效果验证"}
              run={() => f.expanded.set(!f.expanded())}
            />
          </View>
          {f.expanded() ? (
            <View class="gap-3 p-3 rounded-md bg-[#998e7912]">
              {entry(
                "evaluationReviewer",
                "评价人",
                () => ev().reviewer,
                (reviewer) => ev.set({ ...ev(), reviewer }),
                100,
              )}
              {entry(
                "model",
                "模型与设置",
                () => ev().model,
                (model) => ev.set({ ...ev(), model }),
                300,
              )}
              {entry(
                "task",
                "测试任务与输入",
                () => ev().task,
                (task) => ev.set({ ...ev(), task }),
                2000,
                2,
              )}
              {entry(
                "range",
                "验证支持的范围",
                () => ev().scope,
                (scope) => ev.set({ ...ev(), scope }),
                1000,
                2,
              )}
              {entry(
                "outputRefs",
                "原始输出位置（每行一项）",
                () => ev().outputRefs.join("\n"),
                (v) => ev.set({ ...ev(), outputRefs: v.split(/\r?\n/) }),
                20039,
                2,
                "盲评材料文件名或记录位置",
              )}
              {choice(
                "conclusion",
                "比较结论",
                () => conclusionLabels,
                () => ev().conclusion,
                (conclusion) => ev.set({ ...ev(), conclusion }),
              )}
              <View class={wrap}>
                <Action
                  compact
                  label={
                    (ev().hasFactIssues ? "☑ " : "☐ ") +
                    "存在尚未处理的事实问题"
                  }
                  selected={ev().hasFactIssues}
                  run={() =>
                    ev.set({ ...ev(), hasFactIssues: !ev().hasFactIssues })
                  }
                />
              </View>
              {entry(
                "notes",
                "比较理由与不足",
                () => ev().notes,
                (notes) => ev.set({ ...ev(), notes }),
                6000,
                3,
              )}
              <Action
                compact
                label="保存验证记录"
                disabled={blocked() || !current().review}
                run={f.test}
              />
            </View>
          ) : null}
          {current().evaluations.map((x) => (
            <View class="gap-1">
              <Text class={ink}>
                {x.reviewer} · {x.model} · {conclusionLabels[x.conclusion]}
              </Text>
              <Text class={hint}>
                {x.scope} · {x.notes}
              </Text>
            </View>
          ))}
          <View class={wrap}>
            <Action
              compact
              tone="primary"
              label="设为可推荐"
              disabled={blocked() || !canRecommendResource(current())}
              run={() => f.apply({ type: "recommend" })}
            />
            <Action
              compact
              label="暂不推荐"
              disabled={blocked()}
              run={() => f.apply({ type: "withhold" })}
            />
            <Action
              compact
              label={current().enabled ? "停用条目" : "启用条目"}
              disabled={blocked()}
              run={() => f.apply({ type: "enable" })}
            />
          </View>
          {versions().length ? (
            <Action
              compact
              label={
                f.history()
                  ? "收起历史版本"
                  : "历史版本（" + versions().length + "）"
              }
              run={() => f.history.set(!f.history())}
            />
          ) : null}
          {f.history()
            ? versions().reverse().map((row) => (
                <View class="gap-1">
                  <Text class={"font-bold " + ink}>
                    第 {row.version} 版 · {statusLabels[row.status]}
                  </Text>
                  <Text class={hint}>{row.problem}</Text>
                  <Text class={ink}>{row.content || row.explanation}</Text>
                </View>
              ))
            : null}
        </View>
      ) : null}
      </View>
      )}
    </View>
  );
}
