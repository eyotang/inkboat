import { interfaceFont } from "../ui/typography";
import { TopDialog } from "../ui/TopPrompt";
import { threadTitles } from "../core/threadGroups";
import { View, Text, signal, computed, windowSize } from "nsh";
import { Button } from "nsh/base";
import type { ApplicationState } from "../state/application";
import type { AgentTurn } from "../core/agentTurns";
import { Action, dark, feedback } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";
import { Field } from "../ui/Field";

const ink = "text-sm text-[#332c26] dark:text-[#f2eee7]";
const hint = "text-xs text-[#6b6156] dark:text-[#cec6bc]";
const font = { fontFamily: interfaceFont };
const tone = () => (dark() ? "#e4ded5" : "#5c534c");
const hover = "rounded-md hover:bg-[#90795a15]" + feedback;
type App = { app: ApplicationState };

function GroupDialog(p: App) {
  const m = p.app.studio,
    list = m.directory,
    dialog = list.groupDialog()!;
  const count = () =>
    new Set(
      p.app.session
        .b()
        .runs.flatMap((r) =>
          r.turn?.group === dialog.name ? [r.turn.thread] : [],
        ),
    ).size;
  const removing = dialog.mode === "删除分组";
  return (
    <TopDialog
      prompt={removing}
      open
      closeOnEscape={false}
      onOpenChange={(e) => {
        if (!e.open) list.cancelGroup();
      }}
      animation="fade"
      backdropClass="bg-[#1a15134f]"
      class="m-auto p-5 gap-4 rounded-xl border border-[#998e7840] shadow-lg bg-[#fbfaf6] dark:bg-[#282722]"
      style={{ width: Math.min(425, windowSize().width - 36) }}
    >
      <Text class="text-lg font-bold text-[#30281f] dark:text-white">
        {dialog.mode}
      </Text>
      {removing ? (
        <Text class={ink}>
          删除分组「{dialog.name}」？
          {count() ? "其中 " + count() + " 个对话会回到未分组。" : ""}
        </Text>
      ) : (
        <View class="gap-2">
          <Text class={ink}>分组名称</Text>
          <Field
            testID="threadGroupName"
            placeholder="最多 40 字"
            value={list.groupName()}
            change={(s) => {
              list.groupName.set(s);
              list.groupError.set("");
            }}
          />
        </View>
      )}
      {list.groupError() ? (
        <Text class="text-sm text-[#963d32] dark:text-[#ffa18e]">
          {list.groupError()}
        </Text>
      ) : null}
      <View class="flex-row gap-2 justify-end">
        <Action label="取消" run={list.cancelGroup} />
        <Action
          label={removing ? "确认删除分组" : "保存分组"}
          disabled={m.busy()}
          tone={removing ? "destructive" : "primary"}
          run={list.saveGroup}
        />
      </View>
    </TopDialog>
  );
}

export function ThreadSidebar(p: App & { chat: () => void }) {
  const m = p.app.studio,
    list = m.directory;
  const menu = signal("");
  const selected = computed(m.threadId);
  const sections = computed(() => {
    const result = new Map<string, AgentTurn[]>();
    const seen = new Set<string>();
    const rows = p.app.session.b().runs;
    const title = threadTitles(rows);
    for (const { turn } of rows) {
      if (!turn || turn.removed || seen.has(turn.thread)) continue;
      seen.add(turn.thread);
      const group = turn.group || "";
      if (!result.has(group)) result.set(group, []);
      result.get(group)!.push({ ...turn, title: title(turn) });
    }
    for (const entries of result.values())
      entries.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
    return result;
  });
  const icon = (name: IconName, label: string, run: () => void) => (
    <Button
      accessibilityLabel={label}
      class={"p-1.5 " + hover}
      disabled={m.busy()}
      onPress={run}
    >
      <Glyph name={name} size={14} color={tone()} />
    </Button>
  );
  const start = (name: string) => {
    if (m.busy()) return;
    list.reset();
    m.newGroupThread(name);
    menu.set("");
    p.chat();
  };
  const messages = (name: string) =>
    (sections().get(name) || []).map(({ thread: id, pinned, title }) => (
      <Button
        testID={"agentThread-" + id}
        class={
          "rounded-lg px-3 py-2 " +
          (selected() === id ? "bg-[#96704b20]" : "hover:bg-[#a0816214]") +
          feedback
        }
        selected={selected() === id}
        onPress={() => {
          if (m.threadId() !== id) m.select(id);
          list.reset();
          menu.set("");
          p.chat();
        }}
      >
        {pinned ? <Text class={hint}>已置顶</Text> : null}
        <Text style={font} class={"line-clamp-2 " + ink}>
          {title}
        </Text>
      </Button>
    ));
  return (
    <View class="gap-1">
      <View class="border-t border-[#9c8c7045] mt-2 pt-4 px-3 gap-3">
        <Text class={hint} style={font}>
          对话
        </Text>
        {!sections().size ? (
          <Text class={ink} style={{ ...font, lineHeight: 21 }}>
            开始对话后，记录会保存在本机。
          </Text>
        ) : null}
      </View>
      {messages("")}
      <View class="flex-row items-center pl-3 pr-1 mt-4 mb-1">
        <Text class={"flex-1 " + hint} style={font}>
          分组
        </Text>
        {icon("plus", "新建分组", () => {
          menu.set("");
          list.beginGroup("新建分组");
        })}
      </View>
      {list.names().map((name) => (
        <View class="gap-1">
          <View class="flex-row items-center pr-1">
            <Button
              class={"flex-1 gap-2 items-center flex-row pl-3 py-2 " + hover}
              accessibilityLabel={
                (list.collapsed(name) ? "展开分组 " : "折叠分组 ") + name
              }
              onPress={() => list.toggleGroup(name)}
            >
              <Glyph
                name={list.collapsed(name) ? "folder" : "folderOpen"}
                size={15}
                color={tone()}
              />
              <Text class={"flex-1 line-clamp-1 " + ink} style={font}>
                {name}
              </Text>
            </Button>
            {icon("plus", "在分组 " + name + " 新建对话", () => start(name))}
            {icon("ellipsis", "管理分组 " + name, () =>
              menu.set(menu() === name ? "" : name),
            )}
          </View>
          {menu() === name ? (
            <View class="flex-row flex-wrap gap-1 pl-3">
              <Action
                compact
                label="重命名分组"
                run={() => {
                  menu.set("");
                  list.beginGroup("重命名分组", name);
                }}
              />
              <Action
                compact
                label="删除分组"
                tone="danger"
                run={() => {
                  menu.set("");
                  list.beginGroup("删除分组", name);
                }}
              />
            </View>
          ) : null}
          {!list.collapsed(name) ? (
            <View class="pl-4 gap-1">
              {messages(name)}
              {list.draftGroup() === name ? (
                <Text class={"ml-3 py-1 " + hint}>新对话 · {name}</Text>
              ) : !sections().has(name) ? (
                <Button
                  class={"pl-3 py-2 " + hover}
                  accessibilityLabel={"在空分组 " + name + " 新建对话"}
                  onPress={() => start(name)}
                >
                  <Text class={hint}>＋ 新建对话</Text>
                </Button>
              ) : null}
            </View>
          ) : null}
        </View>
      ))}
      {list.groupDialog() ? <GroupDialog app={p.app} /> : null}
    </View>
  );
}
