import { Scroll, Text, View, signal } from "nsh";
import { Button, Input, Select } from "nsh/base";
import { memoryAnchor } from "../core/agentMemory";
import { bookLabel } from "../core/identity";
import { createMemoryEditor } from "../state/agentMemory";
import type { ApplicationState } from "../state/application";
import { Action, feedback } from "../ui/Action";

const ink = "text-[#332c26] dark:text-[#f2eee7]";
const caption = "text-xs text-[#75695c] dark:text-[#cec6bc]";
const input =
  "rounded-lg border border-[#92795855] bg-[#fffefa] dark:bg-[#292622] dark:text-[#fff7ed]";

const actions = "flex-row items-center gap-[10px] flex-wrap";
type Editor = ReturnType<typeof createMemoryEditor>;

function EditorPane(p: { m: Editor; narrow: boolean }) {
  const m = p.m;
  const size = () => Array.from(m.draft()).length;
  const anchor = () => memoryAnchor(m.owner(), m.selected()!)?.title;
  return (
    <View class={p.narrow ? "gap-3" : "flex-1 gap-3"}>
      <Text class={"text-sm font-bold " + ink}>
        {m.scope() === "author"
          ? "作者偏好 · 适用于所有作品"
          : "作品事实 · 仅适用于所选作品"}
      </Text>
      {m.selected()?.afterChapterKey ? (
        <Text class={caption}>
          {anchor()
            ? "从《" + anchor() + "》之后生效"
            : "生效章节已移除，请先还原章节"}
        </Text>
      ) : null}
      <Input
        multiline
        testID="piMemoryContent"
        placeholder="写下一条需要长期记住的偏好或事实"
        class={input + " p-3 text-sm h-[206px]"}
        value={m.draft()}
        onChange={(e) => {
          m.draft.set(e.value);
          m.removing.set(false);
        }}
      />
      <View class={actions}>
        <Action
          compact
          tone="primary"
          label="保存"
          run={() => m.save()}
          disabled={!m.draft().trim() || size() > 1200}
        />
        <Action compact label="取消" run={m.cancel} />
        {m.selected() ? (
          <Action
            compact
            tone="danger"
            label="删除"
            run={() => m.removing.set(!m.removing())}
          />
        ) : null}
        <Text class={size() > 1200 ? "text-xs text-[#b33422]" : caption}>
          {size()} / 1200
        </Text>
      </View>
      {m.removing() ? (
        <View class={actions}>
          <Text class={"text-sm " + ink}>
            删除后，后续对话不再引用这条记忆。
          </Text>
          <Action
            compact
            label="确认删除"
            tone="destructive"
            run={() => m.save(true)}
          />
        </View>
      ) : null}
    </View>
  );
}

function MemoryList(p: { m: Editor; narrow: boolean }) {
  const m = p.m;
  return (
    <View class="gap-[10px]" style={{ width: p.narrow ? "100%" : "43%" }}>
      <Input
        testID="piMemoryQuery"
        placeholder="搜索记忆"
        value={m.query()}
        class={input + " px-3 h-9 text-sm"}
        onChange={(e) => m.query.set(e.value)}
      />
      {m.rows().length === 0 ? (
        <Text class={"text-sm mt-2 " + caption}>
          {m.query().trim()
            ? "没有符合条件的记忆。"
            : "还没有" +
              (m.scope() === "author" ? "作者偏好" : "作品事实") +
              "。可以在对话中说“记住…”，也可以在这里添加。"}
        </Text>
      ) : null}
      {m.rows().map((row) => (
        <Button
          selected={m.selected() === row}
          onPress={() => m.edit(row)}
          class={
            "p-4 gap-2 rounded-[10px] border hover:bg-[#a16b4710] " +
            (m.selected() === row
              ? "border-[#b7694c] bg-[#a16b4710]"
              : "border-[#92795848]") +
            feedback
          }
        >
          <Text class={"text-sm " + ink}>{row.content}</Text>
          <Text class={caption}>
            {row.source === "confirmed" ? "对话中确认" : "手动编辑"}
          </Text>
        </Button>
      ))}
    </View>
  );
}
export function PiMemory(p: { app: ApplicationState }) {
  const narrow = signal(true);
  const { session } = p.app,
    m = createMemoryEditor(session);
  const author = () => m.scope() === "author";
  const label = () =>
    m.available() ? bookLabel(session.data(), m.owner()) : "选择作品";
  return (
    <Scroll
      class="flex-1"
      onLayout={(e) => narrow.set(e.bounds.size.width <= 900)}
    >
      <View class={narrow() ? "gap-5 p-5" : "gap-6 px-8 py-6"}>
        <View class={actions}>
          <Action
            compact
            label="作者偏好"
            tone={author() ? "primary" : "normal"}
            run={() => m.switchTo("author")}
          />
          <Action
            compact
            label="作品事实"
            tone={author() ? "normal" : "primary"}
            run={() => m.switchTo("book")}
          />
          {!author() ? (
            <Select
              accessibilityLabel="选择作品"
              items={session.data().books.map((book) => ({
                value: String(book.localBookId),
                title: bookLabel(session.data(), book),
              }))}
              value={m.available() ? String(m.owner().localBookId) : null}
              onChange={(e) => {
                const book = session
                  .data()
                  .books.find((b) => String(b.localBookId) === e.value);
                if (book) m.switchTo("book", book);
              }}
              cover={false}
              placement="bottom"
              align="start"
              popupClass="p-1 rounded-lg border border-[#cec6bc] bg-[#fffefa] dark:bg-[#352f29] dark:border-[#776e62] shadow-lg"
              popupStyle={{ minWidth: 220, maxHeight: 238 }}
              itemClass="flex-row items-center h-8 px-3 rounded text-sm text-[#302820] dark:text-[#faf7ef] focus:bg-[#f3e6de] dark:focus:bg-[#594531] selected:font-bold"
              trigger={
                <View
                  class={
                    input + " flex-row items-center gap-2 px-3 h-8 w-[220px]"
                  }
                >
                  <Text class={"flex-1 line-clamp-1 text-sm " + ink}>
                    {label()}
                  </Text>
                  <Text class={caption}>▾</Text>
                </View>
              }
            />
          ) : null}
          <Action
            compact
            label="新增记忆"
            run={() => m.edit()}
            disabled={!m.available()}
          />
        </View>
        {m.error() ? (
          <Text class="text-sm text-[#982f21] dark:text-[#ffa990]">
            {m.error()}
          </Text>
        ) : null}
        {!m.available() ? (
          <Text class={caption}>选择作品，查看它的事实记忆。</Text>
        ) : (
          <View class={narrow() ? "gap-5" : "gap-6 flex-row items-start"}>
            {narrow() && m.editing() ? (
              <EditorPane m={m} narrow={narrow()} />
            ) : null}
            <MemoryList m={m} narrow={narrow()} />
            {!narrow() && m.editing() ? (
              <EditorPane m={m} narrow={narrow()} />
            ) : null}
          </View>
        )}
      </View>
    </Scroll>
  );
}
