import { interfaceFont } from "../ui/typography";
import { Scroll, Text, View, signal, windowSize } from "nsh";
import { Button, Dialog, Input, Select } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action, feedback } from "../ui/Action";
import { BookIcon } from "./BookArt";
import {
  lineTitle,
  lineTypes,
  nodeTypes,
  lineRelations,
  nodeRelations,
  matches,
  type StoryId,
} from "../core/stories";

const ink = " text-[#352d24] dark:text-[#f4eee5]";
const field =
  "border border-[#aa9c8777] dark:border-[#8e8170] rounded-md bg-[#fffefa] dark:bg-[#292723]";
const label = "text-[13px] font-bold text-[#655e56] dark:text-[#d3cbbe]";
const wrap = "flex-row flex-wrap gap-2 items-center";
const row =
  "flex-row items-center h-8 px-3 rounded hover:bg-[#ac71561f] focus:bg-[#ac71561f] selected:font-bold text-sm" +
  ink;
type Choice = { id: StoryId; title: string };
const options = (obj: Record<string, string>): Choice[] =>
  Object.entries(obj).map(([id, title]) => ({ id, title }));
function pick(
  key: string,
  items: Choice[],
  value: StoryId | null | undefined,
  change: (id: string) => void,
  placeholder = "请选择",
) {
  const title = items.find((it) => matches(it.id, value))?.title;
  return (
    <Select
      testID={key}
      items={items.map((it) => ({ value: String(it.id), title: it.title }))}
      value={value == null ? null : String(value)}
      placeholder={placeholder}
      disabled={!items.length}
      onChange={(e) => change(e.value ?? "")}
      cover={false}
      align="start"
      placement="bottom"
      popupClass={"p-1 shadow-lg " + field}
      popupStyle={{ minWidth: 180, maxHeight: 218 }}
      itemClass={row}
      trigger={
        <View class={"flex-row items-center px-3 gap-1 h-9 " + field}>
          <Text class={"flex-1 text-sm line-clamp-1" + ink}>
            {title ?? placeholder}
          </Text>
          <BookIcon icon="arrow" size={11} />
        </View>
      }
    />
  );
}
export function StoryForm(p: { app: ApplicationState }) {
  const m = p.app.relations.stories;
  const s = m.working,
    n = m.node,
    l = m.line;
  const selected = () => p.app.assistant.selection.current();
  const compact = () => windowSize().width < 650;
  const columns = () => (compact() ? "gap-3" : "flex-row gap-4");
  const column = () => (compact() ? "gap-1.5" : "flex-1 gap-1.5");
  const open = signal(""),
    query = signal(""),
    edge = signal(""),
    desc = signal(""),
    relation = signal(n() ? "link" : "drive"),
    event = signal("");
  const lines = () =>
    s().storylines.map((o) => ({ id: o.id, title: lineTitle(o) }));
  const others = () =>
    n()
      ? s().storylineNodes.filter((o) => o.id !== n()?.id)
      : lines().filter((o) => o.id !== l()?.id);
  const binding = () =>
    s().plotBindings.filter((b) => matches(b.storylineNodeId, n()?.id));
  const editText = (fields: Record<string, unknown>) => {
    Object.assign(n() ?? l()!, fields);
    m.msg.set("");
    m.confirm.set(false);
  };
  const input = (
    key: string,
    value: () => string | undefined,
    placeholder: string,
    set: (v: string) => void,
    multi = false,
  ) => (
    <Input
      testID={key}
      class={(multi ? "h-20 py-2 " : "h-9 ") + "text-sm px-3 " + field + ink}
      multiline={multi}
      placeholder={placeholder}
      value={value() ?? ""}
      onChange={(e) => set(e.value)}
    />
  );
  const choices = (
    title: string,
    items: Choice[],
    values: StoryId[] | undefined,
    change: (ids: StoryId[]) => void,
  ) => {
    const ids = values ?? [];
    const display = ids
      .map((id) => items.find((o) => matches(o.id, id))?.title ?? "已移除")
      .join("、");
    const visible = items.filter((o) =>
      o.title.toLowerCase().includes(query().toLowerCase()),
    );
    return (
      <View class={column()}>
        <Text class={label}>{title}</Text>
        <Button
          accessibilityLabel={"选择" + title}
          class={"flex-row items-center h-9 px-3 gap-2 " + field + feedback}
          onPress={() => {
            query.set("");
            open.set(open() === title ? "" : title);
          }}
        >
          <Text class={"text-sm flex-1 line-clamp-1" + ink}>
            {display || "请选择"}
          </Text>
          <BookIcon icon="arrow" size={11} />
        </Button>
        {open() === title ? (
          <View class="gap-1">
            {items.length > 8
              ? input(
                  "storySearch",
                  () => query(),
                  "搜索" + title,
                  (v) => query.set(v),
                )
              : null}
            {!visible.length ? <Text class={label}>暂无可选项</Text> : null}
            <Scroll style={{ maxHeight: 170 }}>
              {visible.map((o) => {
                const checked = ids.some((id) => matches(id, o.id));
                return (
                  <Button
                    accessibilityLabel={title + " · " + o.title}
                    selected={checked}
                    class={row + feedback}
                    onPress={() =>
                      change(
                        checked
                          ? ids.filter((id) => !matches(id, o.id))
                          : [...ids, String(o.id)],
                      )
                    }
                  >
                    <Text class={"text-sm line-clamp-1" + ink}>
                      {(checked ? "✓ " : "　") + o.title}
                    </Text>
                  </Button>
                );
              })}
            </Scroll>
            <View class={wrap}>
              <Action label="完成选择" compact run={() => open.set("")} />
              {ids.length ? (
                <Action compact label={"清空" + title} run={() => change([])} />
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
    );
  };
  const relationOptions = () => (n() ? nodeRelations : lineRelations);
  const outgoing = () =>
    n()
      ? s().storylineNodeRelations.filter((e) => matches(e.fromNodeId, n()?.id))
      : s().storylineRelations.filter((e) =>
          matches(e.fromStorylineId, l()?.id),
        );
  return (
    <Dialog
      open={!!m.draft()}
      onOpenChange={(e) => {
        if (!e.open) m.cancel();
      }}
      backdropClass="bg-[#00000066]"
      class="m-auto rounded-lg border border-[#98867044] bg-[#f3f0ea] dark:bg-[#282722] shadow-lg"
      style={{
        width: Math.min(760, windowSize().width - 24),
        height: Math.min(836, windowSize().height - 32),
      }}
    >
      <View class="h-12 px-4 flex-row gap-3 items-center border-b border-[#998e7840]">
        <View class="w-1 h-4 rounded bg-[#7a3028]" />
        <Text
          class={"text-lg font-bold flex-1" + ink}
          style={{ fontFamily: interfaceFont }}
        >
          {(m.draft()?.added ? "新建" : "编辑") + (n() ? "节点" : "故事线")}
        </Text>
        <Button
          class={
            "w-7 h-7 items-center justify-center hover:bg-[#998e7823]" +
            feedback
          }
          accessibilityLabel="关闭编辑"
          onPress={m.cancel}
        >
          <BookIcon icon="close" size={13} />
        </Button>
      </View>
      <Scroll class="flex-1" testID="storyForm">
        <View class="p-4 gap-3.5">
          <View class="gap-1.5">
            <Text class={label}>{n() ? "节点名称" : "故事线名称"}</Text>
            {input(
              "storyName",
              () => n()?.title ?? lineTitle(l()),
              "例如：梦境篡改主线",
              (title) => editText({ title }),
            )}
          </View>
          <View class={columns()}>
            <View class={column()}>
              <Text class={label}>{n() ? "节点类型" : "故事线类型"}</Text>
              {n()
                ? pick(
                    "storyType",
                    options(nodeTypes),
                    n()?.nodeType ?? "plot",
                    (nodeType) => m.update({ nodeType }),
                  )
                : pick(
                    "storyType",
                    options(lineTypes),
                    l()?.lineType ?? "main",
                    (lineType) => m.update({ lineType }),
                  )}
            </View>
            <View class={column()}>
              <Text class={label}>{n() ? "所属故事线" : "状态"}</Text>
              {n()
                ? pick(
                    "storyParent",
                    lines(),
                    n()?.storylineId,
                    (storylineId) => m.update({ storylineId }),
                  )
                : pick(
                    "storyStatus",
                    options({
                      active: "进行中",
                      pending: "待展开",
                      closed: "已完成",
                    }),
                    l()?.status ?? "active",
                    (status) => m.update({ status }),
                  )}
            </View>
          </View>
          <View class="gap-1.5">
            <Text class={label}>{n() ? "事件摘要" : "故事线概述"}</Text>
            {input(
              "storySummary",
              () => n()?.summary ?? l()?.summary,
              "这个节点承载的剧情变化、目标或线索",
              (summary) => editText({ summary }),
              true,
            )}
          </View>
          {n() ? (
            <View class="gap-3.5">
              <View class={columns()}>
                {choices(
                  "关联角色",
                  m.refs("角色"),
                  n()?.characterIds,
                  (characterIds) => m.update({ characterIds }),
                )}
                <View class={column()}>
                  <Text class={label}>关联地点</Text>
                  {input(
                    "storyPlace",
                    () => n()?.location,
                    "地点或场景",
                    (location) => editText({ location }),
                  )}
                </View>
              </View>
              <View class={columns()}>
                {choices(
                  "关联章节",
                  m.chapters(),
                  n()?.chapterIds,
                  (chapterIds) => m.update({ chapterIds }),
                )}
                {choices(
                  "关联设定",
                  m.refs("设定"),
                  n()?.settingIds,
                  (settingIds) => m.update({ settingIds }),
                )}
              </View>
              <View class="gap-1.5">
                <Text class={label}>绑定正文锚点</Text>
                <View class="flex-row items-center gap-2">
                  <View class="flex-1">
                    {pick(
                      "storyEvent",
                      [
                        { id: "", title: "未绑定时间节点" },
                        ...m.refs("时间线"),
                      ],
                      event(),
                      (v) => event.set(v),
                    )}
                  </View>
                  <Action
                    compact
                    label="添加绑定"
                    run={() => m.bind(selected(), event())}
                  />
                </View>
                <Text class={"text-xs line-clamp-2" + ink}>
                  {selected()
                    ? selected()!.body.slice(selected()!.start, selected()!.end)
                    : "未绑定正文选区"}
                </Text>
                {binding().map((b) => (
                  <View class="flex-row items-center gap-2">
                    <Text class={"flex-1 text-xs line-clamp-2" + ink}>
                      {b.anchorText ||
                        m
                          .refs("时间线")
                          .find((t) => matches(t.id, b.timelineEventId))
                          ?.title ||
                        "正文锚点"}
                    </Text>
                    <Action compact label="解除绑定" run={() => m.unbind(b)} />
                  </View>
                ))}
              </View>
              <View class={columns()}>
                {choices(
                  "前置节点",
                  others(),
                  n()?.predecessorNodeIds,
                  (predecessorNodeIds) => m.update({ predecessorNodeIds }),
                )}
                {choices(
                  "后置节点",
                  others(),
                  n()?.successorNodeIds,
                  (successorNodeIds) => m.update({ successorNodeIds }),
                )}
              </View>
              <View class="gap-1.5">
                <Text class={label}>标签</Text>
                {input(
                  "storyTags",
                  () => n()?.tags?.join(" "),
                  "用空格或逗号分隔",
                  (v) => editText({ tags: v.split(/[，,\s]/) }),
                )}
              </View>
            </View>
          ) : (
            <View class="gap-3">
              <View class={columns()}>
                <View class={column()}>
                  <Text class={label}>目标</Text>
                  {input(
                    "storyGoal",
                    () => l()?.goal,
                    "故事目标",
                    (goal) => editText({ goal }),
                  )}
                </View>
                <View class={column()}>
                  <Text class={label}>冲突</Text>
                  {input(
                    "storyConflict",
                    () => l()?.conflict,
                    "主要冲突",
                    (conflict) => editText({ conflict }),
                  )}
                </View>
              </View>
              <View class={columns()}>
                {choices(
                  "关键角色",
                  m.refs("角色"),
                  l()?.keyCharacterIds,
                  (keyCharacterIds) => m.update({ keyCharacterIds }),
                )}
                <View class={column()}>
                  <Text class={label}>重要程度</Text>
                  {pick(
                    "storyImportance",
                    [1, 2, 3, 4, 5].map((i) => ({ id: i, title: String(i) })),
                    l()?.importance ?? 3,
                    (v) => m.update({ importance: Number(v) }),
                  )}
                </View>
              </View>
              <View class={columns()}>
                <View class={column()}>
                  <Text class={label}>起始章节</Text>
                  {pick(
                    "storyFirst",
                    [{ id: "", title: "未设置" }, ...m.chapters()],
                    l()?.firstChapterId ?? "",
                    (id) => m.update({ firstChapterId: id || null }),
                  )}
                </View>
                <View class={column()}>
                  <Text class={label}>揭晓章节</Text>
                  {pick(
                    "storyReveal",
                    [{ id: "", title: "未设置" }, ...m.chapters()],
                    l()?.revealChapterId ?? "",
                    (id) => m.update({ revealChapterId: id || null }),
                  )}
                </View>
              </View>
              {choices(
                "关联时间节点",
                m.refs("时间线"),
                s()
                  .timelineLinks.filter((t) => matches(t.storylineId, l()?.id))
                  .map((t) => t.eventId),
                (ids) => {
                  const id = l()!.id;
                  s().timelineLinks = s().timelineLinks.filter(
                    (t) =>
                      !matches(t.storylineId, id) &&
                      !ids.some((x) => matches(x, t.eventId)),
                  );
                  s().timelineLinks.push(
                    ...ids.map((eventId) => ({
                      eventId,
                      storylineId: String(id),
                    })),
                  );
                  m.changed();
                },
              )}
            </View>
          )}
          {others().length ? (
            <View class="gap-2">
              <Text class={label}>关联连线</Text>
              {outgoing().map((e, i) => (
                <View class="gap-1">
                  <View class="flex-row items-center gap-2">
                    <Text class={"flex-1 text-sm line-clamp-1" + ink}>
                      →{" "}
                      {
                        others().find((o) =>
                          matches(
                            o.id,
                            "toNodeId" in e ? e.toNodeId : e.toStorylineId,
                          ),
                        )?.title
                      }
                    </Text>
                    <View class="w-28">
                      {pick(
                        "edgeKind-" + i,
                        options(relationOptions()),
                        e.relationType,
                        (t) => {
                          e.relationType = t;
                          m.changed();
                        },
                      )}
                    </View>
                    <Action
                      compact
                      label="断开连线"
                      run={() => m.disconnect(e)}
                    />
                  </View>
                  {input(
                    "edgeNote-" + i,
                    () => e.description,
                    "连线说明",
                    (v) => {
                      e.description = v;
                    },
                  )}
                </View>
              ))}
              <View class={columns()}>
                <View class={column()}>
                  {pick(
                    "storyTarget",
                    others(),
                    edge(),
                    (v) => edge.set(v),
                    "选择关联目标",
                  )}
                </View>
                <View class={column()}>
                  {pick(
                    "storyRelation",
                    options(relationOptions()),
                    relation(),
                    (v) => relation.set(v),
                  )}
                </View>
              </View>
              <View class="flex-row gap-2 items-center">
                <View class="flex-1">
                  {input(
                    "storyEdge",
                    () => desc(),
                    "连线说明",
                    (v) => desc.set(v),
                  )}
                </View>
                <Action
                  label="添加连线"
                  run={() => {
                    m.connect(edge(), relation(), desc());
                    if (!m.msg()) {
                      edge.set("");
                      desc.set("");
                    }
                  }}
                />
              </View>
            </View>
          ) : null}
        </View>
      </Scroll>
      {m.msg() || m.confirm() ? (
        <Text class="px-4 pt-2 text-sm text-[#943925] dark:text-[#ffc4a3]">
          {m.msg() ||
            (n()
              ? "将一并删除该节点的连线和正文绑定。"
              : "将解除这条故事线的连线及时间节点关联。")}
        </Text>
      ) : null}
      <View class="flex-row flex-wrap gap-2 p-3 border-t border-[#998e7840]">
        {!m.draft()?.added ? (
          <Action
            tone="danger"
            compact={compact()}
            label={
              (m.confirm() ? "确认删除" : "删除") + (n() ? "节点" : "故事线")
            }
            run={m.remove}
          />
        ) : null}
        <View class="flex-1" />
        <Action compact={compact()} label="取消" run={m.cancel} />
        {n() ? (
          <Action
            compact={compact()}
            label="保存草稿"
            run={() => m.save("draft")}
          />
        ) : null}
        <Action
          tone="primary"
          compact={compact()}
          label={n() ? "保存并更新导图" : "保存故事线"}
          run={() => m.save(n() ? "active" : undefined)}
        />
      </View>
    </Dialog>
  );
}
