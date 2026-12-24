import { codeOnly } from "../core/modelProfiles";
import { AgentModelPicker } from "./AgentModelPicker";
import { providerConnections, refreshProviders } from "../state/modelManager";
import { interfaceFont } from "../ui/typography";
import { mentionEditing } from "./AgentMentionEditing";
import { AgentMenu, AgentSelections, MentionMarks } from "./AgentMenu";
import { AgentAttachments } from "./AgentAttachments";
import { Context } from "./Context";
import {
  computed, cleanup, effect, keymap, type ViewRef, signal, Scroll, Text, View, windowSize, type JSX,
} from "nsh";
import { Button, Input, Tooltip } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action, dark, feedback } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";
import { themes } from "../core/skin";
import { bookLabel } from "../core/identity";

type Props = {
  app: ApplicationState;
  files: () => void;
  studying: boolean;
  welcome: boolean;
  children: JSX.Element;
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
  const theme = () => themes[dark() ? "dark" : app.desk.prefs().paperTone];
  const editing = mentionEditing(m);
  const small = () => p.split || windowSize().width < 630;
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
  let modelAnchor: ViewRef | undefined;
  let container: ViewRef | undefined;
  const anchor = signal<{left: number; bottom: number; width: number; height: number} | null>(null);
  const refreshing = signal(false);
  const controller = new AbortController();
  cleanup(() => controller.abort());
  async function refresh() {
    if (refreshing()) return;
    if (!providerConnections(app).some((code) => app.remote.connectionKey(code, false))) {
      app.toast.show("agentModels", "请先到模型管理保存供应商密钥", "warning");
      return;
    }
    refreshing.set(true);
    try {
      const failed = await refreshProviders(app, controller.signal);
      if (!controller.signal.aborted)
        app.toast.show("agentModels", failed ? "部分供应商拉取失败，已保留上次的模型列表" : "模型列表已刷新", failed ? "warning" : "success");
    } finally {
      refreshing.set(false);
    }
  }
  effect(() => {
    if (popup() !== "model" || !container || !modelAnchor) return;
    windowSize();
    let live = true;
    const unbind = keymap.bind("escape", () => popup.set(""), { when: "always", overFocused: true });
    void Promise.all([container.measure(), modelAnchor.measure()]).then(([root, field]) => {
      if (!live || !root || !field) return;
      const y = field.pagePosition.y - root.pagePosition.y;
      anchor.set({
        left: field.pagePosition.x - root.pagePosition.x,
        width: field.bounds.size.width,
        bottom: root.bounds.size.height - y + 4,
        height: Math.min(312, Math.max(48, y - 20)),
      });
    });
    return () => { live = false; unbind(); anchor.set(null); };
  });
  const modelWidth = () => (small() ? 140 : 176);
  const typingModel = signal(false);
  const selectedCode = () => chat.saved() || model();
  const profile = () => app.models.profiles.find(selectedCode());
  const showName = computed<boolean>(
    () => !!chat.saved() || (!typingModel() && !!profile()),
  );
  function chooseModel(code: string) {
    m.cancel();
    if (chat.saved()) {
      void chat.save(!code, code).then((ok) => {
        if (!ok) app.toast.show("agentModel", "切换模型失败，请重试", "warning");
      });
    } else model.set(code);
    popup.set("");
  }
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
  const icon = (name: IconName, label: string, run: () => void) => (
    <Button
      class={"p-2 rounded hover:bg-[#88775b1c]" + feedback}
      accessibilityLabel={label}
      tooltip={
        <Tooltip
          placement="top"
          delay={260}
          class="rounded-md bg-[#35332f] px-2.5 py-1.5"
        >
          <Text class="text-xs text-white">{label}</Text>
        </Tooltip>
      }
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
    <View class="flex-1" ref={(r) => { container = r; }}>
      {p.children}
      {p.welcome ? (
        <Scroll class="flex-1">
          <View class="px-4 py-5 gap-3">
            {!hasFiles() && windowSize().height >= 530 ? (
              <View
                class="items-center gap-2 pb-4"
                style={{
                  paddingTop: Math.max(18, windowSize().height * 0.36 - 105),
                }}
              >
                <Text
                  class={"font-bold " + ink}
                  style={{ ...font, fontSize: small() ? 25 : 30 }}
                >
                  今天，想写点什么？
                </Text>
                <Text class={caption} style={{ ...font, fontSize: 16 }}>
                  {owner()}
                </Text>
              </View>
            ) : null}
            {!m.question() && !hasFiles() ? (
              <View
                class={
                  "flex-row flex-wrap justify-center " +
                  (p.split ? "gap-2" : "gap-3")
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
                    style={
                      p.split ? { width: "45%", justifyContent: "center" } : {}
                    }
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
        </Scroll>
      ) : null}
      <Scroll style={{ maxHeight: Math.max(116, windowSize().height * 0.42) }}>
        <View
          class="self-center w-full pt-2 pb-3.5"
          style={{ maxWidth: 920, paddingHorizontal: p.split ? 14 : 20 }}
        >
          <View
            class="gap-2 rounded-2xl border border-[#947d604d] p-3.5 shadow-sm"
            style={{
              backgroundColor: theme().surface,
              borderColor: theme().inputBorder,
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
            <AgentMenu
              app={app}
              caret={editing.caret()}
              place={editing.place}
            />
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
                testID="agentModelAnchor"
                ref={(r) => {
                  modelAnchor = r;
                }}
                class="rounded-lg border border-[#947d604a] gap-1 flex-row items-center px-1 h-9"
                style={{ width: modelWidth() }}
              >
                {icon("sliders", "选择模型", () => toggle("model"))}
                {showName() ? (
                  <Button
                    class="flex-1"
                    tooltip={<Tooltip>{codeOnly(selectedCode())}</Tooltip>}
                    onPress={() => toggle("model")}
                  >
                    <Text class={"line-clamp-1 text-xs " + ink}>
                      {codeOnly(selectedCode())}
                    </Text>
                  </Button>
                ) : (
                  <Input
                    testID="agentModel"
                    onFocus={() => typingModel.set(true)}
                    onBlur={() => typingModel.set(false)}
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
              {icon("eye", "预览对话输入", () => m.prepare("写作对话"))}
              {m.agent.hasPi
                ? icon("wand", "预览本书工具对话", () => m.previewTools())
                : null}
              {!app.queue.next() && !app.queue.batch.planning()
                ? icon("clipboardList", "制定连写计划", () => app.queue.plan())
                : null}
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
                    style={{ backgroundColor: theme().accent }}
                    class={
                      "rounded-[9px] hover:opacity-90 items-center justify-center " +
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
                  style={{ backgroundColor: theme().accent }}
                  class={
                    "px-3 h-8 rounded-md hover:opacity-90 items-center justify-center" +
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
                    "w-9 h-9 rounded-lg items-center justify-center" + feedback
                  }
                  style={{
                    backgroundColor:
                      theme().accent + (m.question().trim() ? "ff" : "88"),
                  }}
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
            {popup() === "more" ? <Context app={app} /> : null}
          </View>
        </View>
      </Scroll>
      {popup() === "model" && anchor() ? (
        <View class="absolute inset-0">
          <Button class="absolute inset-0" accessibilityLabel="关闭模型列表" onPress={() => popup.set("")} />
          <AgentModelPicker
            app={app}
            anchor={anchor()!}
            selected={selectedCode}
            choose={chooseModel}
            refresh={refresh}
            refreshing={refreshing}
          />
        </View>
      ) : null}
    </View>
  );
}
