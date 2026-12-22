import { signal, Text, View } from "nsh";
import { Action } from "../ui/Action";
import {
  headingNames,
  headingStyles,
  type HeadingStyle,
} from "../core/attachments";
import type { Attachments, ReparseReview } from "../state/attachments";
import { AttachmentReview } from "./AttachmentReview";

const row = "flex-row flex-wrap items-center gap-1.5";
const minor = "text-xs text-[#716459] dark:text-[#d4c9bb]";
const main = "text-sm text-[#463a32] dark:text-[#f3ece4]";
const card = "gap-2 p-2.5 rounded-lg bg-[#99876812] border border-[#92775830]";
function Styles(p: {
  current: HeadingStyle;
  change: (value: HeadingStyle) => void;
  disabled: boolean;
}) {
  return (
    <View class={row}>
      {headingStyles.map((style) => (
        <Action
          compact
          selected={p.current === style}
          label={headingNames[style]}
          disabled={p.disabled}
          run={() => p.change(style)}
        />
      ))}
    </View>
  );
}
function Directory(p: { rows: { title: string; body: string }[] }) {
  const offset = signal(0);
  const at = () => (offset() < p.rows.length ? offset() : 0);
  return (
    <View class="gap-1">
      {p.rows.slice(at(), at() + 5).map((chapter, i) => (
        <View class="flex-row gap-2 items-center">
          <Text class={minor}>{at() + i + 1}.</Text>
          <Text class={"flex-1 line-clamp-1 " + main}>{chapter.title}</Text>
          <Text class={minor}>{chapter.body.replace(/\s/g, "").length} 字</Text>
        </View>
      ))}
      {p.rows.length > 5 ? (
        <View class={row}>
          <Action
            compact
            label="上一页目录"
            disabled={!at()}
            run={() => offset.set(at() - 5)}
          />
          <Text class={minor}>
            {at() + 1}–{Math.min(at() + 5, p.rows.length)} / {p.rows.length}
          </Text>
          <Action
            compact
            label="下一页目录"
            disabled={at() + 5 >= p.rows.length}
            run={() => offset.set(at() + 5)}
          />
        </View>
      ) : null}
    </View>
  );
}
export function SaveAttachment(p: {
  files: Attachments;
  file: string;
  revision: number;
  disabled?: boolean;
}) {
  const m = p.files;
  const item = () =>
    m.list().find((x) => x.id === p.file && x.revision === p.revision);
  const saved = () => m.saved(p.file, p.revision);
  const failure = signal("");
  return item() ? (
    <View class="gap-1">
      <Action
        compact
        tone="primary"
        label={
          m.publishing() === p.file
            ? "正在保存…"
            : saved()
              ? "已保存到拆书工作台"
              : "保存到拆书工作台"
        }
        disabled={p.disabled || saved() || m.locked()}
        run={async () => {
          failure.set("");
          try {
            await m.publish(p.file, p.revision);
          } catch (e) {
            failure.set(e instanceof Error ? e.message : "未能保存到工作台");
          }
        }}
      />
      {failure() && !m.error() ? <Text class={minor}>{failure()}</Text> : null}
    </View>
  ) : null;
}
export function AgentAttachments(p: {
  files: Attachments;
  context: () => string;
  other: () => string[];
  switchTo: (thread: string) => void;
  ready: () => boolean;
  registered: () => void;
  invalidate: () => void;
}) {
  const m = p.files;
  const expanded = signal(""),
    details = signal(""),
    deleting = signal("");
  const reviewing = signal<ReparseReview | null>(null);
  const failure = signal("");
  const open = () => expanded() === p.context();
  const disabled = () => !p.ready() || m.locked();
  const error = () => m.error() || failure();
  const close = () => {
    details.set("");
    deleting.set("");
    reviewing.set(null);
    failure.set("");
  };
  const toggle = () => {
    close();
    expanded.set(open() ? "" : p.context());
  };
  function reparse(id: string, style: HeadingStyle) {
    close();
    details.set(id);
    try {
      reviewing.set(m.prepare({ attachmentId: id, headingStyle: style }));
    } catch {
      failure.set("没有识别到可用章节，请选择其他分章方式");
    }
  }
  async function accept() {
    const value = reviewing();
    if (!value || disabled()) return;
    p.invalidate();
    try {
      await m.apply(value, () => reviewing() === value && open() && p.ready());
      close();
      details.set(value.id);
    } catch {
      failure.set("目录更新未完成，请重新核对附件");
      reviewing.set(null);
    }
  }
  return (
    <>
      {m.pending() ? (
        <View class={card}>
          <Text class={"font-bold " + main}>
            {m.pending()!.view.filename} · {m.pending()!.view.chapterCount} 章 ·{" "}
            {m.pending()!.chars} 字
          </Text>
          <Styles
            current={m.pending()!.view.headingStyle}
            change={m.style}
            disabled={disabled()}
          />
          <Directory rows={m.pending()!.book.chapters} />
          {m.pending()!.view.notes.map((note) => (
            <Text class={minor}>{note}</Text>
          ))}
          <Text class={minor}>
            原文留在本机。首次确认发送新附件时同步保存到拆书工作台。工具对话只附带编号、书名和文件名，读取原文需另行确认。
          </Text>
          <View class={row}>
            <Action
              compact
              label="登记至本会话"
              tone="primary"
              disabled={disabled()}
              run={async () => {
                if (await m.register()) {
                  close();
                  expanded.set("");
                  p.registered();
                }
              }}
            />
            <Action
              compact
              label="移除待登记附件"
              disabled={m.locked()}
              run={m.discard}
            />
          </View>
        </View>
      ) : null}
      {m.list().length || p.other().length ? (
        <View class={row}>
          <Action
            compact
            label={"会话附件 · " + m.list().length}
            selected={open()}
            run={toggle}
          />
          {m.chosen() ? (
            <Text class={"flex-1 line-clamp-1 " + main}>
              已引用 · {m.view(m.chosen()!).filename}
            </Text>
          ) : (
            <Text class={minor}>未引用附件</Text>
          )}
          {m.chosen() ? (
            <Action
              compact
              label="取消引用附件"
              disabled={disabled()}
              run={() => m.select()}
            />
          ) : null}
        </View>
      ) : null}
      {m.pendingPublication() ? (
        <Text class={minor}>确认发送后将保存到拆书工作台</Text>
      ) : null}
      {open() && (m.list().length || p.other().length) ? (
        <View class="gap-2">
          {m.list().map((item) => (
            <View class={card}>
              <Text class={"font-bold " + main}>
                {item.filename} · {item.chapterCount} 章
              </Text>
              <Text class={minor}>
                {headingNames[item.headingStyle]} · 第 {item.revision} 版
              </Text>
              <View class={row}>
                <Action
                  compact
                  label={details() === item.id ? "收起目录" : "核对目录"}
                  run={() => {
                    const show = details() !== item.id;
                    close();
                    if (show) details.set(item.id);
                  }}
                />
                {m.chosen() !== item.id ? (
                  <Action
                    compact
                    label="引用此附件"
                    disabled={disabled()}
                    run={() => {
                      m.select(item.id);
                      p.registered();
                    }}
                  />
                ) : null}
                <SaveAttachment
                  files={m}
                  file={item.id}
                  revision={item.revision}
                  disabled={disabled()}
                />
                <Action
                  compact
                  label="删除附件"
                  tone="danger"
                  disabled={disabled()}
                  run={() => {
                    close();
                    deleting.set(item.id);
                  }}
                />
              </View>
              {details() === item.id ? (
                <View class="gap-2">
                  <Directory rows={m.book(item.id).chapters} />
                  {item.notes.map((note) => (
                    <Text class={minor}>{note}</Text>
                  ))}
                  <Text class={minor}>重新识别目录</Text>
                  <Styles
                    current={item.headingStyle}
                    change={(style) => reparse(item.id, style)}
                    disabled={disabled()}
                  />
                  {reviewing()?.id === item.id ? (
                    <AttachmentReview
                      review={reviewing()!}
                      disabled={disabled()}
                      accept={accept}
                      cancel={() => reviewing.set(null)}
                    />
                  ) : null}
                </View>
              ) : null}
              {deleting() === item.id ? (
                <View class="gap-2">
                  <Text class={main}>
                    删除本机会话附件《{item.title}
                    》及所存原文？已有分析、已保存的工作台项目及原文件不受影响。
                  </Text>
                  <View class={row}>
                    <Action
                      compact
                      label="确认删除附件"
                      tone="destructive"
                      disabled={disabled()}
                      run={async () => {
                        if (await m.remove(item.id)) close();
                      }}
                    />
                    <Action compact label="保留附件" run={close} />
                  </View>
                </View>
              ) : null}
            </View>
          ))}
          {p.other().map((id) => (
            <Action
              compact
              label={"继续未发送的会话 · " + id}
              disabled={disabled()}
              run={() => {
                close();
                expanded.set("");
                p.switchTo(id);
              }}
            />
          ))}
        </View>
      ) : null}
      {m.loading() || m.locked() ? (
        <Text class={minor}>正在处理本机会话附件…</Text>
      ) : null}
      {error() ? (
        <View class={row}>
          <Text class="text-sm text-[#9a3a29] dark:text-[#ffc594]">
            {error()}
          </Text>
          <Action
            compact
            label="重新载入附件"
            disabled={disabled()}
            run={() => {
              failure.set("");
              m.retry();
            }}
          />
        </View>
      ) : null}
    </>
  );
}
