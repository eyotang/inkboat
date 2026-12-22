import { Scroll, Text, View, computed, signal } from "nsh";
import { Button, Input, Select } from "nsh/base";
import { Action, feedback } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";
import { roles } from "../core/character";
import { worldTypes } from "../core/world";
import { words, type PolishField, type LoreItem } from "../core/writingLore";
import type { ApplicationState } from "../state/application";
import type { LoreEditor } from "../state/writingLore";
import { ink, muted, heading, input } from "./WorkflowView";

export type LoreProps = {
  s: LoreEditor;
  app: ApplicationState;
  popout: boolean;
};
export const flowRoles = ["主角", "主要配角", "反派", "路人"];
export const selected = " bg-[#ab644019] dark:bg-[#df815028]";
export const hover =
  " hover:bg-[#a6715814] dark:hover:bg-[#bd926c20]" + feedback;
export function Icon(p: {
  label: string;
  name: IconName;
  id?: string;
  run: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      testID={p.id}
      class={"w-6 h-6 rounded items-center justify-center" + hover}
      tooltip={<Text class={ink + " p-1"}>{p.label}</Text>}
      accessibilityLabel={p.label}
      onPress={() => p.run()}
      disabled={p.disabled}
    >
      <Glyph size={12} name={p.name} />
    </Button>
  );
}
export function composition(p: LoreProps, composing: boolean) {
  p.s.composing.set(composing);
  p.app.closing.composing.set(composing);
}
const fields = {
  title: ["姓名", "输入角色姓名", 100],
  age: ["年龄", "例如：18岁", 50],
  aliases: ["别名", "输入别名后回车", 0],
  tags: ["角色标签", "输入标签后回车", 0],
  appearance: ["外貌特征", "描述角色的外貌和辨识特征", 1000],
  personality: ["性格特点", "描述角色的性格、习惯和行为倾向", 1000],
  background: ["背景故事", "记录角色经历、目标和关键秘密", 2000],
  ability: ["能力与功法", "描述能力、限制与使用代价", 1200],
  voice: [
    "语言指纹",
    "口头禅、语气、句长偏好、禁用词、代表台词；AI 写对白和审稿时会参考",
    0,
  ],
  content: ["设定详情", "记录规则、限制、势力关系和会影响正文的关键信息", 5000],
} as const;
function Tokens(p: LoreProps & { field: "aliases" | "tags" }) {
  const s = p.s,
    k = p.field,
    [label, hint] = fields[k];
  const inputText = signal<{
    item?: LoreItem;
    base: string[];
    typed: string;
  } | null>(null);
  const typing = () =>
    s.dirty() && inputText()?.item === s.active() ? inputText() : null;
  const tokens = () =>
    words(s.form()[k], k === "aliases" ? s.form().title : undefined);
  const committed = () => typing()?.base ?? tokens();
  function change(typed: string) {
    const base = committed();
    inputText.set({ base, typed, item: s.active() });
    s.change(k, [...base, typed].filter(Boolean).join("、"));
  }
  function finish() {
    if (s.composing() || !inputText()) return;
    inputText.set(null);
    s.change(k, tokens().join("、"));
    s.flush();
  }
  return (
    <View class="gap-1.5">
      <Text class={ink}>{label}</Text>
      <View class="flex-row flex-wrap items-center gap-1 min-h-[34px] rounded-md px-1.5 py-1 border border-[#99836466] bg-[#fffefa] dark:bg-[#201f1c]">
        <Each of={committed()}>
          {(v) => (
            <Button
              class={
                "flex-row max-w-full items-center rounded px-1.5 h-6 gap-1" +
                selected +
                hover
              }
              accessibilityLabel={"移除" + label + v()}
              onPress={() => {
                s.change(
                  k,
                  tokens()
                    .filter((a) => a !== v())
                    .join("、"),
                );
                s.flush();
              }}
            >
              <Text class={muted} style={{ numberOfLines: 1 }}>
                {v()}
              </Text>
              <Glyph name="close" size={9} />
            </Button>
          )}
        </Each>
        <Input
          testID={k === "aliases" ? "loreAliases" : "loreTags"}
          class="flex-1 min-w-[64px] h-6 text-[13px] dark:text-[#f7f1e7]"
          accessibilityLabel={label}
          placeholder={committed().length ? "" : hint}
          value={typing()?.typed ?? ""}
          onCompositionChange={(e) => composition(p, e.composing)}
          onChange={(e) => change(e.value)}
          onSubmit={finish}
          onBlur={finish}
        />
      </View>
      {k === "aliases" && s.warning() ? (
        <View>
          <Text class="text-xs text-[#ad512c] dark:text-[#feb890]">
            {s.warning()}
          </Text>
          <Text class={muted}>正文中遇到这些称呼时会保留候选角色。</Text>
        </View>
      ) : null}
    </View>
  );
}
function Field(p: LoreProps & { field: keyof typeof fields; lines?: number }) {
  const s = p.s,
    k = p.field,
    [title, hint, max] = fields[k],
    world = k === "title" && !s.character;
  const label = world ? "设定名称" : title,
    id = k === "title" ? "loreName" : "lore" + k[0].toUpperCase() + k.slice(1);
  const ai: PolishField | undefined =
    !s.workflow &&
    (k === "appearance" ||
      k === "personality" ||
      k === "background" ||
      k === "content")
      ? k
      : undefined;
  const value = () => s.form()[k];
  const limit = () =>
    s.workflow && max ? Math.max(max, value().length) : undefined;
  return (
    <View class="gap-1.5">
      <View class="flex-row items-center gap-1">
        <Text class={ink + " flex-1"}>{label}</Text>
        {ai ? (
          <View class="flex-row items-center">
            {s.canUndo(ai) ? (
              <Icon
                label={"撤销" + title + "润色"}
                name="undo"
                run={() => s.revert(ai)}
              />
            ) : null}
            <Button
              disabled={
                (!!s.busy() && s.busy() !== ai) ||
                (!value().trim() &&
                  (ai !== "content" || !s.form().title.trim()))
              }
              class={"flex-row items-center gap-1 rounded px-1 h-6" + hover}
              testID={"polish-" + ai}
              accessibilityLabel={
                s.busy() === ai ? "停止润色" : "AI润色" + label
              }
              onPress={() => (s.busy() === ai ? s.stop() : s.polish(ai))}
            >
              <Glyph name="wand" size={10} />
              <Text class={muted}>
                {s.busy() === ai
                  ? "停止"
                  : ai === "content"
                    ? "AI生成"
                    : "AI润色"}
              </Text>
            </Button>
          </View>
        ) : null}
        {p.lines && limit() ? (
          <Text class={muted}>
            {value().length}/{limit()}
          </Text>
        ) : null}
      </View>
      <Input
        testID={id}
        accessibilityLabel={label}
        placeholder={world ? "输入设定名称" : hint}
        multiline={!!p.lines}
        maxLength={limit()}
        value={value()}
        style={{ height: p.lines ? 20 * p.lines + 16 : 34 }}
        class={input}
        onCompositionChange={(e) => composition(p, e.composing)}
        onChange={(e) => s.change(k, e.value)}
        onBlur={() => s.flush()}
        onSubmit={p.lines ? undefined : () => s.flush()}
      />
    </View>
  );
}
function Choice(
  p: LoreProps & { field: "role" | "type" | "gender" | "group"; label: string },
) {
  const s = p.s,
    k = p.field;
  const options = () =>
    k === "group"
      ? s.groups().map((g) => ({ value: g.key, title: g.title }))
      : (k === "role"
          ? s.workflow
            ? flowRoles
            : roles
          : k === "gender"
            ? ["女", "男", "其他"]
            : worldTypes
        ).map((title, i) => ({ value: String(i), title }));
  const value = () => String(s.form()[k]);
  return (
    <View class="flex-1 gap-1.5">
      <Text class={ink}>{p.label}</Text>
      <Select
        testID={"lore-" + k}
        accessibilityLabel={p.label}
        value={value()}
        items={options()}
        onChange={(e) => {
          if (e.value == null) return;
          if (k === "group") s.change(k, e.value);
          else s.change(k, Number(e.value));
          s.flush();
        }}
        cover={false}
        placement="bottom"
        popupClass="rounded-lg border border-[#cec6bc] bg-[#fffefa] dark:bg-[#352f29] dark:border-[#776e62] p-1"
        popupStyle={{ minWidth: 120, maxWidth: 255 }}
        itemClass="flex-row items-center h-8 px-3 rounded text-sm text-[#302820] dark:text-[#faf7ef] focus:bg-[#f3e6de] dark:focus:bg-[#425c59] selected:font-bold"
        trigger={
          <View class={input + " flex-row items-center gap-1 h-[34px]" + hover}>
            <Text class={ink + " flex-1"} style={{ numberOfLines: 1 }}>
              {options().find((o) => o.value === value())?.title ?? "请选择"}
            </Text>
            <Glyph name="down" size={10} />
          </View>
        }
      />
    </View>
  );
}
export function openCards(p: LoreProps, graph = false) {
  const { s, app } = p;
  if (!s.flush()) return;
  if (p.popout) app.writingPanels.focusMain(s.label);
  const item = s.active();
  app.cards.show(s.label);
  if (typeof item === "object") {
    app.cards.selected.set(item);
    if (graph !== app.relations.active()) app.relations.toggle();
  }
}
export function LoreFormView(p: LoreProps) {
  const { s, app } = p;
  const visible = computed(() => s.creating() || s.active() !== undefined);
  const interact = (insert: boolean) => {
    if (!s.flush()) return;
    if (p.popout) app.writingPanels.focusMain(s.label);
    const name = s.form().title.trim();
    const ok = insert
      ? app.manuscript.insert(name)
      : app.manuscript.locate(name);
    s.message.set(
      ok ? "" : insert ? "请先打开章节" : "本章没有找到「" + name + "」",
    );
  };
  return (
    <View class="flex-1">
      {visible() ? (
        <View class="flex-1">
          {s.workflow ? (
            <View class="flex-row items-center px-4 pt-3 pb-1">
              <View class="flex-1 gap-1">
                <Text class={heading}>
                  {s.creating()
                    ? s.character
                      ? "新增角色"
                      : "新增世界观设定"
                    : s.label + "信息"}
                </Text>
                <Text class={muted}>保存后从下一章起参与生成</Text>
              </View>
              {s.dirty() ? (
                <Text class="text-xs text-[#a05025] dark:text-[#f6ba90]">
                  待保存
                </Text>
              ) : null}
            </View>
          ) : (
            <View class="flex-row items-center gap-1 px-3 h-11 border-b border-[#99836433]">
              <Input
                testID="loreName"
                class="flex-1 h-9 text-[15px] font-bold text-[#342a1c] dark:text-[#f3ede1]"
                value={s.form().title}
                placeholder={
                  s.character ? "输入角色姓名..." : "输入设定名称..."
                }
                accessibilityLabel={s.character ? "姓名" : "设定名称"}
                onCompositionChange={(e) => composition(p, e.composing)}
                onChange={(e) => s.change("title", e.value)}
                onBlur={() => s.flush()}
                onSubmit={() => s.flush()}
              />
              <Icon
                name="nib"
                label={"插入" + (s.character ? "姓名" : "设定名称")}
                disabled={app.workflow.actionLocked()}
                run={() => interact(true)}
              />
              <Icon
                name="search"
                label={"定位" + (s.character ? "姓名" : "设定名称")}
                run={() => interact(false)}
              />
            </View>
          )}
          <Scroll class="flex-1" testID="loreForm">
            <View class={s.workflow ? "p-4 gap-3" : "p-3 gap-3"}>
              {s.workflow ? <Field {...p} field="title" /> : null}
              {s.character ? (
                <View class="gap-3">
                  <Tokens {...p} field="aliases" />
                  <View class="flex-row gap-2">
                    <Choice
                      {...p}
                      field="role"
                      label={s.workflow ? "角色定位" : "身份/角色"}
                    />
                    {s.workflow ? (
                      <Choice {...p} field="gender" label="性别" />
                    ) : null}
                  </View>
                  {s.workflow ? (
                    <View class="gap-3">
                      <Field {...p} field="age" />
                      <Tokens {...p} field="tags" />
                    </View>
                  ) : null}
                  <Field {...p} field="appearance" lines={s.workflow ? 3 : 5} />
                  <Field
                    {...p}
                    field="personality"
                    lines={s.workflow ? 3 : 5}
                  />
                  <Field {...p} field="background" lines={s.workflow ? 4 : 6} />
                  {s.workflow ? (
                    <Field {...p} field="ability" lines={4} />
                  ) : (
                    <Field {...p} field="voice" lines={4} />
                  )}
                  {!s.workflow ? (
                    <Choice {...p} field="group" label="所属分组" />
                  ) : null}
                </View>
              ) : (
                <View class="gap-3">
                  <View class={s.workflow ? "flex-row gap-2" : "gap-3"}>
                    {s.workflow ? (
                      <Choice {...p} field="type" label="设定类型" />
                    ) : (
                      <View>
                        <Choice {...p} field="type" label="设定类型" />
                      </View>
                    )}
                    {s.workflow ? (
                      <Choice {...p} field="group" label="所属分组" />
                    ) : (
                      <View>
                        <Choice {...p} field="group" label="所属分组" />
                      </View>
                    )}
                  </View>
                  <Field {...p} field="content" lines={s.workflow ? 10 : 15} />
                </View>
              )}
              {!s.workflow ? (
                <Action
                  compact
                  label={"管理" + s.label}
                  run={() => openCards(p)}
                />
              ) : null}
            </View>
          </Scroll>
          {s.workflow ? (
            <View class="flex-row justify-end items-center gap-2 p-3 border-t border-[#99836433]">
              <Action
                compact
                label="取消"
                testID="loreCancel"
                disabled={!s.dirty() || s.composing()}
                run={s.discard}
              />
              <Action
                compact
                tone="primary"
                label={"保存" + s.label}
                testID="loreSave"
                disabled={!s.dirty() || s.composing() || !s.form().title.trim()}
                run={s.save}
              />
            </View>
          ) : null}
        </View>
      ) : (
        <View class="flex-1 items-center justify-center p-3 gap-3">
          <Glyph name={s.character ? "users" : "mountainSun"} size={30} />
          <Text class={muted}>
            {s.workflow
              ? "选择一" +
                (s.character ? "个角色" : "项世界观设定") +
                "查看和修改"
              : "请从右侧选择或新建" + s.label}
          </Text>
        </View>
      )}
    </View>
  );
}
