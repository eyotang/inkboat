import { interfaceFont } from "../ui/typography";
import { mentionEditing } from "./AgentMentionEditing";
import { AgentMenu, AgentSelections, MentionMarks } from "./AgentMenu";
import { AgentAttachments } from "./AgentAttachments";
import { Context } from "./Context";
import { signal, Text, View, windowSize } from "nsh";
import { Button, Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action, dark, feedback } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";
import { themes } from "../core/skin";
import { bookLabel } from "../core/identity";

type Props = {
  app: ApplicationState;
  files: () => void;
  studying: boolean;
  split: boolean;
};
const starters = [
  ["prompt", "开一本新书", "帮我构思一本新作品，先和我确定题材与创作方向。"],
  ["write", "续写与修改", "读取当前作品的目录和资料，帮我起草或修改指定章节。"],
  [
    "openBook",
    "拆解参考书",
    "我想拆解一本参考书，请引导我上传文件并确认拆书范围。",
  ],
  ["trend", "查看榜单", "查看已有榜单快照，说明数据日期，并帮我分析创作方向。"],
] as const;
const ink = "text-[#332c26] dark:text-[#f2eee7]";
const caption = "text-[#6b6156] dark:text-[#cec6bc]";
const font = { fontFamily: interfaceFont };
const tint = () => (dark() ? "#d6cdbf" : "#5e534b");
const line = "rounded-lg border border-[#947d604a] gap-2 flex-row items-center";
export function AgentComposer(p: Props) {
  const { app } = p,
    m = app.studio,
    chat = app.models.scenes.chat,
    model = app.assistant.model;
  const editing = mentionEditing(m);
  const contentHeight = signal(0);
  const fieldHeight = () =>
    m.context.mentions.picks().length && m.question().includes("\n")
      ? small()
        ? 134
        : 105
      : small()
        ? 62
        : 56;
  const popup = signal<"" | "book" | "model" | "more">("");
  const attachments = m.attachments;
  const otherAttachments = () =>
    app.session
      .b()
      .attachmentScopes?.filter(
        (s) =>
          s.thread !== m.threadId() &&
          !app.session.b().runs.some((r) => r.turn?.thread === s.thread),
      )
      .map((s) => s.thread) ?? [];
  const hasFiles = () =>
    !!(
      attachments.pending() ||
      attachments.list().length ||
      attachments.error() ||
      attachments.locked() ||
      attachments.loading() ||
      otherAttachments().length
    );
  const attach = () => {
    popup.set("");
    void attachments.pick();
  };
  const pending = signal<ReturnType<typeof app.session.b> | null>(null);
  const welcome = () =>
    !m.history().length &&
    !m.message() &&
    !m.preview() &&
    !m.agent.preview() &&
    !app.queue.next() &&
    !app.queue.batch.planning() &&
    !p.studying;
  const owner = () => bookLabel(app.session.data(), app.session.b());
  const toggle = (key: "book" | "model" | "more") => {
    pending.set(null);
    popup.set(popup() === key ? "" : key);
  };
  function change(s: string) {
    editing.changed(s);
    m.context.mentions.sync(s);
    m.question.set(s);
    m.cancel();
  }
  function applyBook(book: ReturnType<typeof app.session.b>) {
    if (m.busy()) return;
    if (
      book !== app.session.b() &&
      (m.question() || m.context.file()) &&
      pending() !== book
    ) {
      pending.set(book);
      return;
    }
    pending.set(null);
    popup.set("");
    m.chooseOwner(book);
  }
  const small = () => p.split || windowSize().width < 630;
  const icon = (name: IconName, label: string, run: () => void) => (
    <Button
      class={"p-2 rounded hover:bg-[#88775b1c]" + feedback}
      accessibilityLabel={label}
      onPress={run}
    >
      <Glyph name={name} size={16} color={tint()} />
    </Button>
  );
  const preview = () => {
    popup.set("");
    m.previewTools(m.agent.hasPi);
  };
  return (
    <View class="gap-4">
      {welcome() && !hasFiles() && windowSize().height >= 530 ? (
        <View
          class="items-center gap-4 pb-4"
          style={{ paddingTop: Math.max(18, windowSize().height * 0.5 - 155) }}
        >
          <Text
            class={"font-bold " + ink}
            style={{ ...font, fontSize: small() ? 25 : 30 }}
          >
            今天，想写点什么？
          </Text>
          <Text class={caption} style={{ ...font, fontSize: 16 }}>
            从一个想法开始，也可以继续你的作品。
          </Text>
        </View>
      ) : null}
      <View
        class="gap-2 rounded-2xl border border-[#947d604d] p-3.5 shadow-sm"
        style={{
          backgroundColor:
            themes[dark() ? "dark" : app.desk.prefs().paperTone].surface,
        }}
      >
        <AgentSelections app={app} armed={editing.armed()} />
        <AgentAttachments
          files={attachments}
          context={() =>
            [
              app.session.b().resourceScopeId,
              app.session.b().localBookId,
              m.threadId(),
            ].join("/")
          }
          other={otherAttachments}
          switchTo={m.select}
          ready={() =>
            !m.busy() && app.session.ready() && !app.session.failed()
          }
          invalidate={m.cancel}
          registered={() => {
            if (!m.question().trim())
              change("请检查这本书的目录，并和我确认拆书范围。");
          }}
        />
        <View class="relative overflow-hidden">
          <Input
            onContentSizeChange={(e) => contentHeight.set(e.size.height)}
            testID="studioQuestion"
            multiline
            placeholder="描述你的想法，或告诉 Agent 要处理哪一章…"
            ref={editing.attach}
            onFocus={() => editing.focus(true)}
            onBlur={() => editing.focus(false)}
            onCompositionChange={(e) => editing.compose(e.composing)}
            onSelectionChange={(e) => editing.select(e.start, e.end)}
            class={"text-base " + ink}
            style={{
              ...font,
              lineHeight: 25,
              height: fieldHeight(),
              placeholderColor: tint(),
            }}
            value={m.question()}
            onChange={(e) => change(e.value)}
          />
          {m.context.mentions.picks().length &&
          contentHeight() <= fieldHeight() &&
          !editing.composing() ? (
            <MentionMarks app={app} armed={editing.armed()} />
          ) : null}
        </View>
        <AgentMenu app={app} caret={editing.caret()} place={editing.place} />
        <View class="flex-row items-center flex-wrap gap-1.5">
          {icon("upload", "添加参考书附件", attach)}
          {icon(
            "importFile",
            p.studying ? "收起拆书与文件" : "展开拆书与文件",
            p.files,
          )}
          <Button
            class={line + " px-2 h-9 hover:bg-[#88775b13]" + feedback}
            accessibilityLabel="选择作品"
            selected={popup() === "book"}
            onPress={() => toggle("book")}
            style={{ width: p.split ? 116 : small() ? 126 : 158 }}
          >
            <Glyph name="openBook" size={15} color={tint()} />
            <Text style={font} class={"text-sm flex-1 line-clamp-1 " + ink}>
              {owner()}
            </Text>
            <Glyph name="down" size={11} color={tint()} />
          </Button>
          <View
            class={line + " px-1 h-9"}
            style={{ width: small() ? 140 : 176 }}
          >
            {icon("sliders", "选择模型", () => toggle("model"))}
            {chat.saved() ? (
              <Button class="flex-1" onPress={() => toggle("model")}>
                <Text class={"line-clamp-1 text-sm " + ink}>
                  {chat.saved()}
                </Text>
              </Button>
            ) : (
              <Input
                testID="agentModel"
                class={"flex-1 text-sm " + ink}
                style={{ ...font, placeholderColor: tint() }}
                placeholder="选择模型"
                value={model()}
                onChange={(e) => {
                  model.set(e.value);
                  m.cancel();
                }}
              />
            )}
            <Button
              class="p-1"
              accessibilityLabel="切换对话模型"
              onPress={() => toggle("model")}
            >
              <Glyph name="down" size={12} color={tint()} />
            </Button>
          </View>
          <View class="flex-1" />
          {icon("ellipsis", "更多写作操作", () => toggle("more"))}
          {m.agent.preview() && m.busy() ? (
            <View class="flex-row gap-3 items-center">
              {!p.split && windowSize().width > 600 ? (
                <Text class={"text-xs " + caption} role="status">
                  执行中
                </Text>
              ) : null}
              <Button
                testID="pauseAgentWork"
                accessibilityLabel="停止当前工作"
                class={
                  "rounded-[9px] bg-[#81372b] hover:bg-[#65251f] items-center justify-center " +
                  (windowSize().width <= 600 ? "w-8 h-8" : "w-9 h-9") +
                  feedback
                }
                onPress={() => {
                  popup.set("");
                  m.agent.pauseWork();
                }}
              >
                <View class="w-3 h-3 rounded-sm bg-white" />
              </Button>
            </View>
          ) : m.agent.canResume() ? (
            <Button
              testID="resumeAgentWork"
              accessibilityLabel="继续刚才暂停的工作"
              class={
                "px-3 h-8 rounded-md bg-[#7a3028] hover:bg-[#62241e] items-center justify-center" +
                feedback
              }
              onPress={() => {
                popup.set("");
                void m.agent.resumeWork();
              }}
            >
              <Text class="text-sm font-bold text-white">继续</Text>
            </Button>
          ) : (
            <Button
              selected={!!m.question().trim()}
              onPress={preview}
              accessibilityLabel={
                m.agent.hasPi ? "Pi 写作" : "预览本书工具对话"
              }
              class={
                "w-9 h-9 rounded-lg items-center justify-center " +
                (m.question().trim() ? "bg-[#81372b]" : "bg-[#bf9a90]") +
                feedback
              }
            >
              <Text class="text-white font-bold text-xl">↑</Text>
            </Button>
          )}
        </View>
        {popup() === "book" ? (
          <View class="gap-2 pt-2">
            {pending() ? (
              <View class="gap-2">
                <Text class={ink}>
                  切换到《{bookLabel(app.session.data(), pending()!)}
                  》会清除本轮输入和引用。
                </Text>
                <Action
                  label="确认切换作品"
                  run={() => applyBook(pending()!)}
                />
                <Action label="取消切换" run={() => pending.set(null)} />
              </View>
            ) : (
              app.session
                .data()
                .books.map((b) => (
                  <Action
                    compact
                    label={bookLabel(app.session.data(), b)}
                    selected={b === app.session.b()}
                    disabled={m.busy()}
                    run={() => applyBook(b)}
                  />
                ))
            )}
          </View>
        ) : null}
        {popup() === "model" ? (
          <View class="gap-2">
            <Text class={"text-sm " + caption}>
              选择已启用的模型，或直接填写本机模型名。对话专用模型优先。
            </Text>
            {chat.saved() ? (
              <Action
                label="改用当前通用模型"
                run={() => {
                  m.cancel();
                  void chat.save(true);
                }}
              />
            ) : null}
            {app.models.profiles
              .list()
              .filter((row) => row.enabled)
              .map((row) => (
                <Action
                  label={row.name + " · " + row.code}
                  run={() => {
                    m.cancel();
                    if (chat.saved()) void chat.save(false, row.code);
                    else model.set(row.code);
                    popup.set("");
                  }}
                />
              ))}
            <Action label="读取本机可用模型" run={() => app.models.refresh()} />
            <Text class={caption}>
              {app.models.message() || chat.message()}
            </Text>
            {app.models.rows().map((code) => (
              <Action
                label={code}
                run={() => {
                  m.cancel();
                  if (chat.saved()) void chat.save(false, code);
                  else model.set(code);
                  popup.set("");
                }}
              />
            ))}
          </View>
        ) : null}
        {popup() === "more" ? <Context app={app} /> : null}
        {popup() === "more" || m.question() || chat.resolve() ? (
          <View class="flex-row flex-wrap gap-2">
            <Action
              compact
              label="预览对话输入"
              run={() => m.prepare("写作对话")}
            />
            <Action compact label="预览本书工具对话" run={m.previewTools} />
            {m.agent.hasPi ? (
              <Action compact label="Pi 写作" tone="primary" run={preview} />
            ) : null}
            {!app.queue.next() && !app.queue.batch.planning() ? (
              <Action
                compact
                label="制定连写计划"
                run={() => app.queue.plan()}
              />
            ) : null}
          </View>
        ) : null}
      </View>
      {welcome() && !m.question() && !hasFiles() ? (
        <View
          class={
            "flex-row flex-wrap justify-center " + (p.split ? "gap-2" : "gap-3")
          }
        >
          {starters.map(([glyph, label, example]) => (
            <Button
              class={
                line +
                (p.split ? " h-10 px-3" : " h-11 px-4") +
                " hover:bg-[#917f6312]" +
                feedback
              }
              style={p.split ? { width: "45%", justifyContent: "center" } : {}}
              onPress={() => {
                if (label === "拆解参考书") {
                  attach();
                  return;
                }
                const skill = m.context.skills
                  .builtins()
                  .find(
                    (row) =>
                      row.command ===
                      (label === "开一本新书"
                        ? "book-creation"
                        : label === "续写与修改"
                          ? "novel-writing"
                          : ""),
                  );
                if (skill && !m.context.skills.active())
                  m.context.skills.choose(skill);
                change(example);
              }}
            >
              <Glyph name={glyph} size={15} color={tint()} />
              <Text class={"text-sm " + ink} style={font}>
                {label}
              </Text>
            </Button>
          ))}
        </View>
      ) : null}
    </View>
  );
}
