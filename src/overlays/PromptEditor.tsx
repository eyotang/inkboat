import {
  Scroll,
  View,
  Text,
  cleanup,
  keymap,
  windowSize,
  signal,
  fontScale,
  type ScrollRef,
} from "nsh";
import { Button, Dialog, Input, Tooltip } from "nsh/base";
import type { PromptScenesModel } from "../state/promptScenes";
import { original } from "../core/prompts/markdown";
import { themes } from "../core/skin";
import { Action, feedback, dark } from "../ui/Action";
import { Field } from "../ui/Field";
import { CenterTheme, centerSerif as serif } from "../settings/CenterParts";
import { Glyph, type IconName } from "../ui/Glyph";
type Props = { m: PromptScenesModel };
export const theme = (m: PromptScenesModel) =>
  themes[dark() ? "dark" : m.app.desk.prefs().paperTone];
export const note = "text-xs text-[#716759] dark:text-[#cec6bc]";
const field =
  "p-3 text-sm rounded-lg border border-[#a1927e77] focus:border-[#9d4a38] text-[#332d28] dark:text-[#efe8dd] bg-[#fffdf9] dark:bg-[#24231f]";
const shell = "m-auto rounded-xl border border-[#99867550] shadow-lg p-4 gap-3";
const width = () => Math.min(860, windowSize().width - 28);
const height = () => Math.min(780, windowSize().height - 36);
const sideBySide = () => width() >= 710;
const editorWidth = () => Math.min(860, windowSize().width * 0.92);
const stacked = () => editorWidth() < 638 * fontScale();
const tiny = () => editorWidth() < 396 * fontScale();

function EditorButton(p: {
  label: string;
  testID?: string;
  run: () => void;
  small?: boolean;
  primary?: boolean;
  disabled?: boolean;
}) {
  const c = CenterTheme();
  return (
    <Button
      testID={p.testID}
      class={
        "border rounded-md items-center justify-center hover:opacity-80 disabled:opacity-45 " +
        (p.small ? "h-7 px-2.5" : "h-[38px] px-4 min-w-[70px]") +
        feedback
      }
      style={{
        borderColor: p.primary ? c().fill : c().edge,
        backgroundColor: p.primary ? c().fill : c().control + "73",
        backgroundImage: p.primary
          ? "linear-gradient(135deg,transparent 4%,#ffffff27 22%,transparent 56%)"
          : undefined,
        boxShadow: p.primary ? "0px 3px 8px #241f1b20" : undefined,
      }}
      onPress={() => p.run()}
      disabled={p.disabled}
    >
      <Text
        class={
          (p.small ? "text-xs" : "text-sm") + (p.primary ? " font-bold" : "")
        }
        style={{ ...serif, color: p.primary ? "#ffffff" : c().muted }}
      >
        {p.label}
      </Text>
    </Button>
  );
}

function EditorTool(p: {
  id: string;
  label: string;
  icon: IconName;
  active: boolean;
  run: () => void;
}) {
  const c = CenterTheme();
  return (
    <Button
      testID={p.id}
      accessibilityLabel={p.label}
      selected={p.active}
      class={
        "rounded-md h-8 w-8 items-center justify-center hover:bg-[#92846e23]" +
        feedback
      }
      style={{ backgroundColor: p.active ? c().accent + "16" : undefined }}
      tooltip={
        <Tooltip class="px-2 py-1 rounded bg-[#37312c]">
          <Text class="text-xs text-white">{p.label}</Text>
        </Tooltip>
      }
      onPress={() => p.run()}
    >
      <Glyph
        name={p.icon}
        color={p.active ? c().accent : c().muted}
        size={14}
      />
    </Button>
  );
}

export function Variables(p: { names: string[] }) {
  const c = CenterTheme();
  return (
    <View class="flex-row items-center flex-wrap gap-1">
      <Text
        class="text-xs leading-[16.5px]"
        style={{ ...serif, color: c().muted }}
      >
        变量：
      </Text>
      {p.names.map((name) => (
        <View class="px-1 rounded" style={{ backgroundColor: c().subtle }}>
          <Text
            class="text-xs leading-[16.5px]"
            style={{ fontFamily: "Menlo", color: c().muted }}
          >
            {"{{" + name + "}}"}
          </Text>
        </View>
      ))}
      <Text
        class="text-xs leading-[16.5px] ml-1.5"
        style={{ ...serif, color: c().muted }}
      >
        程序运行时代入，请保留。
      </Text>
    </View>
  );
}

function EditorExtras(p: Props & { save: () => void; blocked: boolean }) {
  const m = p.m,
    { part } = m.selected()!,
    c = CenterTheme();
  const hint = () => ({ ...serif, color: c().muted });
  const names = part.variables ?? [];
  return (
    <View class="border-t pt-2.5 gap-2" style={{ borderColor: c().border }}>
      <View class="flex-row flex-wrap gap-2 items-center">
        {part.defaultTemperature !== undefined ? (
          <View class="flex-row items-center gap-2">
            <Text class="text-xs" style={hint()}>
              采样温度 · 0 至 2
            </Text>
            <View class="w-[72px]">
              <Field
                testID="sceneTemp"
                placeholder="温度"
                value={m.temperature()}
                change={(s) => {
                  m.clear();
                  m.temperature.set(s);
                }}
              />
            </View>
          </View>
        ) : null}
        <View class="flex-1" />
        <Text class="text-xs" style={hint()}>
          {m.dirty() ? "尚未保存" : m.app.session.status()}
        </Text>
        <Text class="text-xs" style={hint()}>
          {Array.from(m.text()).length} 字符
        </Text>
      </View>
      {names.map((name, i) => (
        <View class={tiny() ? "gap-1" : "flex-row items-center gap-2"}>
          <Text class="text-xs" style={hint()}>
            {"仅本次代入 {{" + name + "}}"}
          </Text>
          <Field
            grow={!tiny()}
            testID={"sceneVar" + i}
            placeholder={name}
            value={m.values()[name] ?? ""}
            change={(s) => {
              m.clear();
              m.values.set({ ...m.values(), [name]: s });
            }}
          />
        </View>
      ))}
      <Text class="text-xs leading-[18px]" style={hint()}>
        填入模型草稿后，在「自定义」中确认生成。本次填写的变量不会保存到提示词库。
      </Text>
      <View class="flex-row flex-wrap gap-2 items-center">
        <EditorButton
          small
          label="返回场景"
          disabled={p.blocked}
          run={m.close}
        />
        <EditorButton
          small
          label="恢复默认"
          testID="sceneResetPart"
          disabled={p.blocked || !m.writable()}
          run={m.reset}
        />
        {m.compare() ? (
          <EditorButton
            small
            label="采用默认值"
            disabled={p.blocked}
            run={() => {
              m.load(original(part));
              m.message.set(
                part.defaultTemperature === undefined
                  ? "已填入默认提示词，保存后生效"
                  : "已填入默认提示词和温度，保存后生效",
              );
            }}
          />
        ) : null}
        <View class="flex-1" />
        <EditorButton
          small
          label="填入模型草稿"
          disabled={p.blocked}
          run={m.apply}
        />
        <EditorButton
          small
          label="保存修改"
          disabled={p.blocked || !m.writable()}
          run={p.save}
        />
      </View>
    </View>
  );
}

export function PromptEditor(p: Props) {
  const m = p.m;
  const item = m.selected()!;
  const { file, part } = item;
  const title = file.name + " · " + part.label;
  const vars = part.variables ?? [];
  const c = CenterTheme();
  const expanded = signal(false),
    saving = signal(false),
    focused = signal(false),
    resized = signal(0);
  const pending = () => !!m.confirm();
  const info = () =>
    m.app.session.failed()
      ? m.app.session.status()
      : saving()
        ? ""
        : m.message();
  const close = () => {
    if (saving()) return;
    if (pending()) m.clear();
    else m.close();
  };
  async function save(leave: boolean) {
    if (saving() || pending() || !m.writable()) return;
    if (!m.save()) return;
    saving.set(true);
    try {
      const state = await m.app.session.repo.drain();
      await m.app.promptFiles.drain();
      if (
        state.primary !== "saved" ||
        state.copy === "failed" ||
        m.selected() !== item ||
        m.dirty()
      )
        return;
      if (leave) {
        m.status.set("「" + title + "」已保存，立即生效");
        m.close();
      }
    } finally {
      saving.set(false);
    }
  }
  cleanup(
    keymap.bind(
      {
        escape: close,
        "mod+s": () => {
          void save(true);
        },
      },
      { when: "always", overFocused: true },
    ),
  );
  const column = () => stacked() && m.compare();
  const defaultHeight = () => windowSize().height * 0.56;
  const editHeight = () =>
    Math.round(
      Math.max(
        118,
        Math.min(
          windowSize().height * 0.84,
          resized() ||
            (column()
              ? Math.min(300, windowSize().height * 0.33)
              : defaultHeight()) - (expanded() ? 156 : 0),
        ),
      ),
    );
  const size = () =>
    Math.min(
      Math.floor(windowSize().height * 0.95),
      Math.ceil(
        135 +
          Math.round(editHeight()) +
          (vars.length ? 26.5 : 0) +
          (m.compare() ? 34 : 0) +
          (column() ? editHeight() + 34 + 12 : 0) +
          (expanded() ? 156 + 48 * vars.length : 0) +
          (info() ? 36 : 0),
      ),
    );
  const pane = () => (m.compare() && !stacked() ? "flex-1 gap-1.5" : "gap-1.5");
  const input = (active = false) => ({
    ...serif,
    fontSize: 13,
    lineHeight: 23.4,
    color: c().ink,
    borderColor: active ? c().accent : c().edge + "78",
    boxShadow: active ? "0px 0px 0px 2px " + c().accent + "14" : undefined,
    height: editHeight(),
    backgroundColor: active
      ? c().control
      : dark()
        ? "#33302d"
        : m.app.desk.prefs().paperTone === "new"
          ? "#f8f7f4"
          : c().surface,
  });
  let body: ScrollRef | undefined;
  let revealExtras = false;
  function showExtras() {
    revealExtras = !expanded();
    expanded.set(revealExtras);
    if (!revealExtras) body?.scrollTo({ y: 0, animated: false });
  }
  const toggle = () => {
    m.clear();
    m.compare.set(!m.compare());
    body?.scrollTo({ y: 0, animated: false });
  };
  const fromDefault = () => {
    m.clear();
    // Temperature belongs to the scene slider. Comparing a newer template
    // replaces only its text, and is still reversible until the author saves.
    m.text.set(part.defaultText);
    body?.scrollTo({ y: 0, animated: false });
  };
  let origin = 0;
  return (
    <Dialog
      open
      animation="fade"
      accessibilityLabel={title}
      closeOnBackdropPress={false}
      closeOnEscape={false}
      onOpenChange={(e) => {
        if (!e.open) close();
      }}
      backdropClass="bg-[#00000066]"
      backdropStyle={{
        backdropFilter: "blur(3px)",
        maskImage: "linear-gradient(#fff,#fff)",
      }}
      class="m-auto rounded-lg border shadow-lg"
      style={{
        width: editorWidth(),
        height: size(),
        borderColor: c().border,
        backgroundColor: dark()
          ? "#292621"
          : m.app.desk.prefs().paperTone === "new"
            ? "#e7e6e1"
            : c().bg,
      }}
    >
      <View class="flex-1" testID="sceneEditor">
        <View
          class="flex-row items-center gap-3 px-3.5 min-h-[46px] py-2 border-b"
          style={{ borderColor: c().border }}
        >
          <View
            class="w-1 h-4 rounded-full"
            style={{ backgroundColor: c().fill }}
          />
          <Text
            class="text-lg leading-6 flex-1 line-clamp-2"
            style={{
              ...serif,
              color: c().ink,
              fontWeight: "600",
              letterSpacing: 1.8,
            }}
          >
            {title}
          </Text>
          <Button
            testID="sceneClose"
            accessibilityLabel="关闭弹窗"
            disabled={saving()}
            onPress={close}
            class={
              "w-6 h-6 items-center justify-center rounded-full hover:bg-[#92846e20]" +
              feedback
            }
          >
            <Glyph name="close" color={c().muted} size={11} />
          </Button>
        </View>
        <Scroll
          class="flex-1"
          testID="sceneEditorScroll"
          ref={(ref) => {
            body = ref;
          }}
        >
          <View
            class="gap-2.5 px-3.5 py-3"
            onLayout={(e) => {
              if (!revealExtras) return;
              revealExtras = false;
              body?.scrollTo({ y: e.bounds.size.height, animated: false });
            }}
          >
            {vars.length ? <Variables names={vars} /> : null}
            <View
              class={m.compare() && !stacked() ? "flex-row gap-3" : "gap-3"}
            >
              <View class={pane()}>
                {m.compare() ? (
                  <View class="h-7 justify-center">
                    <Text
                      class="text-xs font-bold"
                      style={{ ...serif, color: c().muted }}
                    >
                      你的版本
                    </Text>
                  </View>
                ) : null}
                <View>
                  <Input
                    testID="sceneText"
                    accessibilityLabel={title}
                    multiline
                    readonly={saving()}
                    class="rounded-md border py-2.5 px-3"
                    style={input(focused())}
                    onFocus={() => focused.set(true)}
                    onBlur={() => focused.set(false)}
                    value={m.text()}
                    onChange={(e) => {
                      m.clear();
                      m.text.set(e.value);
                    }}
                  />
                  <View
                    testID="sceneResize"
                    class="absolute right-0 bottom-0 w-4 h-4 items-end justify-end pr-[3px] pb-[3px]"
                    style={{ cursor: "row-resize" }}
                    onPanStart={() => {
                      origin = editHeight();
                    }}
                    onPanEnd={(e) => {
                      if (!e.cancelled)
                        resized.set(
                          Math.max(
                            118,
                            Math.min(
                              windowSize().height * 0.84,
                              origin + e.translation.y,
                            ),
                          ),
                        );
                    }}
                  >
                    <View
                      class="gap-0.5"
                      style={{ transform: [{ rotate: "-45deg" }] }}
                    >
                      <View
                        class="h-px w-[8px]"
                        style={{ backgroundColor: c().muted + "99" }}
                      />
                      <View
                        class="h-px w-[5px] self-center"
                        style={{ backgroundColor: c().muted + "99" }}
                      />
                    </View>
                  </View>
                </View>
              </View>
              {m.compare() ? (
                <View class={pane()}>
                  <View class="flex-row items-center gap-2">
                    <Text
                      class="text-xs font-bold flex-1"
                      style={{ ...serif, color: c().muted }}
                    >
                      新版默认值
                    </Text>
                    <EditorButton
                      small
                      label={stacked() ? "用新版替换上方" : "用新版替换左侧"}
                      testID="sceneUseNew"
                      disabled={saving() || pending()}
                      run={fromDefault}
                    />
                  </View>
                  <Input
                    testID="sceneDefault"
                    accessibilityLabel="新版默认值"
                    readonly
                    multiline
                    class="rounded-md border py-2.5 px-3"
                    style={{
                      ...input(),
                      backgroundColor: c().surface + "77",
                    }}
                    value={part.defaultText}
                  />
                </View>
              ) : null}
            </View>
            {expanded() ? (
              <EditorExtras
                m={m}
                blocked={saving() || pending()}
                save={() => void save(false)}
              />
            ) : null}
          </View>
        </Scroll>
        <View
          class="px-3.5 py-3 gap-2 border-t rounded-b-lg"
          style={{ borderColor: c().border }}
        >
          {info() ? (
            <Text
              class="text-[13px] leading-5 line-clamp-2"
              style={{ ...serif, color: c().accent }}
            >
              {info()}
            </Text>
          ) : null}
          {pending() ? (
            <View class="flex-row items-center justify-end flex-wrap gap-3">
              <EditorButton
                label={
                  m.confirm() === "reset"
                    ? "取消恢复"
                    : m.confirm() === "replace"
                      ? "取消替换"
                      : "继续编辑"
                }
                run={m.clear}
              />
              <EditorButton
                primary
                label={
                  m.confirm() === "reset"
                    ? "确认恢复本段"
                    : m.confirm() === "replace"
                      ? "确认替换模型草稿"
                      : "放弃修改"
                }
                disabled={m.confirm() === "reset" && !m.writable()}
                run={() =>
                  m.confirm() === "reset"
                    ? m.reset()
                    : m.confirm() === "replace"
                      ? m.apply()
                      : m.close()
                }
              />
            </View>
          ) : (
            <View class="flex-row items-center">
              <EditorTool
                id="sceneCompare"
                label={m.compare() ? "收起对比" : "对比默认值"}
                icon={m.compare() ? "eyeSlash" : "eye"}
                active={m.compare()}
                run={toggle}
              />
              <EditorTool
                id="sceneExtras"
                label={expanded() ? "收起更多操作" : "更多操作"}
                icon="ellipsis"
                active={expanded()}
                run={showExtras}
              />
              <View class="flex-1" />
              <View class="flex-row gap-3">
                <EditorButton
                  testID="sceneCancel"
                  label="取消"
                  disabled={saving()}
                  run={close}
                />
                <EditorButton
                  testID="sceneSave"
                  primary
                  label={saving() ? "保存中..." : "保存"}
                  disabled={!m.writable() || saving()}
                  run={() => void save(true)}
                />
              </View>
            </View>
          )}
        </View>
      </View>
    </Dialog>
  );
}

export function PromptImport(p: Props) {
  const m = p.m,
    files = m.app.promptFiles;
  cleanup(
    keymap.bind("escape", files.cancel, { when: "always", overFocused: true }),
  );
  const { file, changes, count } = files.preview()!;
  return (
    <Dialog
      open
      animation="fade"
      accessibilityLabel="导入提示词"
      closeOnBackdropPress={false}
      backdropClass="bg-[#1a15134f]"
      class={shell}
      style={{
        width: width(),
        height: height(),
        backgroundColor: theme(m).surface,
      }}
      onOpenChange={(e) => {
        if (!e.open) files.cancel();
      }}
    >
      <Text class="text-base font-bold" style={{ color: theme(m).ink }}>
        导入提示词 · {file.name}
      </Text>
      <Text class={note}>
        共读取 {count} 段，确认后更新以下 {changes.length}{" "}
        段，未列出的内容保持原样。
      </Text>
      <Scroll class="flex-1">
        <View class="gap-4 pb-2">
          {changes.map(({ part, before, after }) => (
            <View class="gap-2">
              <Text class="text-sm font-bold" style={{ color: theme(m).ink }}>
                {part.label}
              </Text>
              <View class={sideBySide() ? "flex-row gap-3" : "gap-3"}>
                {[before, after].map((v, i) => (
                  <View class={sideBySide() ? "flex-1 gap-1" : "gap-1"}>
                    <Text class={note}>
                      {i ? "文件版本" : "当前版本"}
                      {v.temperature !== undefined
                        ? " · 温度 " + v.temperature
                        : ""}
                    </Text>
                    <Input
                      multiline
                      readonly
                      class={field}
                      style={{ height: 132 }}
                      value={v.text}
                    />
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      </Scroll>
      <View class="flex-row justify-end gap-2">
        <Action compact label="取消导入" run={files.cancel} />
        <Action
          compact
          tone="primary"
          disabled={!m.writable()}
          label="确认导入"
          run={m.accept}
        />
      </View>
    </Dialog>
  );
}
