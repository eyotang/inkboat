import { interfaceFont } from "../ui/typography";
import { Scroll, Text, View, cleanup, signal, computed } from "nsh";
import { Button, Input, Select } from "nsh/base";
import { dark, feedback } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";
import { themes } from "../core/skin";
import type { Card } from "../core/cards";
import { worldTypes } from "../core/world";
import {
  branchTitle,
  rootTitle,
  virtual,
  type ReferenceKind,
} from "../core/referenceTree";
import {
  referenceText,
} from "../core/referenceTreeText";
import type { ApplicationState } from "../state/application";
import type { ReferenceTreeState } from "../state/referenceTree";
import {
  ReferenceTreeDialog,
  ReferenceTreeReview,
} from "./ReferenceTreeDialogs";

import { ReferenceTreeEditing } from "./ReferenceTreeEditing";

type Props = {
  app: ApplicationState;
  kind: ReferenceKind;
  mode: "side" | "popout";
};
type Part = { app: ApplicationState; m: ReferenceTreeState; tight?:()=>boolean };
const theme = (app: ApplicationState) =>
  themes[dark() ? "dark" : app.desk.prefs().paperTone];
const rule = "border-[#908a8126]";
const font = interfaceFont;
const muted = (app: ApplicationState) => ({
  color: theme(app).secondary,
  fontFamily: font,
});
const main = (app: ApplicationState) => ({
  color: theme(app).ink,
  fontFamily: font,
});

function TreeList(p: Part) {
  const { app, m } = p;
  const outline = m.kind === "大纲";
  const addFolder = "新建" + branchTitle(m.kind);
  const add = "新建" + m.kind;
  let last: { item: Card; time: number } | undefined;
  const hovering = signal<string>("");
  const ico = (icon: IconName, label: string, cb: () => void, id?: string) => (
    <Button
      class={
        "h-7 w-[21px] rounded items-center justify-center hover:bg-[#91837421]" +
        feedback
      }
      accessibilityLabel={label}
      testID={id}
      onPress={cb}
    >
      <Glyph
        name={icon}
        size={icon === "plus" ? 13 : 15}
        color={theme(app).secondary}
      />
    </Button>
  );
  return (
    <View class="flex-1">
      <View
        class={"flex-row items-center px-2 gap-1 h-[43px] border-b " + rule}
      >
        <View
          class={
            "flex-1 flex-row items-center rounded border px-1.5 h-[27px] border-[#93837544] bg-[#ffffff88] dark:bg-[#11111133]"
          }
        >
          <Input
            class="flex-1 text-xs h-6"
            style={main(app)}
            testID="ref-search"
            placeholder={"搜索" + m.kind + "..."}
            value={m.query()}
            onChange={(e) => m.search(e.value)}
          />
          {m.query() ? (
            <Button onPress={() => m.search("")} accessibilityLabel="清除搜索">
              <Glyph name="close" size={10} />
            </Button>
          ) : (
            <Glyph name="search" size={11} color={theme(app).secondary} />
          )}
        </View>
        {ico("folder", addFolder, () => m.newFolder(), "ref-" + addFolder)}
        {ico("plus", add, () => m.add(), "ref-" + add)}
      </View>
      <View class="h-7 px-2.5 items-center flex-row bg-[#7c746408]">
        <Text class="text-xs flex-1" style={muted(app)}>
          {outline ? "目录" : "设定分组"}
        </Text>
        <Button
          class={"w-6 h-6 items-center justify-center" + feedback}
          accessibilityLabel="展开或收起全部分组"
          onPress={() => {
            const expand = m.rows().some((f) => m.collapsed(f.id));
            m.search("");
            for (const f of m.rows())
              if (m.collapsed(f.id) === expand) m.toggle(f.id);
          }}
        >
          <Glyph name="filter" size={12} color={theme(app).secondary} />
        </Button>
      </View>
      <Scroll class="flex-1">
        <View class="py-1">
          {!m.visible().length && m.query().trim() ? (
            <Text class="p-3 text-xs" style={muted(app)}>
              未找到匹配的{m.kind}
            </Text>
          ) : null}
          <Each of={m.visible()}>
            {(row, i) => {
              const id = () => row().id;
              const depth = () => Math.min(row().depth, 3) * 10;
              const menu = () => m.open(id());
              return (
                <View>
                  <View
                    class="group flex-row items-center h-[43px] hover:bg-[#87807116]"
                    style={{
                      paddingLeft: 16 + depth(),
                      backgroundColor:
                        hovering() === id()
                          ? theme(app).accent + "20"
                          : undefined,
                    }}
                    testID={"ref-branch-" + i()}
                    onContextMenu={(e) => m.open(id(), "menu", e.pagePosition)}
                    dragValue={id() === virtual ? undefined : m.payload(id())}
                    onDragOver={() => hovering.set(id())}
                    onDragLeave={() => hovering.set("")}
                    onDrop={(e) => {
                      hovering.set("");
                      m.drop(id(), e.value);
                    }}
                  >
                    <Button
                      class={
                        "h-[39px] flex-1 flex-row items-center gap-1.5 pr-2" +
                        feedback
                      }
                      accessibilityLabel={"展开或收起 · " + row().title}
                      onPress={() => m.toggle(id())}
                    >
                      <Glyph
                        name={m.collapsed(id()) ? "folder" : "folderOpen"}
                        color={theme(app).secondary}
                        size={14}
                      />
                      <Text
                        class="text-sm flex-1 line-clamp-1"
                        style={muted(app)}
                      >
                        {row().title || "未命名" + branchTitle(m.kind)}
                      </Text>
                    </Button>
                    <View
                      class="absolute right-1 flex-row opacity-0 group-hover:opacity-100 rounded"
                      style={{ backgroundColor: theme(app).surface }}
                    >
                      {ico(
                        "plus",
                        add + " · " + row().title,
                        () => m.add(id()),
                        "ref-add-" + i(),
                      )}
                      {id() !== virtual
                        ? ico(
                            "ellipsis",
                            "管理 · " + row().title,
                            menu,
                            "ref-manage-" + i(),
                          )
                        : null}
                    </View>
                  </View>
                  <Each of={row().items}>
                    {(item, j) => {
                      const selected = () => item() === m.active(),
                        menu = () => m.open(item());
                      const key = () => i() + "-" + j();
                      return (
                        <View
                          class="group flex-row items-center h-[39px]"
                          testID={"ref-file-" + key()}
                          dragValue={m.payload(item())}
                          onContextMenu={(e) =>
                            m.open(item(), "menu", e.pagePosition)
                          }
                          onDragOver={() => hovering.set(key())}
                          onDragLeave={() => hovering.set("")}
                          onDrop={(e) => {
                            hovering.set("");
                            m.drop(item(), e.value);
                          }}
                        >
                          <Button
                            class={
                              "h-[39px] flex-row items-center flex-1 pr-2 gap-1.5 hover:bg-[#87807116]" +
                              feedback
                            }
                            style={{
                              paddingLeft: 29 + depth(),
                              borderLeftWidth: 3,
                              borderLeftColor: selected()
                                ? theme(app).ink
                                : "transparent",
                              backgroundColor:
                                selected() || hovering() === key()
                                  ? theme(app).ink + "10"
                                  : undefined,
                            }}
                            selected={selected()}
                            testID={"ref-select-" + key()}
                            onPress={() => {
                              const now = Date.now(),
                                card = item();
                              if (
                                last?.item === card &&
                                now - last.time < 380
                              ) {
                                last = undefined;
                                m.open(card, "rename");
                              } else {
                                m.select(card);
                                last = { item: card, time: now };
                              }
                            }}
                          >
                            <Glyph
                              name={outline ? "note" : "bookmark"}
                              color={theme(app).secondary}
                              size={12}
                            />
                            <Text
                              class="text-sm flex-1 line-clamp-1"
                              style={selected() ? main(app) : muted(app)}
                            >
                              {item().title || "未命名" + m.kind}
                            </Text>
                          </Button>
                          <View
                            class="absolute right-1 opacity-0 group-hover:opacity-100 rounded"
                            style={{ backgroundColor: theme(app).surface }}
                          >
                            {ico(
                              "ellipsis",
                              "管理 · " + item().title,
                              menu,
                              "ref-more-" + key(),
                            )}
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
  );
}
function Choice(p: Part & { card: Card; group?: boolean }) {
  const { m, app } = p;
  const label = p.group ? "所属分组" : "设定类型";
  const key = () =>
    p.group ? m.parent(p.card) : String(m.active()?.world?.type ?? 5);
  const options = () =>
    p.group
      ? [
          { value: virtual, title: rootTitle(m.kind) },
          ...m
            .rows()
            .filter((f) => f.id !== virtual)
            .map((f) => ({ value: f.id, title: f.title })),
        ]
      : worldTypes.map((title, i) => ({ value: String(i), title }));
  return (
    <View class={p.tight?.()?"flex-row gap-2 items-center":"gap-1.5"}>
      <Text class="text-[13px]" style={muted(app)}>
        {label}
      </Text>
      <View class={p.tight?.()?"flex-1":"h-8"}>
        <Select
          accessibilityLabel={label}
          items={options()}
          value={key()}
          onChange={(e) => {
            if (e.value == null || p.card !== m.active()) return;
            if (p.group) m.reorder(p.card, e.value);
            else m.update(p.card, "type", e.value);
          }}
          cover={false}
          placement="bottom"
          align="start"
          popupStyle={{ minWidth: 128, maxHeight: 228 }}
          popupClass="p-1 rounded-lg border border-[#93837544] bg-[#fffefa] dark:bg-[#352f29] shadow-lg"
          itemClass="flex-row items-center h-8 px-3 rounded text-sm text-[#302820] dark:text-[#faf7ef] focus:bg-[#f3e6de] dark:focus:bg-[#594531] selected:font-bold"
          trigger={
            <View class="px-3 h-8 border border-[#93837580] bg-[#fffefa] dark:bg-[#2b2622] rounded flex-row items-center">
              <Text class="text-sm flex-1 line-clamp-1" style={main(app)}>
                {options().find((o) => o.value === key())?.title}
              </Text>
              <Glyph name="down" size={10} />
            </View>
          }
        />
      </View>
    </View>
  );
}
function Details(p: Part) {
  const { m, app } = p;
  const outline = m.kind === "大纲";
  const selected = computed(m.active);
  return (
    <View class="flex-1">
      <Each of={selected() ? [selected()!] : []} key={(c) => c}>
        {(item) => {
          return (
            <View class="flex-1">
              <View
                class={
                  "px-4 gap-2 flex-row items-center h-14 border-b " + rule
                }
              >
                <Input
                  class="flex-1 text-base font-bold h-[35px]"
                  style={main(app)}
                  testID="ref-title"
                  value={m.active()?.title ?? ""}
                  placeholder={outline ? "输入大纲标题..." : "输入设定名称..."}
                  onChange={(e) => m.update(item(), "title", e.value)}
                />
                <Button
                  class={"h-6 w-5 justify-center items-center" + feedback}
                  testID="ref-actions"
                  accessibilityLabel={m.kind + "操作"}
                  onPress={() => m.open(item())}
                >
                  <Glyph name="write" size={13} />
                </Button>
              </View>
              {!outline ? (
                <View class={p.tight?.()?"px-3 pt-2 gap-2":"px-4 pt-4 gap-4"}>
                  <Choice app={app} m={m} card={item()} tight={p.tight} />
                  <Choice app={app} m={m} card={item()} group tight={p.tight} />
                </View>
              ) : null}
              <View class="px-4 pt-3 pb-2 flex-row flex-wrap gap-1 items-center">
                <Text class={p.tight?.() || m.ai.canUndo()?"text-xs flex-1":"text-base flex-1"} style={muted(app)}>
                  {outline ? "大纲内容" : "设定详情"}
                </Text>
                <Button
                  class={
                    "h-[26px] rounded px-2.5 gap-1.5 bg-[#b4530919] hover:bg-[#b4530929] flex-row items-center" +
                    feedback
                  }
                  testID="ref-ai"
                  onPress={m.ai.prepare}
                >
                  <Glyph
                    name="wand"
                    size={12}
                    color={dark() ? "#efbd89" : "#a05317"}
                  />
                  <Text class="text-xs text-[#a05317] dark:text-[#efbd89]">
                    {outline ? "AI润色" : "AI生成"}
                  </Text>
                </Button>
                {m.ai.canUndo() ? (
                  <Button
                    class={"h-[26px] px-1 rounded" + feedback}
                    testID="ref-undo"
                    onPress={m.ai.undo}
                  >
                    <Text class="text-xs" style={muted(app)}>
                      撤销
                    </Text>
                  </Button>
                ) : null}
              </View>
              <ReferenceTreeEditing app={app} m={m} card={item()} />
            </View>
          );
        }}
      </Each>
      {!m.active() ? (
        <View class="flex-1 px-2 items-center justify-center">
          <Text class="text-sm text-center" style={muted(app)}>
            请选择左侧{m.kind}进行编辑
          </Text>
        </View>
      ) : null}
    </View>
  );
}
export function ReferenceTree(p: Props) {
  const m = p.app.referenceTrees[p.kind];
  const span = signal(384);
  const compact = () => span() < 332;
  const height=signal(580);
  const tight=()=>compact()||height()<525||span()-width()<195;
  const width = () =>
    Math.min(Math.max(150, m.width()), Math.max(132, span() - 182), 600);
  let origin = 0;
  cleanup(m.attach());
  return (
    <View
      class="flex-1"
      onLayout={(e) => {span.set(Math.floor(e.bounds.size.width));height.set(Math.floor(e.bounds.size.height))}}
    >
      <View class={compact() ? "flex-1 flex-col-reverse" : "flex-1 flex-row"}>
        <Details m={m} app={p.app} tight={tight} />
        <View
          class={compact() ? "border-b " + rule : "border-l " + rule}
          style={compact() ? { height: "40%" } : { width: width() }}
        >
          <TreeList m={m} app={p.app} />
          {!compact() ? (
            <View
              class="absolute top-0 bottom-0 -left-1 w-[6px] hover:bg-[#95634244]"
              style={{ cursor: "col-resize" }}
              onPanStart={() => (origin = width())}
              onPanEnd={(e) =>
                m.width.set(
                  e.cancelled
                    ? origin
                    : Math.min(
                        span() - 180,
                        Math.max(150, origin - e.translation.x),
                      ),
                )
              }
            />
          ) : null}
        </View>
      </View>
      {p.kind === "大纲" || m.notice() ? (
        <View class={"h-7 flex-row gap-2 px-3.5 items-center border-t " + rule}>
          <Text class={"text-xs flex-1 line-clamp-1"+(m.notice()?"":" text-right")} style={muted(p.app)}>
            {m.notice() ||
              (m.active()
                ? "字数: " +
                  Array.from(referenceText(m.active()!).replace(/\s/g, ""))
                    .length
                : "")}
          </Text>
        </View>
      ) : null}
      {m.command() ? <ReferenceTreeDialog app={p.app} m={m} /> : null}
      {m.ai.preview() ? (
        <ReferenceTreeReview app={p.app} m={m} floating={p.mode === "popout"} />
      ) : null}
    </View>
  );
}
