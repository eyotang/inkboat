import {
  View,
  Text,
  Scroll,
  computed,
  signal,
  effect,
  keymap,
  platform,
  windowSize,
  type InputRef,
  type ScrollRef,
} from "nsh";
import { Button, Input } from "nsh/base";
import {
  sourceLabel,
  aliasOwners,
  searchWordLibrary,
  type WordLibraryEntry,
} from "../core/wordLibrary";
import type { ApplicationState } from "../state/application";
import { feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { WordLibraryInput, wordColors } from "./WordLibraryInput";

const shortcut =
  platform.os === "macos" ? ["⌘", "⇧", "L"] : ["Ctrl", "Shift", "L"];
const button = "h-8 px-3 rounded border items-center justify-center" + feedback;
type App = ApplicationState;
type Owner = ReturnType<App["session"]["b"]>;
type Edit = { owner: Owner; entry?: WordLibraryEntry };
function WordForm(p: { app: App; editing: Edit; cancel: () => void }) {
  const form = p.editing,
    theme = () => wordColors(p.app);
  const value = signal(form.entry?.text ?? ""),
    composing = signal(false);
  let input: InputRef | undefined;
  function save() {
    if (
      !composing() &&
      value().trim() &&
      p.app.wordLibrary.save(form.owner, value(), form.entry)
    )
      p.cancel();
  }
  effect(() => {
    if (!composing())
      return keymap.bind(
        { escape: p.cancel },
        { when: "always", overFocused: true },
      );
  });
  return (
    <View
      class="gap-[9px] p-3 mt-[14px] border rounded-md"
      style={{ backgroundColor: theme().field, borderColor: theme().line }}
    >
      <Text class="text-xs" style={{ color: theme().secondary }}>
        {form.entry ? "修改词条" : "新增词条"}
      </Text>
      <Input
        autoFocus
        testID="wordLibraryDraft"
        accessibilityLabel="词条内容"
        class="h-[38px] px-2.5 text-sm rounded-[5px] border"
        style={{
          borderColor: theme().border,
          backgroundColor: theme().field,
          color: theme().ink,
          placeholderColor: theme().secondary,
        }}
        placeholder="输入常用人名、地名或短语"
        ref={(ref) => {
          input = ref;
        }}
        onFocus={() => {
          if (form.entry) input?.setSelection(0, value().length);
        }}
        value={value()}
        onChange={(e) => value.set(e.value)}
        onCompositionChange={(e) => composing.set(e.composing)}
        submitBehavior="submit"
        onSubmit={save}
      />
      <View class="flex-row justify-end gap-2">
        <Button
          class={button + " hover:bg-[#82705c17]"}
          style={{ borderColor: theme().border }}
          onPress={p.cancel}
        >
          <Text class="text-sm" style={{ color: theme().ink }}>
            取消
          </Text>
        </Button>
        <Button
          testID="saveLibraryWord"
          class={button + " hover:opacity-90"}
          disabled={!value().trim() || composing()}
          onPress={save}
          style={{
            backgroundColor: theme().accent,
            borderColor: theme().accent,
            opacity: value().trim() ? 1 : 0.55,
          }}
        >
          <Text class="text-sm text-white">保存词条</Text>
        </Button>
      </View>
    </View>
  );
}
export function WordLibrary(p: { app: App }) {
  const { app } = p,
    m = app.wordLibrary;
  const owner = app.session.b,
    theme = () => wordColors(app);
  const query = signal(""),
    editing = signal<Edit | null>(null);
  const results = computed(() => searchWordLibrary(m.entries(), query()));
  let last = owner(),
    scroll: ScrollRef | undefined;
  effect(() => {
    if (owner() !== last) {
      last = owner();
      query.set("");
      editing.set(null);
    }
  });
  const cancel = () => editing.set(null);
  const begin = (entry?: WordLibraryEntry) => {
    // Mount a fresh form when moving between rows, even with an existing draft.
    cancel();
    editing.set({ owner: owner(), entry });
  };
  function editButton(entry: WordLibraryEntry, remove: boolean) {
    const active = () => editing()?.entry?.custom === entry.custom;
    return (
      <Button
        accessibilityLabel={(remove ? "删除" : "修改") + entry.text}
        class={
          "w-[30px] h-[30px] items-center justify-center rounded hover:bg-[#86725e27]" +
          feedback +
          (platform.desktop && !active()
            ? " opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
            : "")
        }
        onPress={() => {
          if (!remove) return begin(entry);
          if (m.remove(owner(), entry) && active()) cancel();
        }}
      >
        <Glyph
          name={remove ? "trash" : "write"}
          size={17}
          color={theme().tint}
        />
      </Button>
    );
  }
  const keys = () => (
    <View class="flex-row gap-1">
      {shortcut.map((k) => (
        <View
          class="h-[23px] min-w-[23px] px-[5px] items-center justify-center rounded border"
          style={{
            borderColor: theme().border,
            backgroundColor: theme().field,
          }}
        >
          <Text class="text-xs" style={{ color: theme().secondary }}>
            {k}
          </Text>
        </View>
      ))}
    </View>
  );
  const row = (entry: WordLibraryEntry) => (
    <View
      class="group flex-row items-center min-h-[74px] gap-2.5 py-3 px-0.5 border-b hover:bg-[#94705a12]"
      style={{
        borderColor: theme().line,
        backgroundColor:
          editing()?.entry?.text === entry.text ? theme().highlight : undefined,
      }}
    >
      <Button
        class={"flex-1" + feedback}
        accessibilityLabel={"插入" + entry.text}
        disabled={app.workflow.actionLocked()}
        onPress={() => m.insert(entry, app.manuscript.insert)}
      >
        <Text
          style={{
            fontWeight: 500,
            color: theme().ink,
            fontSize: 18,
            lineHeight: 27,
          }}
        >
          {entry.text}
        </Text>
        <Text
          class="mt-0.5 text-[13px] leading-5"
          style={{ color: theme().secondary }}
        >
          {sourceLabel(entry)}
        </Text>
        {aliasOwners(entry) ? (
          <Text
            class="mt-1 text-[13px] leading-5"
            style={{ color: theme().secondary }}
          >
            对应角色：{aliasOwners(entry)}
          </Text>
        ) : null}
      </Button>
      {entry.custom ? (
        <View class="flex-row gap-1">
          {editButton(entry, false)}
          {editButton(entry, true)}
        </View>
      ) : null}
    </View>
  );
  const header = () => (
    <View>
      <View class="flex-row flex-wrap gap-2.5 justify-between items-center">
        <Text
          style={{
            fontSize: 22,
            lineHeight: 31,
            fontWeight: 600,
            color: theme().ink,
          }}
        >
          本书词库
        </Text>
        <Button
          class={
            "flex-row gap-1.5 h-8 px-2.5 items-center rounded-[5px] border hover:bg-[#94705a14]" +
            feedback
          }
          style={{ borderColor: theme().tint }}
          testID="wordLibraryAdd"
          accessibilityLabel="新增词条"
          onPress={() => begin()}
        >
          <Glyph name="plus" size={14} color={theme().tint} />
          <Text class="text-sm" style={{ color: theme().tint }}>
            新增词条
          </Text>
        </Button>
      </View>
      <Button
        class={
          "self-start flex-row items-center flex-wrap gap-2 mt-[15px] mb-[18px]" +
          feedback
        }
        onPress={() => m.open()}
      >
        <Text class="text-[13px]" style={{ color: theme().secondary }}>
          正文内快捷取词
        </Text>
        {keys()}
      </Button>
      <WordLibraryInput
        app={app}
        value={query()}
        change={(v) => {
          query.set(v);
          scroll?.scrollTo({ y: 0, animated: false });
        }}
      />
      {editing() && editing()!.owner === owner()
        ? [editing()!].map((form) => (
            <WordForm app={app} editing={form} cancel={cancel} />
          ))
        : null}
      {m.message() ? (
        <Text class="mt-2 text-[13px]" style={{ color: theme().tint }}>
          {m.message()}
        </Text>
      ) : null}
      <Text
        class="pt-[18px] pb-2 text-[13px]"
        style={{ color: theme().secondary }}
      >
        {query().trim()
          ? results().length + " 个匹配词条"
          : results().length + " 个词条"}
      </Text>
    </View>
  );
  const list = () =>
    results().length ? (
      results().map(row)
    ) : (
      <Text class="my-3 text-sm leading-6" style={{ color: theme().secondary }}>
        {query()
          ? "没有匹配的词条"
          : "点击“新增词条”，添加本书常用的人名、地名或短语。"}
      </Text>
    );
  const short = () => windowSize().height < (editing() ? 650 : 430);
  return (
    <View testID="wordLibraryPanel" class="flex-1 min-h-0 min-w-0 p-5">
      {short() ? null : header()}
      <Scroll
        class="flex-1"
        ref={(r) => {
          scroll = r;
        }}
      >
        {short() ? header() : null}
        {list()}
      </Scroll>
      <Text
        class="pt-[15px] text-[13px] leading-5 text-center border-t"
        style={{ borderColor: theme().line, color: theme().secondary }}
      >
        角色与设定名称随原资料更新
      </Text>
    </View>
  );
}
