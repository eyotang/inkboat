import { TopDialog } from "../ui/TopPrompt";
import { Scroll, Text, View, windowSize } from "nsh";
import { Button, Input } from "nsh/base";
import { chapterWords } from "../core/wordCount";
import { restoreName, sectionTitle, type Section } from "../core/sections";
import type { ApplicationState } from "../state/application";
import type { SectionActions } from "../state/sections";
import { Action, feedback } from "../ui/Action";
import { colors } from "./Skin";

const small = "text-xs text-[#746c60] dark:text-[#c4bbae]";

export function SectionDialog(p: {
  app: ApplicationState;
  actions: SectionActions;
}) {
  const { b } = p.app.session;
  const { view, selected, name, error, close, submit, restore } = p.actions;
  const surface = () => colors(p.app);
  const kind = (item: Section) => (item.kind === "chapter" ? "章节" : "分卷");
  const title = (item: Section) => sectionTitle(item) || "未命名" + kind(item);
  const heading = () =>
    view() === "trash"
      ? "本书回收站"
      : (view() === "delete" ? "删除" : "管理") +
        (selected() ? kind(selected()!) : "");
  const summary = (item: Section) =>
    (item.kind === "chapter"
      ? item.volume || "未分卷"
      : item.rows.length + " 章") +
    " · " +
    item.rows.reduce(
      (n, row) => n + chapterWords(row.chapter, p.app.desk.prefs()),
      0,
    ) +
    " 字" +
    " · " +
    item.rows.reduce((n, row) => n + row.chapter.history.length, 0) +
    " 个历史版本";
  function manage(item: Section) {
    return (
      <View class="gap-3">
        <Text class="text-sm line-clamp-2" style={{ color: surface().ink }}>
          {title(item)}
        </Text>
        <Text class={small}>{summary(item)}</Text>
        {item.kind === "volume" && item.positions.length > 1 ? (
          <Text class={small}>
            此名称下有 {item.positions.length}{" "}
            个同名分卷，操作将同时应用到它们。
          </Text>
        ) : null}
        {view() === "delete" ? (
          <Text class="text-sm" style={{ color: surface().ink }}>
            确定要删除此{kind(item)}
            {item.kind === "volume" ? "及其所有章节" : ""}
            ？正文、格式和历史版本可在本书回收站恢复。
          </Text>
        ) : (
          <Input
            testID="section-name"
            class="h-10 px-2 rounded border border-[#b9b1a5]"
            style={{
              color: surface().ink,
              placeholderColor: surface().secondary,
            }}
            placeholder={"输入新" + kind(item) + "名"}
            value={name()}
            onCompositionChange={(e) =>
              p.app.closing.composing.set(e.composing)
            }
            onChange={(e) => {
              name.set(e.value);
              error.set("");
            }}
            onSubmit={submit}
          />
        )}
      </View>
    );
  }
  function row(item: Section, i: number) {
    return (
      <View class="flex-row gap-2 items-center border-b border-[#96867545] py-3">
        <View class="flex-1 gap-1">
          <Text
            class="text-sm font-bold line-clamp-2"
            style={{ color: surface().ink }}
          >
            {kind(item)} · {title(item)}
          </Text>
          <Text class={small}>{summary(item)}</Text>
          {item.rows[0]?.chapter.body ? (
            <Text class={small + " line-clamp-1"}>
              {item.rows[0].chapter.body.slice(0, 80)}
            </Text>
          ) : null}
          <Text class={small}>{new Date(item.removedAt).toLocaleString()}</Text>
          {restoreName(b(), item) !== item.volume ? (
            <Text class={small}>
              已有同名卷，将恢复到「{restoreName(b(), item)}」
            </Text>
          ) : null}
        </View>
        {!p.app.session.access.structureLocked() ? (
          <Button
            testID={"restore-section-" + i}
            accessibilityLabel={"恢复" + kind(item) + " · " + title(item)}
            class={"rounded-md px-3 py-2" + feedback}
            style={{ backgroundColor: surface().accent }}
            onPress={() => restore(item)}
          >
            <Text class="text-sm font-bold text-white">恢复</Text>
          </Button>
        ) : null}
      </View>
    );
  }
  return (
    <TopDialog
      prompt={view() === "delete"}
      open
      animation="fade"
      accessibilityLabel={heading()}
      onOpenChange={(e) => {
        if (!e.open && !p.app.closing.composing()) close();
      }}
      class="m-auto max-w-full w-[420px] rounded-xl p-5 gap-4 border border-[#998e783b]"
      backdropClass="bg-[#00000042]"
      style={{ backgroundColor: surface().surface }}
    >
      <Text class="font-bold text-base" style={{ color: surface().ink }}>
        {heading()}
      </Text>
      {view() === "trash" ? (
        <View class="gap-2">
          <Text class={small}>
            全库 JSON 和 ZIP 包含回收稿。单书 JSON 与 TXT 仅导出当前目录。
          </Text>
          {p.app.session.access.structureLocked() ? (
            <Text class={small}>目录已锁定，暂停生成后可恢复回收稿。</Text>
          ) : null}
          <Scroll
            style={{ maxHeight: Math.max(90, windowSize().height - 260) }}
          >
            {b().sectionTrash?.length ? (
              b().sectionTrash!.map(row)
            ) : (
              <Text class={small}>回收站为空</Text>
            )}
          </Scroll>
        </View>
      ) : selected() ? (
        manage(selected()!)
      ) : null}
      {error() ? (
        <Text class="text-sm text-[#a43524] dark:text-[#ffbaa7]">
          {error()}
        </Text>
      ) : null}
      <View class="flex-row gap-2 items-center">
        {view() === "manage" ? (
          <Action
            tone="danger"
            label="删除"
            run={() => {
              error.set("");
              view.set("delete");
            }}
          />
        ) : null}
        <View class="flex-1" />
        <Action
          label={view() === "trash" ? "关闭" : "取消"}
          disabled={p.app.closing.composing()}
          run={close}
        />
        {view() === "delete" ? (
          <Action tone="destructive" label="移到回收站" run={submit} />
        ) : view() === "manage" ? (
          <Action tone="primary" label="重命名" run={submit} />
        ) : null}
      </View>
    </TopDialog>
  );
}
