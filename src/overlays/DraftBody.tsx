import { chapterDraftLimit, insertedPassage } from "../core/revisionFormat.ts";
import { Text, View, signal, type Signal } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import { draftRef } from "../core/drafts";
import { count } from "../core/library";
import type { Run } from "../core/writing";
import type { ApplicationState } from "../state/application";

export function DraftBody(p: {
  app: ApplicationState;
  run: Run;
  available: () => boolean;
  editing: Signal<boolean>;
  checking: Signal<boolean>;
}) {
  const { app, run, editing } = p;
  const studio = app.studio;
  const ref = draftRef(app.session.b(), run)!;
  const previous = run.turn?.draftEdit?.previous;
  const text = signal(run.output);
  const error = signal("");
  const compare = signal(false);
  const range = run.revision?.range;
  const original = () => studio.agent.revisions.target(run)?.body ?? "";
  const max = () =>
    range
      ? Math.max(
          0,
          chapterDraftLimit - (original().length - (range.end - range.start)),
        )
      : chapterDraftLimit;
  const candidate = () =>
    range
      ? original().slice(0, range.start) + text() + original().slice(range.end)
      : text();
  const canEdit = () =>
    p.available() &&
    app.session.ready() &&
    !app.session.failed() &&
    !studio.busy() &&
    !studio.agent.preview() &&
    !studio.preview();
  function save() {
    if (!canEdit()) return;
    const message = studio.agent.revisions.editBody(
      run,
      ref.revision,
      candidate(),
    );
    error.set(message);
    if (!message) editing.set(false);
  }
  function request() {
    if (!canEdit() || studio.question()) return;
    studio.question.set(
      "请只修改未采用的候选（draftId=" +
        ref.draftId +
        "，revision=" +
        ref.revision +
        "），保留标题。修改要求如下\n",
    );
  }
  return (
    <View class="gap-2">
      <Text class="text-xs text-[#6e6459] dark:text-[#d8d0c4]">
        第 {ref.revision + 1} 稿 · {ref.draftId}
      </Text>
      {editing() ? (
        <View class="gap-2">
          <Input
            multiline
            testID="candidateBody"
            class="h-48 rounded-lg border border-[#90725455] px-3 py-2 bg-[#fffdfa] dark:bg-[#292622] dark:text-white"
            value={text()}
            maxLength={max()}
            onChange={(e) => text.set(e.value)}
          />
          <Text class="text-xs text-[#6e6459] dark:text-[#d8d0c4]">
            {range ? "仅编辑选段 · " : ""}
            {count(text())} 字 · 仅更新这份候选，确认采用后才写入作品。
          </Text>
          {error() ? (
            <Text class="text-[#a43520] dark:text-[#ffaf90]">{error()}</Text>
          ) : null}
          <View class="flex-row flex-wrap gap-2">
            <Action
              compact
              label="保存候选修改"
              tone="primary"
              disabled={!canEdit()}
              run={save}
            />
            <Action compact label="取消修改" run={() => editing.set(false)} />
          </View>
        </View>
      ) : (
        <Text class="text-[#40352c] dark:text-[#fff5e8]">{run.output}</Text>
      )}
      <View class="flex-row flex-wrap gap-2">
        {previous ? (
          <Action
            compact
            label={compare() ? "收起上版" : "对照上版候选"}
            selected={compare()}
            run={() => compare.set(!compare())}
          />
        ) : null}
        {!editing() && canEdit() ? (
          <View class="flex-row flex-wrap gap-2">
            <Action
              compact
              label="编辑候选正文"
              run={() => {
                p.checking.set(false);
                text.set(
                  range
                    ? (insertedPassage(original(), run.output, range) ?? "")
                    : run.output,
                );
                error.set("");
                editing.set(true);
              }}
            />
            {!studio.question() ? (
              <Action compact label="请助手修改候选" run={request} />
            ) : null}
          </View>
        ) : null}
      </View>
      {previous && compare() ? (
        <View class="gap-1 rounded-md p-3 bg-[#90725414]">
          <Text class="font-bold text-sm dark:text-white">
            第 {ref.revision} 稿 · {count(previous)} 字
          </Text>
          <Text class="text-[#594b3e] dark:text-[#e2d8cc]">{previous}</Text>
        </View>
      ) : null}
    </View>
  );
}
