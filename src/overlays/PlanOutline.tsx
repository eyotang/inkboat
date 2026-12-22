import { Text, View, computed, signal } from "nsh";
import { Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import {
  readOutline,
  renameOutline,
  parseOutline,
  chapterDetails,
  outlineTarget,
  type Outline,
} from "../core/planOutline";
import { Action } from "../ui/Action";
import { PlanAnchors } from "./PlanAnchors";
import { heading, muted, serif, WritingField, accent } from "./PlanFields";

type Props = { m: ApplicationState["plans"] };
const line = "flex-row flex-wrap items-center gap-2";
const block = "gap-2 p-3 rounded-lg bg-[#f3efe7] dark:bg-[#37332e]";
const chapter = (n: number) => ({ title: "第" + n + "章", summary: "" });

function EditorField(p: {
  name: string;
  label: string;
  value: string;
  multi?: boolean;
  change: (s: string) => void;
}) {
  return (
    <View class="gap-1">
      <Text class={muted}>{p.label}</Text>
      <Input
        testID={"plan-" + p.name}
        accessibilityLabel={p.label}
        value={p.value}
        multiline={p.multi}
        placeholder={p.label}
        class="px-3 py-2 text-sm rounded-md border border-[#d7cebf] dark:border-[#70675d] bg-[#fffefa] dark:bg-[#302d28] text-[#302820] dark:text-[#faf7ef]"
        style={{ height: p.multi ? 84 : 38, fontFamily: serif }}
        onChange={(e) => p.change(e.value)}
      />
    </View>
  );
}

export function PlanOutline(p: Props) {
  const m = p.m;
  const outline = computed(() => {
    try {
      return readOutline(m.draft().outline);
    } catch {
      return null;
    }
  });
  const count = () =>
    outline()?.volumes.reduce((total, v) => total + v.chapters.length, 0) ?? 0;
  const target = () =>
    outline()?.volumes.reduce((sum, v) => sum + outlineTarget(v), 0) ?? 0;
  const editing = computed<boolean>(
    () => !!m.draft().outlinePosition && !!outline()?.volumes.length,
  );
  const vi = () =>
    Math.min(
      m.draft().outlinePosition?.[0] ?? 0,
      Math.max(0, (outline()?.volumes.length ?? 1) - 1),
    );
  const volume = () => outline()?.volumes[vi()];
  const ci = () =>
    Math.min(
      m.draft().outlinePosition?.[1] ?? 0,
      Math.max(0, (volume()?.chapters.length ?? 1) - 1),
    );
  const current = () => volume()?.chapters[ci()];
  const hasChapter = computed<boolean>(() => !!current());
  const hasAnchors = computed<boolean>(
    () =>
      !!(
        volume()?.chapterCount ||
        volume()?.chapterRange ||
        volume()?.stages?.length
      ),
  );
  const canRemove = () =>
    !!current() &&
    ((hasAnchors() &&
      !!(volume()?.chapterCount || volume()?.chapterRange?.max)) ||
      (volume()?.chapters.length ?? 0) > 1);
  // Keep the native inputs mounted while their text signals update.
  const hasHook = computed<boolean>(
    () => typeof outline()?.storyHook === "string",
  );
  const hasWorld = computed<boolean>(() => {
    const rows = outline()?.worldItems;
    return (
      Array.isArray(rows) && rows.every((item) => typeof item === "string")
    );
  });
  const page = () => Math.floor(ci() / 8) * 8;
  const pending = signal("");
  function select(v: number, c: number, doc?: Outline) {
    pending.set("");
    if (doc) doc.selectedVolumeId = doc.volumes[v]?.id;
    m.editOutline([v, c], doc);
  }
  function enter() {
    const doc = outline();
    if (!doc) return;
    if (!doc.volumes.length) {
      doc.title ||= m.draft().title || "";
      doc.volumes.push({
        title: "第一卷",
        summary: "",
        chapters: [chapter(1)],
      });
      select(0, 0, doc);
    } else
      select(
        Math.max(
          0,
          doc.volumes.findIndex((v) => v.id === doc.selectedVolumeId),
        ),
        0,
      );
  }
  function change(
    field:
      | "book"
      | "volume"
      | "summary"
      | "title"
      | "chapter"
      | "hook"
      | "world",
    text: string,
  ) {
    const doc = readOutline(m.draft().outline),
      v = doc.volumes[vi()];
    if (field === "book") {
      renameOutline(doc, text);
    } else if (field === "hook") doc.storyHook = text;
    else if (field === "world") doc.worldItems = text.split("\n");
    else if (field === "volume") v.title = text;
    else if (field === "summary") v.summary = text;
    else {
      const c = v.chapters[ci()];
      if (c[field === "title" ? "title" : "summary"] === text) return;
      c[field === "title" ? "title" : "summary"] = text;
      c.expanded = false;
    }
    select(vi(), ci(), doc);
  }
  function add(group: boolean) {
    const doc = readOutline(m.draft().outline),
      target = chapter(count() + 1);
    if (group) {
      let index = doc.volumes.length + 1;
      while (doc.volumes.some((v) => v.title === "第" + index + "卷")) index++;
      doc.volumes.push({
        title: "第" + index + "卷",
        summary: "",
        chapters: [target],
      });
      select(doc.volumes.length - 1, 0, doc);
    } else {
      const v = doc.volumes[vi()];
      v.chapters.push(target);
      select(vi(), v.chapters.length - 1, doc);
    }
  }
  function remove() {
    const doc = readOutline(m.draft().outline);
    if (pending() === "卷" && doc.volumes.length > 1) {
      doc.volumes.splice(vi(), 1);
      select(Math.max(0, vi() - 1), 0, doc);
    } else if (pending() === "章" && canRemove()) {
      doc.volumes[vi()].chapters.splice(ci(), 1);
      select(vi(), Math.max(0, ci() - 1), doc);
    }
  }
  return (
    <View class="gap-3">
      <View class={line}>
        <Text class={heading} style={{ fontFamily: serif }}>
          分卷大纲
        </Text>
        {outline() ? (
          <Text class={muted}>
            {outline()!.volumes.length} 卷 · {count()} 章
          </Text>
        ) : null}
        {target() > count() ? (
          <Text class={accent}>预计 {target()} 章</Text>
        ) : null}
        <View class="flex-1" />
        <Action
          compact
          label={editing() ? "编辑原文" : "分卷编辑"}
          disabled={!outline()}
          run={() => (editing() ? m.editOutline() : enter())}
        />
      </View>
      {!editing() ? (
        <>
          <Text class={muted}>
            首行书名，每个章题单独一行。分卷时插入「第一卷
            风起｜卷概要」，章题后可用「｜」补充本章规划。也可粘贴砚舟大纲
            JSON。
          </Text>
          <WritingField
            m={m}
            name="outline"
            placeholder="首行书名，其后每行一个章题"
            height={200}
          />
        </>
      ) : (
        <>
          {outline()?.titleOptions?.length ? (
            <View class={line}>
              <Text class={muted}>推荐书名</Text>
              {outline()?.titleOptions?.map((option, i) => (
                <Action
                  compact
                  label={option.name || "备选书名 " + (i + 1)}
                  testID={"plan-title-option-" + i}
                  selected={option.id === outline()?.selectedTitleId}
                  run={() => {
                    const doc = readOutline(m.draft().outline);
                    renameOutline(doc, option.name, option.id);
                    select(vi(), ci(), doc);
                  }}
                />
              ))}
            </View>
          ) : null}
          <EditorField
            name="bookTitle"
            label="作品名称"
            value={outline()?.title ?? ""}
            change={(v) => change("book", v)}
          />
          {hasHook() ? (
            <EditorField
              name="hook"
              label="故事亮点 / 核心冲突"
              multi
              value={outline()?.storyHook ?? ""}
              change={(text) => change("hook", text)}
            />
          ) : null}
          {hasWorld() ? (
            <EditorField
              name="world"
              label="世界概览"
              multi
              value={outline()?.worldItems?.join("\n") ?? ""}
              change={(text) => change("world", text)}
            />
          ) : null}
          <View class={line}>
            {outline()?.volumes.map((v, i) => (
              <Action
                compact
                label={
                  (v.title || "未命名卷") + " · " + v.chapters.length + " 章"
                }
                testID={"plan-volume-" + i}
                selected={i === vi()}
                run={() => select(i, 0)}
              />
            ))}
            <Action compact label="新增分卷" run={() => add(true)} />
          </View>
          <View class={block}>
            <EditorField
              name="volumeTitle"
              label="卷名"
              value={volume()?.title ?? ""}
              change={(s) => change("volume", s)}
            />
            <EditorField
              name="volumeSummary"
              label="本卷概要"
              multi
              value={volume()?.summary ?? ""}
              change={(s) => change("summary", s)}
            />
            {hasAnchors() ? (
              <PlanAnchors
                selected={vi}
                volume={volume}
                update={(modify) => {
                  const doc = readOutline(m.draft().outline);
                  modify(doc.volumes[vi()]);
                  select(vi(), ci(), doc);
                }}
              />
            ) : null}
            <View class={line}>
              <Text class={heading} style={{ fontFamily: serif }}>
                章节大纲预览
              </Text>
              <Text class={muted}>
                {current() ? ci() + 1 : 0} / {volume()?.chapters.length ?? 0}
              </Text>
              <View class="flex-1" />
              <Action compact label="追加章纲" run={() => add(false)} />
            </View>
            <View class={line}>
              {page() > 0 ? (
                <Action
                  compact
                  label="前八章"
                  run={() => select(vi(), page() - 8)}
                />
              ) : null}
              {volume()
                ?.chapters.slice(page(), page() + 8)
                .map((c, i) => (
                  <Action
                    compact
                    label={c.title || "未命名章"}
                    testID={"plan-chapter-" + (page() + i)}
                    selected={ci() === page() + i}
                    run={() => select(vi(), page() + i)}
                  />
                ))}
              {page() + 8 < (volume()?.chapters.length ?? 0) ? (
                <Action
                  compact
                  label="后八章"
                  run={() => select(vi(), page() + 8)}
                />
              ) : null}
            </View>
            {hasChapter() ? (
              <>
                {current()?.expanded ? (
                  <Text class={muted}>待补章纲，手动修改后保留当前计划</Text>
                ) : null}
                <EditorField
                  name="chapterTitle"
                  label="章题"
                  value={current()?.title ?? ""}
                  change={(s) => change("title", s)}
                />
                <EditorField
                  name="chapterSummary"
                  label="本章规划"
                  multi
                  value={current()?.summary ?? ""}
                  change={(s) => change("chapter", s)}
                />
              </>
            ) : hasAnchors() ? (
              <Text class={muted}>
                本卷暂无章纲，写到本卷时将按规划分批生成。
              </Text>
            ) : null}
            <View class={line}>
              {!pending() ? (
                <>
                  {canRemove() ? (
                    <Action
                      compact
                      label="移除这一章"
                      run={() => pending.set("章")}
                    />
                  ) : null}
                  {(outline()?.volumes.length ?? 0) > 1 ? (
                    <Action
                      compact
                      label="移除这一卷"
                      run={() => pending.set("卷")}
                    />
                  ) : null}
                </>
              ) : (
                <>
                  <Text class={muted}>
                    {pending() === "卷"
                      ? "将移除本卷及其全部章纲"
                      : "将移除本章规划"}
                  </Text>
                  <Action compact tone="danger" label="确认移除" run={remove} />
                  <Action
                    compact
                    label="取消移除"
                    run={() => pending.set("")}
                  />
                </>
              )}
            </View>
          </View>
        </>
      )}
    </View>
  );
}

export function PlanSummary(p: Props) {
  const summary = computed(() => {
    const row = p.m.draft();
    try {
      const doc = parseOutline(row.outline);
      const matched = chapterDetails(doc.titles, row.details);
      return {
        doc,
        matched: matched.size,
        target: doc.volumes.reduce((sum, v) => sum + outlineTarget(v), 0),
      };
    } catch {
      return null;
    }
  });
  return summary() ? (
    <View class={block}>
      <Text class={heading} style={{ fontFamily: serif }}>
        《{summary()!.doc.name}》 · {summary()!.doc.volumes.length} 卷 ·{" "}
        {summary()!.doc.titles.length} 章
      </Text>
      {summary()!.target > summary()!.doc.titles.length ? (
        <Text class={accent}>
          全书预计 {summary()!.target} 章，其余章纲在逐章生成时按卷规划。
        </Text>
      ) : null}
      <Text class={muted}>
        逐章生成前可核对本卷概要、本章规划、匹配的细纲、建书设定与目标字数。
      </Text>
      {p.m.draft().details?.trim() ? (
        <Text class={accent}>
          已匹配 {summary()!.matched} 章细纲，完整内容保存在大纲卡
        </Text>
      ) : null}
    </View>
  ) : null;
}
