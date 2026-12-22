import { View, Text, signal } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
import type { Run } from "../core/writing";
import {
  creationPreview,
  creationSummary,
  parseCreationDraft,
  type CreationDraft,
} from "../core/creationDraft";
import { bookLabel } from "../core/identity";
const ink = "text-sm text-[#392f27] dark:text-[#f3eee6]";
const hint = "text-[13px] text-[#726255] dark:text-[#d2c6b6]";
const schema = [
  ["title", "书名"],
  ["intro", "简介"],
  ["category", "分类"],
  ["tags", "标签"],
  ["platform", "目标平台"],
  ["perspective", "叙事视角"],
  ["voice", "叙述口吻"],
  ["audience", "目标读者"],
] as const;
export function AgentCreation(p: { app: ApplicationState; run: Run }) {
  const { app, run } = p,
    m = app.studio;
  const current = () => run.turn!.creation!;
  const waiting = () => !run.applied && !current().declined;
  const created = () =>
    app.session
      .data()
      .books.find((b) => b.localBookId === current().appliedBookId);
  const fields = signal({
    ...current().fields,
    tags: current().fields.tags.join("、"),
  });
  const editing = signal(false),
    edits = signal<CreationDraft | null>(null),
    review = signal<CreationDraft | null>(null),
    error = signal("");
  function check() {
    try {
      const form = fields();
      const tags =
        form.tags === current().fields.tags.join("、")
          ? current().fields.tags
          : form.tags
              .split(/[、，,\n]/)
              .map((s) => s.trim())
              .filter(Boolean);
      review.set(
        parseCreationDraft({ entity: "book", fields: { ...form, tags } }),
      );
      edits.set(review());
      editing.set(false);
      error.set("");
    } catch (e) {
      error.set(e instanceof Error ? e.message : "请核对新书资料");
    }
  }
  const button = () => m.busy() || app.session.failed() || !app.session.ready();
  function decide(accept: boolean) {
    error.set(m.decideCreation(run, accept ? review()!.fields : undefined));
    if (!error()) review.set(null);
  }
  return (
    <View class="p-4 gap-3 rounded-xl border border-[#a489634f] bg-[#fffef9] dark:bg-[#35312b]">
      <Text class="font-bold text-base text-[#3c3129] dark:text-[#f6eee3]">
        {run.applied
          ? "已采用新书 · " + current().fields.title
          : current().declined
            ? "已搁置新书 · " + current().fields.title
            : "新书候选"}
      </Text>
      {waiting() && editing()
        ? schema.map(([name, label]) => (
            <View class="gap-1">
              <Text class={hint}>{label}</Text>
              <Input
                testID={"creation-" + name}
                class={
                  "rounded-md border border-[#96785755] px-2 py-1.5 " + ink
                }
                style={{ height: name === "intro" ? 96 : 36 }}
                multiline={name === "intro"}
                placeholder={name === "tags" ? "标签用顿号分隔" : label}
                value={fields()[name]}
                onChange={(e) => {
                  fields.set({ ...fields(), [name]: e.value });
                  error.set("");
                }}
              />
            </View>
          ))
        : creationPreview(waiting() ? (edits() ?? current()) : current())
            .filter((row) => row.value)
            .map((row) => (
              <View class="flex-row gap-2">
                <Text class={hint} style={{ width: 66 }}>
                  {row.label}
                </Text>
                <Text class={"flex-1 " + ink}>{row.value}</Text>
              </View>
            ))}
      {waiting() && review() ? (
        <Text class={ink}>
          {creationSummary(review()!)}{" "}
          确认后将切换到新作品，当前对话保存在原书中。
        </Text>
      ) : null}
      {error() ? (
        <Text class="text-sm text-[#972a1c] dark:text-[#ffb79a]">
          {error()}
        </Text>
      ) : null}
      {waiting() ? (
        <View class="flex-row gap-2 flex-wrap">
          {review() ? (
            <Action
              tone="primary"
              label="确认创建并切换"
              run={() => decide(true)}
              disabled={button()}
            />
          ) : (
            <Action
              tone="primary"
              label={editing() ? "预览新书资料" : "采用新书候选"}
              run={check}
              disabled={button()}
            />
          )}
          {!editing() ? (
            <Action
              label={review() ? "返回编辑候选" : "编辑新书候选"}
              run={() => {
                review.set(null);
                editing.set(true);
                error.set("");
              }}
              disabled={button()}
            />
          ) : null}
          {review() ? (
            <Action label="取消创建" run={() => review.set(null)} />
          ) : (
            <Action
              label="搁置新书候选"
              run={() => decide(false)}
              disabled={button()}
            />
          )}
        </View>
      ) : created() ? (
        <Action
          label={"切换至《" + bookLabel(app.session.data(), created()!) + "》"}
          disabled={
            button() ||
            !!m.question() ||
            !!m.agent.jobs.items().length ||
            !!m.agent.preview() ||
            !!m.context.file()
          }
          run={() => {
            const book = created();
            if (book) m.chooseOwner(book);
          }}
        />
      ) : null}
    </View>
  );
}
