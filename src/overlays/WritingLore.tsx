import { interfaceFont } from "../ui/typography";
import { Overlay } from "nsh";
import { TopCard } from "../ui/TopPrompt";
import { WritingLoreCanvas } from "./WritingLoreCanvas";
import { cleanup, computed, Scroll, signal, Text, View } from "nsh";
import { Button, Input } from "nsh/base";
import {
  loreForm,
  loreGroup,
  loose,
  type LoreKind,
  type LoreGroup,
  type LoreItem,
} from "../core/writingLore";
import { worldTypes } from "../core/world";
import { themes } from "../core/skin";
import type { ApplicationState } from "../state/application";
import { Action, dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { ink, heading, input, muted } from "./WorkflowView";
import {
  Icon,
  LoreFormView,
  flowRoles,
  hover,
  selected,
  composition,
  type LoreProps,
} from "./WritingLoreForm";

const theme = (p: LoreProps) =>
  themes[dark() ? "dark" : p.app.desk.prefs().paperTone];

function Search(p: LoreProps) {
  const s = p.s;
  const hint = s.character
    ? s.workflow
      ? "搜索角色姓名、别名或标签"
      : "搜索姓名或别名..."
    : "搜索世界观设定";
  return (
    <View
      class={
        "flex-1 flex-row items-center rounded border border-[#93837544] bg-[#ffffff88] dark:bg-[#11111133] px-1 gap-1 " +
        (s.workflow ? "h-8" : "h-7")
      }
    >
      {s.workflow ? <Glyph name="search" size={12} /> : null}
      <Input
        class="flex-1 h-6 text-xs dark:text-[#efe7d8]"
        placeholder={hint}
        accessibilityLabel={hint}
        testID="loreSearch"
        value={s.query()}
        onChange={(e) => s.query.set(e.value)}
        onCompositionChange={(e) => composition(p, e.composing)}
      />
      {s.query() ? (
        <Icon label="清空搜索" name="close" run={() => s.query.set("")} />
      ) : !s.workflow ? (
        <Glyph name="search" size={10} />
      ) : null}
    </View>
  );
}
function AssetList(p: LoreProps) {
  const s = p.s,
    label = s.character ? "角色" : "世界观设定";
  const matches = computed(s.matches);
  return (
    <View class="border-b border-[#97897333]">
      <View class="flex-row gap-2 px-4 pt-3.5 pb-3 items-center">
        <Search {...p} />
        <Button
          class={"rounded-md flex-row h-8 px-2.5 gap-1 items-center" + feedback}
          style={{ backgroundColor: theme(p).accent }}
          testID="loreAdd"
          disabled={s.composing()}
          onPress={() => s.add()}
        >
          <Glyph name="plus" color="#ffffff" size={10} />
          <Text class="text-[13px] text-white">新增{s.label}</Text>
        </Button>
      </View>
      <Scroll
        testID="loreList"
        style={{
          height: Math.max(112, Math.min(188, matches().length * 48 + 8)),
        }}
      >
        <View class="px-3 pb-2 gap-1">
          {!matches().length ? (
            <View class="items-center justify-center h-24 gap-2">
              <Glyph name={s.character ? "users" : "mountainSun"} size={22} />
              <Text class={muted}>
                {s.items().length
                  ? "没有匹配的" + label
                  : "还没有" + label + "，新增后将从下一章参与生成"}
              </Text>
            </View>
          ) : null}
          <Each of={matches()}>
            {(item, i) => {
              const f = () => {
                p.app.session.data();
                return loreForm(s.book, s.kind, item());
              };
              const tag = () =>
                s.character ? flowRoles[f().role] : worldTypes[f().type];
              const detail = () =>
                s.character
                  ? f().tags.split("、").join(" · ") || tag()
                  : (s.group(f().group)?.title ?? loose.title);
              return (
                <View
                  class={
                    "flex-row h-11 items-center rounded-md px-2 gap-1" +
                    (s.active() === item() ? selected : " hover:bg-[#97897311]")
                  }
                >
                  <Button
                    testID={"loreItem-" + i()}
                    class={"flex-1 h-11 flex-row items-center gap-2" + feedback}
                    selected={s.active() === item()}
                    onPress={() => s.pick(item())}
                  >
                    <View
                      class={
                        "w-[26px] h-[26px] rounded-md items-center justify-center" +
                        selected
                      }
                    >
                      {s.character ? (
                        <Text class={heading}>{Array.from(f().title)[0]}</Text>
                      ) : (
                        <Glyph name="bookmark" size={12} />
                      )}
                    </View>
                    <View class="flex-1 gap-0.5">
                      <Text class={heading + " line-clamp-1"}>{f().title}</Text>
                      <Text
                        class="text-[11px] line-clamp-1"
                        style={{ color: theme(p).secondary }}
                      >
                        {detail()}
                      </Text>
                    </View>
                    <Text
                      class="rounded px-1.5 py-1 bg-[#97897316] text-[10px]"
                      style={{ color: theme(p).secondary }}
                    >
                      {tag()}
                    </Text>
                  </Button>
                  <Icon
                    name="trash"
                    label={"删除" + s.label + f().title}
                    id={"loreRemove-" + i()}
                    run={() => s.remove(item())}
                  />
                </View>
              );
            }}
          </Each>
        </View>
      </Scroll>
    </View>
  );
}
function Tree(p: LoreProps) {
  const s = p.s,
    span = signal(384),
    width = signal(160),
    over = signal("");
  const size = () => Math.min(width(), Math.max(126, span() - 190));
  let origin = 160;
  const groups = computed(() => {
    const map = new Map(
      s.groups().map((g) => [g.key, { group: g, items: [] as LoreItem[] }]),
    );
    for (const item of s.matches()) {
      const key =
        typeof item === "object"
          ? loreGroup(s.book, s.kind, item).key
          : loose.key;
      map.get(key)?.items.push(item);
    }
    return [...map.values()].filter(
      (v) =>
        v.items.length ||
        (!s.query().trim() && (v.group.key !== loose.key || map.size === 1)),
    );
  });
  const closed = (g: LoreGroup) =>
    !s.query().trim() && s.collapsed().includes(g.key);
  function toggle(g: LoreGroup) {
    s.collapsed.set(
      closed(g)
        ? s.collapsed().filter((k) => k !== g.key)
        : [...s.collapsed(), g.key],
    );
  }
  type Mode = { title: string; group?: LoreGroup; item?: LoreItem };
  const modal = signal<Mode | null>(null),
    name = signal("");
  function dialog(group?: LoreGroup, item?: LoreItem) {
    if (!s.flush()) return;
    name.set(
      group?.title ??
        (item === undefined ? "" : loreForm(s.book, s.kind, item).title),
    );
    modal.set({
      title: group || item !== undefined ? "重命名" : "新建分组",
      group,
      item,
    });
  }
  function confirm() {
    const m = modal();
    if (!m || s.composing() || !name().trim()) return;
    if (m.item !== undefined) {
      if (!s.items().includes(m.item)) return;
      s.pick(m.item);
      s.change("title", name());
      if (!s.save()) return;
    } else if (!s.updateGroup(m.group, name())) return;
    modal.set(null);
  }
  const payload = (item: LoreItem) =>
    s.query().trim()
      ? undefined
      : "lore/" +
        s.kind +
        "/" +
        s.book.localBookId +
        "/" +
        p.app.session.repo.current() +
        "/" +
        s.items().indexOf(item);
  function drop(g: LoreGroup, v: unknown) {
    over.set("");
    if (typeof v !== "string") return;
    const item = s.items()[Number(v.split("/").pop())];
    if (item !== undefined && payload(item) === v) s.move(item, g);
  }
  return (
    <View
      class="flex-1"
      onLayout={(e) => span.set(Math.floor(e.bounds.size.width))}
    >
      {s.character ? (
        <View class="flex-row border-b border-[#908a8126] h-[38px] pt-1.5 px-3 gap-1 items-center">
          {[false, true].map((graph) => (
            <Button
              class={"h-[31px] border-b-2 px-3.5 justify-center" + feedback}
              style={{
                borderColor:
                  s.graph() === graph ? theme(p).accent : "transparent",
              }}
              selected={s.graph() === graph}
              testID={graph ? "loreGraph" : "loreProfile"}
              onPress={() => {
                if (s.graph() === graph || !p.app.closing.flush()) return;
                s.stop();
                s.message.set("");
                s.graph.set(graph);
              }}
            >
              <Text
                style={{
                  fontFamily: interfaceFont,
                  fontSize: 13,
                  fontWeight: s.graph() === graph ? 600 : 400,
                  color:
                    s.graph() === graph ? theme(p).ink : theme(p).secondary,
                }}
              >
                {graph ? "关系图" : "资料"}
              </Text>
            </Button>
          ))}
        </View>
      ) : null}
      {s.character && s.graph() ? (
        <WritingLoreCanvas {...p} />
      ) : (
        <View class="flex-1 flex-row">
          <LoreFormView {...p} />
          <View
            class="w-1 hover:bg-[#8a584666]"
            style={{ cursor: "col-resize" }}
            onPanStart={() => (origin = size())}
            onPanEnd={(e) =>
              width.set(
                e.cancelled
                  ? origin
                  : Math.min(
                      span() - 180,
                      Math.max(136, origin - e.translation.x),
                    ),
              )
            }
          />
          <View class="border-l border-[#908a8126]" style={{ width: size() }}>
            <View class="h-[43px] flex-row items-center gap-1 pl-2 pr-1 border-b border-[#908a8126]">
              <Search {...p} />
              <Icon
                name="folder"
                label="新建分组"
                id="loreGroupAdd"
                run={() => dialog()}
              />
              <Icon
                name="plus"
                label={"新建" + s.label}
                id="loreAdd"
                run={() => s.add()}
              />
            </View>
            <View class="h-7 px-2 flex-row items-center bg-[#7c746408]">
              <Text class={muted + " flex-1"}>{s.label}列表</Text>
              <Icon
                name="sort"
                label="展开或收起全部分组"
                run={() => {
                  s.query.set("");
                  s.collapsed.set(
                    s.collapsed().length ? [] : s.groups().map((g) => g.key),
                  );
                }}
              />
            </View>
            <Scroll class="flex-1" testID="loreList">
              <View class="py-1">
                {!groups().length ? (
                  <Text class={muted + " p-2"}>未找到匹配的{s.label}</Text>
                ) : null}
                <Each of={groups()}>
                  {(v, i) => {
                    const g = () => v().group;
                    const menu = () =>
                      g().key === loose.key ? dialog() : dialog(g());
                    return (
                      <View>
                        <View
                          class={
                            "group flex-row h-10 items-center hover:bg-[#87807116]" +
                            (over() === g().key ? selected : "")
                          }
                          testID={"loreGroup-" + i()}
                          onContextMenu={menu}
                          onDragOver={() => over.set(g().key)}
                          onDragLeave={() => over.set("")}
                          onDrop={(e) => drop(g(), e.value)}
                        >
                          <Button
                            class={
                              "pl-3 flex-row flex-1 items-center gap-1.5 h-10" +
                              feedback
                            }
                            accessibilityLabel={"展开或收起 · " + g().title}
                            onPress={() => toggle(g())}
                          >
                            <Glyph
                              name={closed(g()) ? "folder" : "folderOpen"}
                              size={14}
                            />
                            <Text
                              class={ink + " flex-1 line-clamp-1"}
                              style={{ fontFamily: interfaceFont }}
                            >
                              {g().title}
                            </Text>
                          </Button>
                          <View
                            class="absolute right-1 flex-row rounded opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                            style={{ backgroundColor: theme(p).surface }}
                          >
                            <Icon
                              name="plus"
                              id={"loreAdd-" + i()}
                              label={"新建" + s.label + " · " + g().title}
                              run={() => s.add(g())}
                            />
                            {g().key !== loose.key ? (
                              <Icon
                                name="ellipsis"
                                id={"loreGroupEdit-" + i()}
                                label={"管理分组" + g().title}
                                run={menu}
                              />
                            ) : null}
                          </View>
                        </View>
                        <Each of={closed(g()) ? [] : v().items}>
                          {(item, j) => {
                            const title = () => {
                              p.app.session.data();
                              return loreForm(s.book, s.kind, item()).title;
                            };
                            const id = () => i() + "-" + j(),
                              menu = () => dialog(undefined, item());
                            return (
                              <View
                                class={
                                  "group flex-row items-center h-[39px]" +
                                  (s.active() === item()
                                    ? selected
                                    : " hover:bg-[#87807116]")
                                }
                                testID={"loreRow-" + id()}
                                dragValue={payload(item())}
                                onContextMenu={menu}
                                onDrop={(e) => drop(g(), e.value)}
                              >
                                <Button
                                  class={
                                    "pl-6 flex-row flex-1 gap-1.5 items-center h-[39px]" +
                                    feedback
                                  }
                                  testID={"loreItem-" + id()}
                                  onPress={() => s.pick(item())}
                                  selected={s.active() === item()}
                                >
                                  <Glyph
                                    name={s.character ? "users" : "bookmark"}
                                    size={12}
                                  />
                                  <Text
                                    class={ink + " flex-1 line-clamp-1"}
                                    style={{ fontFamily: interfaceFont }}
                                  >
                                    {title()}
                                  </Text>
                                </Button>
                                <View
                                  class="absolute right-1 flex-row rounded opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                                  style={{ backgroundColor: theme(p).surface }}
                                >
                                  <Icon
                                    name="ellipsis"
                                    id={"loreEdit-" + id()}
                                    label={"管理" + s.label + title()}
                                    run={menu}
                                  />
                                </View>
                              </View>
                            );
                          }}
                        </Each>
                      </View>
                    );
                  }}
                </Each>
              </View>
            </Scroll>
          </View>
        </View>
      )}
      {modal() ? (
        <View class="absolute inset-0 bg-[#13100a33] justify-center p-4">
          <View class="rounded-lg gap-3 p-4 bg-[#fffefa] dark:bg-[#342f28]">
            <Text class={heading}>{modal()!.title}</Text>
            <Input
              autoFocus
              selectTextOnFocus
              testID="loreDialogInput"
              class={input + " h-9"}
              value={name()}
              placeholder="输入名称"
              onChange={(e) => name.set(e.value)}
              onCompositionChange={(e) => composition(p, e.composing)}
              onSubmit={confirm}
            />
            <View class="flex-row flex-wrap justify-end gap-2">
              {modal()?.item !== undefined || modal()?.group ? (
                <Action
                  compact
                  label={modal()?.group ? "删除分组" : "删除" + s.label}
                  testID="loreDelete"
                  tone="danger"
                  run={() => {
                    const m = modal()!;
                    modal.set(null);
                    if (m.group) s.removeGroup(m.group);
                    else if (m.item !== undefined) s.remove(m.item);
                  }}
                />
              ) : null}
              <Action compact label="取消" run={() => modal.set(null)} />
              <Action
                compact
                label="确定"
                testID="loreDialogSave"
                tone="primary"
                disabled={!name().trim() || s.composing()}
                run={confirm}
              />
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}
function Body(p: LoreProps) {
  const s = p.s;
  if (!s.workflow) cleanup(p.app.closing.beforeLeave(s.flush));
  cleanup(() => {
    if (!s.composing()) s.flush();
    else composition(p, false);
    s.stop();
    s.question.set(null);
  });
  return (
    <View class="flex-1">
      {s.workflow ? (
        <View class="flex-1">
          <AssetList {...p} />
          <LoreFormView {...p} />
        </View>
      ) : (
        <Tree {...p} />
      )}
      {s.message() ? (
        <Overlay
          class="absolute left-3 right-3 top-0 items-center"
          style={{ pointerEvents: "box-none" }}
        >
          <TopCard class="max-w-full flex-row items-center px-3 py-2 gap-2 rounded-lg border border-[#97897333] bg-[#fffefa] dark:bg-[#342f28]">
            <Text class={muted + " shrink"}>{s.message()}</Text>
            {!s.workflow && s.dirty() ? (
              <Action label="取消编辑" compact run={s.discard} />
            ) : null}
            <Icon name="close" label="关闭提示" run={() => s.message.set("")} />
          </TopCard>
        </Overlay>
      ) : null}
      {s.question() ? (
        <Overlay class="absolute inset-0 items-center px-4 bg-[#19151044]">
          <TopCard
            class="rounded-lg bg-[#fffefa] dark:bg-[#342f28] gap-3 p-4"
            style={{ width: "100%", maxWidth: 420, maxHeight: "95%" }}
          >
            <Text class={heading}>{s.question()!.label}</Text>
            <Scroll style={{ flexShrink: 1 }}>
              <Text class={ink}>{s.question()!.detail}</Text>
            </Scroll>
            <View class="flex-row justify-end gap-2">
              <Action
                compact
                label="取消"
                testID="loreKeep"
                run={() => s.question.set(null)}
              />
              <Action
                compact
                tone={
                  s.question()!.label.startsWith("删除")
                    ? "destructive"
                    : "primary"
                }
                label={s.question()!.label}
                testID="loreConfirm"
                run={() => {
                  const q = s.question();
                  s.question.set(null);
                  q?.run();
                }}
              />
            </View>
          </TopCard>
        </Overlay>
      ) : null}
    </View>
  );
}
export function WritingLore(p: {
  app: ApplicationState;
  kind: LoreKind;
  mode: "side" | "popout" | "workflow";
}) {
  const s = computed(() =>
    p.app.writingLore.editor(p.kind, p.mode === "workflow"),
  );
  return (
    <View class="flex-1" testID="writingLore">
      <Each of={[s()]} key={(editor) => editor}>
        {(editor) => (
          <Body app={p.app} s={editor()} popout={p.mode === "popout"} />
        )}
      </Each>
    </View>
  );
}
