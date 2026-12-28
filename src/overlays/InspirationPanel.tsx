import { SparkFile } from "./SparkMedia";
import { interfaceFont } from "../ui/typography";
import { Overlay } from "nsh";
import { TopCard } from "../ui/TopPrompt";
import { InspirationInput } from "./InspirationInput";
import { Clipboard, Scroll, View, Text, cleanup, signal, computed } from "nsh";
import { Button, Input } from "nsh/base";
import { Action, dark, feedback } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";
import type { ApplicationState } from "../state/application";
import { independentTag, type Card } from "../core/cards";
import { themes } from "../core/skin";

type Props = { app: ApplicationState };
const theme = (app: ApplicationState) =>
  themes[dark() ? "dark" : app.desk.prefs().paperTone];
const small = "text-xs text-[#71675e] dark:text-[#d2c7ba]";
const ink = "text-[13px] text-[#372f27] dark:text-[#f5ecde]";
const lite = " rounded hover:bg-[#97897320]" + feedback;
function Tool(p: {
  id: string;
  label: string;
  icon: IconName;
  run: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      class={"w-6 h-6 justify-center items-center" + lite}
      accessibilityLabel={p.label}
      testID={p.id}
      tooltip={<Text class={ink + " px-2 py-1"}>{p.label}</Text>}
      disabled={p.disabled}
      onPress={() => p.run()}
    >
      <Glyph name={p.icon} size={13} />
    </Button>
  );
}
function compose(app: ApplicationState, value: boolean) {
  app.closing.composing.set(value);
  app.inspirationPanel.compose(value);
}
function Note(p: Props & { card: Card; index: number }) {
  const { app, card } = p,
    m = app.inspirationPanel;
  const expanded = () => m.expanded().includes(card);
  const text = () => m.value(card);
  const long = computed(
    () => text().length > 80 || text().split("\n").length > 7,
  );
  const max = Math.max(500, card.content.length);
  async function copy() {
    if (!m.canEdit(card)) return;
    try {
      const state = await Clipboard.writeText(text());
      m.message.set(
        state === "failed"
          ? "复制失败，请手动复制"
          : state === "written"
            ? "已复制灵感内容"
            : "已请求复制",
      );
    } catch {
      m.message.set("复制失败，请手动复制");
    }
  }
  return (
    <View class="rounded-[14px] border border-[#97897328] bg-[#fffefa9c] dark:bg-[#463e3477] py-4 px-[18px] gap-3">
      {independentTag(card) ? <Text class={small}>独立标签 · {independentTag(card)}</Text> : null}
      <InspirationInput
        rejectPath={text=>p.app.toast.show("sparkDrop",text,"warning")}
        input={{
          testID: "note-" + p.index,
          accessibilityLabel: "编辑灵感 " + (p.index + 1),
          placeholder: "记录此刻的灵感...",
          class: ink,
          style: {
            height: expanded()
              ? Math.min(
                  500,
                  Math.max(
                    220,
                    (Math.ceil(text().length / 15) +
                      text().split("\n").length) *
                      22,
                  ),
                )
              : 130,
            fontFamily: interfaceFont,
            fontSize: 14,
          },
        }}
        value={text}
        tags={m.allTags}
        limit={max}
        attach={(r) => {
          if (m.focus() === card) {
            m.focus.set(null);
            r.focus();
            r.setSelection(text().length);
            r.reveal({ vertical: "start", animated: false });
          }
        }}
        compose={(v) => compose(app, v)}
        change={(v) => m.change(card, v)}
      />
      {card.sparkMedia ? <SparkFile app={app} card={card} index={p.index} panel/> : null}
      <View class="flex-row items-center gap-1">
        <Text class={small}>{m.displayTime(card)}</Text>
        <Text class={small + " flex-1 line-clamp-1"}>{m.source(card)}</Text>
        {long() ? (
          <Button
            class={"p-1" + lite}
            testID={"noteExpand-" + p.index}
            onPress={() => m.toggle(card)}
          >
            <Text class={small}>{expanded() ? "收起" : "展开"}</Text>
          </Button>
        ) : null}
        <Tool
          id={"noteCopy-" + p.index}
          label="复制"
          icon="copy"
          run={() => void copy()}
        />
        <Tool
          id={"noteDelete-" + p.index}
          label="删除"
          icon="trash"
          disabled={m.composing()}
          run={() => m.askRemove(card)}
        />
      </View>
    </View>
  );
}
export function InspirationPanel(p: Props) {
  const { app } = p,
    m = app.inspirationPanel;
  const filter = signal(false),
    limit = signal(24);
  app.toast.bind("inspirationNotice", () => m.draft() ? "" : m.message());
  cleanup(app.closing.beforeLeave(m.flush));
  cleanup(app.sparks.media.stop);
  app.toast.bind("panelMedia",app.sparks.message);
  cleanup(() => {
    if (m.composing()) app.closing.composing.set(false);
    m.leave();
  });
  const choose = (tag: string | null) => {
    if (!m.flush()) return;
    limit.set(24);
    m.tag.set(tag);
    filter.set(false);
  };
  const query = (value: string) => {
    if (m.flush()) {
      m.query.set(value);
      limit.set(24);
    }
  };
  return (
    <View class="flex-1" testID="inspirationPanel">
      <View class="flex-row p-3 items-center gap-2">
        <View class="flex-1 h-[26px] px-2 flex-row items-center gap-1 rounded border border-[#96856b40] bg-[#ffffff88] dark:bg-[#11111144]">
          <Input
            testID="noteSearch"
            accessibilityLabel="搜索灵感"
            class={"flex-1 h-6 " + small}
            placeholder="搜索灵感..."
            value={m.query()}
            onChange={(e) => query(e.value)}
            onCompositionChange={(e) => compose(app, e.composing)}
          />
          {m.query() ? (
            <Tool
              id="noteClear"
              label="清除搜索"
              icon="close"
              run={() => query("")}
            />
          ) : (
            <Glyph name="search" size={10} />
          )}
        </View>
        <Tool
          id="noteGenerate"
          label="AI 生成灵感"
          icon="wand"
          disabled={m.busy() || m.composing()}
          run={() => {
            filter.set(false);
            m.prepare();
          }}
        />
        <Tool
          id="noteAdd"
          label="添加灵感"
          icon="plus"
          disabled={m.composing()}
          run={() => {
            filter.set(false);
            m.add();
          }}
        />
      </View>
      <View class="flex-row items-center gap-2 px-3 pb-2 border-b border-[#99867333]">
        <Text
          class={small + " flex-1 line-clamp-1"}
          style={{
            color: m.tag() === null ? theme(app).secondary : theme(app).accent,
          }}
        >
          {m.tag() === null ? "本书与共享 · 新增仅本书" : "已筛选 · " + (m.tag() || "未分类")}
        </Text>
        <Tool
          id="noteFilter"
          label="筛选标签"
          icon="filter"
          run={() => filter.set(!filter())}
        />
      </View>
      {filter() ? (
        <Scroll style={{ maxHeight: 156 }}>
          <View class="p-3 gap-2 flex-row flex-wrap">
            {[null, ...m.allTags()].map((t, i) => (
              <Button
                testID={"noteTag-" + i}
                class={
                  "px-2 py-1.5" +
                  lite +
                  (m.tag() === t ? " bg-[#b8794f2a]" : "")
                }
                selected={m.tag() === t}
                onPress={() => choose(t)}
              >
                <Text class={small}>{t === null ? "全部" : t || "未分类"}</Text>
              </Button>
            ))}
          </View>
        </Scroll>
      ) : null}
      {m.message() && m.draft() ? (
        <View class="flex-row items-center gap-1 px-3 py-1">
          <Text class={small + " flex-1"}>{m.message()}</Text>
          {m.draft() ? (
            <Action
              compact
              label="放弃便签修改"
              run={() => {
                m.forget();
                m.message.set("");
              }}
            />
          ) : null}
          <Tool
            id="noteDismiss"
            label="关闭提示"
            icon="close"
            run={() => m.message.set("")}
          />
        </View>
      ) : null}
      <Scroll class="flex-1" testID="noteList">
        <View class="gap-3 px-3 pt-2.5 pb-10">
          {!m.rows().length ? (
            <View class="h-[200px] justify-center items-center gap-2">
              <Glyph name="bulb" size={17} />
              <Text class={small}>暂无灵感，点击右上角 + 号添加</Text>
            </View>
          ) : null}
          <Each of={m.rows().slice(0, limit())} key={(c) => c}>
            {(card, i) => <Note app={app} card={card()} index={i()} />}
          </Each>
          {m.rows().length > limit() ? (
            <Action
              compact
              label="显示更多灵感"
              run={() => limit.set(limit() + 24)}
            />
          ) : null}
        </View>
      </Scroll>
      {m.deleting() || m.preview() ? (
        <Overlay
          class="absolute inset-0 items-center px-3"
          style={{ pointerEvents: "box-none" }}
        >
          <TopCard
            class="p-4 rounded-[14px] gap-3"
            style={{
              backgroundColor: theme(app).surface,
              width: "100%",
              maxWidth: 420,
              maxHeight: "96%",
            }}
          >
            {m.deleting() ? (
              <View class="gap-2">
                <Text class={ink + " font-bold"}>删除确认</Text>
                <Text class={ink}>确定删除该灵感便签吗？</Text>
                <Text class={small + " line-clamp-3"}>
                  《{m.source(m.deleting()!.card)}》{" "}
                  {m.deleting()!.card.content}
                </Text>
              </View>
            ) : (
              <Scroll style={{ flexShrink: 1 }}>
                <View class="gap-2">
                  <Text class={ink + " font-bold"}>AI 生成灵感</Text>
                  <Text class={small}>
                    使用 {m.preview()!.model}
                    ，生成后存入本书灵感。调用记录归入《{m.preview()!.target}
                    》。
                  </Text>
                  {m.preview()!.sources ? (
                    <Text class={small}>
                      将使用本书与全库共享的最近 8 条灵感中的标签和每条前 60 字。来源为{" "}
                      {m.preview()!.sources}。
                    </Text>
                  ) : null}
                  <Text class={ink}>{m.preview()!.prompt}</Text>
                </View>
              </Scroll>
            )}
            <View class="flex-row justify-end gap-2">
              <Action
                compact
                label={m.busy() ? "停止生成" : "取消"}
                testID="noteCancel"
                run={() => {
                  m.deleting.set(null);
                  m.cancel();
                }}
              />
              {m.deleting() ? (
                <Action
                  compact
                  tone="destructive"
                  label="删除"
                  testID="noteConfirmDelete"
                  run={m.remove}
                />
              ) : (
                <Action
                  compact
                  tone="primary"
                  label={m.busy() ? "正在生成" : "确认生成"}
                  disabled={m.busy()}
                  run={() => void m.generate()}
                  testID="noteConfirmGenerate"
                />
              )}
            </View>
          </TopCard>
        </Overlay>
      ) : null}
    </View>
  );
}
