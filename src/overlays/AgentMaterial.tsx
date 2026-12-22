import { Text, View, signal } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import { approvedCards } from "../state/materials";
import type { Run } from "../core/writing";
import {
  specs,
  type MaterialDraft,
  type MaterialFields,
} from "../core/materialContract";
import {
  materialPreview,
  materialSummary,
  reviewMaterial,
} from "../core/materials";

const ink = "text-sm text-[#392f27] dark:text-[#f3eee6]";
const hint = "text-[13px] text-[#726255] dark:text-[#d2c6b6]";
const lines = [
  "summary",
  "content",
  "detail",
  "background",
  "appearance",
  "personality",
  "note",
  "cause",
  "effect",
  "goal",
  "conflict",
  "description",
];
export function AgentMaterial(p: { app: ApplicationState; run: Run }) {
  const { app, run } = p,
    m = app.studio;
  const current = () => run.turn!.material!;
  const spec = specs[current().entity];
  const waiting = () => !run.applied && !current().declined;
  const editing = signal(false),
    review = signal<MaterialDraft | null>(null),
    error = signal("");
  const form = signal<Record<string, string>>({});
  const changed = signal(false);
  const button = () => m.busy() || app.session.failed() || !app.session.ready();
  const source = () => review() ?? current();
  function edit() {
    form.set(
      Object.fromEntries(
        Object.entries(source().fields).map(([key, v]) => [
          key,
          Array.isArray(v) ? v.join("、") : String(v ?? ""),
        ]),
      ),
    );
    error.set("");
    editing.set(true);
  }
  function check() {
    try {
      const fields: MaterialFields = { ...source().fields };
      if (editing())
        for (const [key, value] of Object.entries(form())) {
          const f = spec.fields[key],
            before = fields[key];
          if (
            Array.isArray(before)
              ? before.join("、") === value
              : String(before ?? "") === value
          )
            continue;
          fields[key] =
            f.type === "strings"
              ? value
                  .split(/[、，,\n]/)
                  .map((v) => v.trim())
                  .filter(Boolean)
              : !value && f.nullable
                ? null
                : value;
        }
      const result = reviewMaterial(
        app.session.b(),
        approvedCards(app.session),
        current(),
        fields,
      );
      review.set(result.next);
      changed.set(
        JSON.stringify(result.next.fields) !== JSON.stringify(current().fields),
      );
      editing.set(false);
      error.set("");
    } catch (e) {
      error.set(e instanceof Error ? e.message : "请核对资料");
    }
  }
  function cancel() {
    review.set(null);
    editing.set(false);
    changed.set(false);
    error.set("");
  }
  function decide(save: boolean) {
    error.set(m.decideMaterial(run, save ? review()!.fields : undefined));
    if (!error()) cancel();
  }
  return (
    <View class="p-4 gap-3 rounded-xl border border-[#a489634f] bg-[#fffef9] dark:bg-[#35312b]">
      <Text class="font-bold text-base text-[#3c3129] dark:text-[#f6eee3]">
        {(run.applied
          ? "已采用"
          : current().declined
            ? "已搁置"
            : current().targetId
              ? "修改"
              : "新建") +
          spec.label +
          (waiting() ? "候选" : "") +
          " · " +
          source().title}
      </Text>
      {source().targetId ? (
        <Text class={hint}>{"原资料编号 " + source().targetId}</Text>
      ) : null}
      {editing() && waiting()
        ? Object.keys(form()).map((key) => {
            const f = spec.fields[key],
              multi = lines.includes(key);
            return (
              <View class="gap-1">
                <Text class={hint}>
                  {f.label +
                    (f.reference ? " · 已核对编号" : "") +
                    (f.type === "strings" ? " · 顿号分隔" : "")}
                </Text>
                {f.enum ? (
                  <View class="flex-row flex-wrap gap-1">
                    {f.enum.map((v, i) => (
                      <Action
                        compact
                        label={f.options![i]}
                        selected={form()[key] === String(v)}
                        run={() => form.set({ ...form(), [key]: String(v) })}
                      />
                    ))}
                  </View>
                ) : (
                  <Input
                    testID={"material-" + key}
                    class={
                      "rounded-md border border-[#96785755] px-2 py-1.5 " + ink
                    }
                    style={{ height: multi ? 96 : 36 }}
                    multiline={multi}
                    placeholder={f.label}
                    value={form()[key]}
                    onChange={(e) => {
                      form.set({ ...form(), [key]: e.value });
                      error.set("");
                    }}
                  />
                )}
              </View>
            );
          })
        : materialPreview(source()).map((row) => (
            <View class="flex-row gap-2">
              <Text class={hint} style={{ width: 84 }}>
                {row.label}
              </Text>
              <Text class={"flex-1 " + ink}>{row.value}</Text>
            </View>
          ))}
      {review() && !editing() ? (
        <Text class={hint}>
          {(changed() ? "已编辑 · " : "") + materialSummary(source())}
        </Text>
      ) : null}
      {error() ? (
        <Text class="text-sm text-[#972a1c] dark:text-[#ffb79a]">
          {error()}
        </Text>
      ) : null}
      {waiting() ? (
        <View class="flex-row flex-wrap gap-2">
          {editing() || !review() ? (
            <Action
              label={editing() ? "预览资料" : "采用资料候选"}
              tone="primary"
              run={check}
              disabled={button()}
            />
          ) : (
            <Action
              label="确认保存资料"
              tone="primary"
              run={() => decide(true)}
              disabled={button()}
            />
          )}
          {!editing() ? (
            <Action
              label={review() ? "返回编辑资料" : "编辑资料候选"}
              run={edit}
              disabled={button()}
            />
          ) : null}
          {editing() || review() ? (
            <Action label="取消修改" run={cancel} />
          ) : (
            <Action
              label="搁置资料候选"
              run={() => decide(false)}
              disabled={button()}
            />
          )}
        </View>
      ) : null}
    </View>
  );
}
