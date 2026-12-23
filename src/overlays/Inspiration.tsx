import { interfaceFont } from "../ui/typography";
import { Glyph, type IconName } from "../ui/Glyph";
import { InspirationInput } from "./InspirationInput";
import { isRemote } from "../core/providers";
import {
  Clipboard,
  Text,
  View,
  cleanup,
  computed,
  signal,
  windowSize,
} from "nsh";
import { Button, Input } from "nsh/base";
import { type Card, tagOf } from "../core/cards";
import { themes } from "../core/skin";
import { editTime } from "../core/home";
import { bookLabel } from "../core/identity";
import { createInspiration, withoutTag } from "../state/inspiration";
import type { ApplicationState } from "../state/application";
import { Action, dark, feedback } from "../ui/Action";
import { Field } from "../ui/Field";

type Props = { app: ApplicationState };
type State = ReturnType<typeof createInspiration>;
type Layout = Props & { m: State; width: number };
const palette = (app: ApplicationState) =>
  themes[dark() ? "dark" : app.desk.prefs().paperTone];
const panel = "rounded-2xl border border-[#99867542] shadow-md gap-3 p-4";
const title = "font-bold text-base text-[#302921] dark:text-[#f0e9e0]";
const note = "text-xs text-[#6a6158] dark:text-[#cec6bb]";
const field =
  "text-xs p-3 rounded-xl border border-[#ddd9d1] focus:border-[#be988f] bg-[#fffefa] dark:bg-[#342f28] text-[#312922] dark:text-[#f7f1e9]";

function Compose(p: Layout) {
  const s = p.app.sparks,
    m = p.m;
  const value = s.draft;
  const warning = signal("");
  function submit() {
    if (!withoutTag(value())) {
      warning.set("请输入灵感内容");
      return;
    }
    if (value().length > 500) {
      warning.set("内容请控制在 500 字符以内");
      return;
    }
    warning.set("");
    m.search("");
    m.cards.removed.set(false);
    s.save(m.cards.global());
  }
  return (
    <View class={panel} style={{ backgroundColor: palette(p.app).surface }}>
      <View class="flex-row h-[22px] items-center gap-2">
        <Text class={title} style={{ fontFamily: interfaceFont }}>
          灵感输入
        </Text>
        <Text class={"flex-1 line-clamp-1 " + note}>
          {m.cards.global()
            ? ""
            : "记在《" +
              bookLabel(p.app.session.data(), p.app.session.b()) +
              "》"}
        </Text>
        <Text class={note}>{value().length}/500</Text>
      </View>
      <InspirationInput
        input={{
          class: field,
          style: { height: 130, fontFamily: interfaceFont, lineHeight: 19.2 },
          testID: "spark",
          placeholder: "在此记录一个脑洞，输入 #标签 空格生成标签...",
        }}
        value={value}
        limit={Math.max(500, value().length)}
        tags={m.tags}
        compose={p.app.closing.composing.set}
        change={(v) => {
          warning.set("");
          s.message.set("");
          value.set(v);
        }}
      />
      <View class="flex-row items-center gap-2">
        <Text class={"flex-1 line-clamp-1 " + note}>
          {tagOf(value()) ? "标签 · " + tagOf(value()) : ""}
        </Text>
        <Text class={note}>
          {warning() || (s.message() === "灵感已保存" ? s.message() : "")}
        </Text>
        <Button
          class={
            "w-[98px] h-[38px] items-center justify-center rounded-md shadow-md hover:opacity-85" +
            feedback
          }
          style={{ backgroundColor: palette(p.app).accent }}
          onPress={submit}
        >
          <Text
            class="text-sm font-bold text-white"
            style={{ fontFamily: interfaceFont }}
          >
            保存灵感
          </Text>
        </Button>
      </View>
    </View>
  );
}

function Ideas(p: Layout) {
  const s = p.app.sparks,
    m = p.m;
  const model = p.app.assistant.model;
  const side = panel.replace("p-4", "p-[14px]");
  const bar = "w-[3px] h-[14px] rounded bg-[#7a3028] dark:bg-[#ffb7a3]";
  function tag(name: string) {
    const text = "#" + name + " " + withoutTag(s.draft());
    s.draft.set(text);
    s.message.set("");
  }
  return (
    <View class="gap-4" style={{ width: p.width }}>
      <View class={side} style={{ backgroundColor: palette(p.app).surface }}>
        <View class="h-[22px] flex-row items-center gap-2">
          <View class={bar} />
          <Text class={title} style={{ fontFamily: interfaceFont }}>
            热门素材
          </Text>
        </View>
        {m.hot().length ? (
          <View class="flex-row flex-wrap gap-2">
            {m.hot().map(([name]) => (
              <Button
                class={
                  "px-[10px] h-[27px] justify-center border border-[#99867542] rounded-full bg-[#a495761d] hover:bg-[#a4957633]" +
                  feedback
                }
                onPress={() => tag(name)}
                accessibilityLabel={"填入标签" + name}
              >
                <Text
                  class={"line-clamp-1 " + note}
                  style={{ maxWidth: p.width - 64 }}
                >
                  {name}
                </Text>
              </Button>
            ))}
          </View>
        ) : (
          <Text class={note}>暂无热门素材，多记录几条灵感即可生成</Text>
        )}
      </View>
      <View class={side} style={{ backgroundColor: palette(p.app).surface }}>
        <View class="h-[22px] flex-row items-center gap-2">
          <View class={bar} />
          <Text class={title + " flex-1"} style={{ fontFamily: interfaceFont }}>
            每日推荐灵感
          </Text>
          <Tool
            icon="rotateRight"
            label={s.busy() ? "正在生成推荐" : "预览推荐输入"}
            run={s.prepare}
            disabled={s.busy()}
          />
        </View>
        <Text
          class="rounded-xl p-3 border border-[#7a302850] bg-[#7a302815] text-xs text-[#241f1b] dark:text-[#f8f5ef]"
          style={{ lineHeight: 19, fontFamily: interfaceFont }}
        >
          {s.answer() || (s.busy() ? "正在生成推荐…" : "推荐灵感待接入本地 AI")}
        </Text>
        <Button
          class={"self-end rounded hover:opacity-75" + feedback}
          accessibilityLabel="采纳到灵感输入框"
          disabled={!s.answer()}
          onPress={s.adopt}
        >
          <Text
            style={{ fontFamily: interfaceFont }}
            class="text-xs font-bold text-[#7a3028] dark:text-[#ffb7a3]"
          >
            + 采纳
          </Text>
        </Button>
        {s.preview() && !s.busy() ? (
          <View class="gap-2">
            <Text class={note}>
              只使用本书最近 8 条在用灵感的开头，每条最多 60 个字符。
            </Text>
            <Field
              testID="sparkModel"
              placeholder="本机模型名"
              value={model()}
              change={(v) => {
                model.set(v);
              }}
            />
            <Text class={note}>{s.preview()}</Text>
            <Action
              label={isRemote(model()) ? "核对云端请求" : "确认本机推荐"}
              tone="primary"
              run={s.generate}
            />
          </View>
        ) : null}
        {s.message() && s.message() !== "灵感已保存" ? (
          <Text class={note}>{s.message()}</Text>
        ) : null}
      </View>
    </View>
  );
}

function Tool(p: {
  icon: IconName;
  label: string;
  run: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      class={
        "w-6 h-[18px] rounded justify-center items-center hover:bg-[#9685711a]" +
        feedback
      }
      accessibilityLabel={p.label}
      tooltip={<Text class={note + " px-2 py-1"}>{p.label}</Text>}
      disabled={p.disabled}
      onPress={() => p.run()}
    >
      <Glyph name={p.icon} size={13} />
    </Button>
  );
}
function Item(p: Layout & { card: Card; index: number }) {
  const { m, card } = p;
  const expanded = signal(false);
  const editing = () => m.cards.active() === card;
  const text = () => {
    m.rows();
    return card.content || card.title || "空白灵感";
  };
  const chip = () => text().match(/^#([^#\s]+) (.+)$/u);
  const overflow = () =>
    text().length > Math.floor((p.width - 40) / 13) * 3 ||
    text().split("\n").length > 3;
  const pinned = () => {
    m.rows();
    return !!card.pinned;
  };
  const stamp = () => {
    m.rows();
    return card.sparkUpdated ? editTime(card.sparkUpdated) : "";
  };
  const origin = () =>
    m.cards.global() && m.cards.source(card) !== "全库灵感"
      ? m.cards.source(card)
      : "";
  async function copy() {
    try {
      const state = await Clipboard.writeText(card.content);
      m.message.set(
        state === "failed"
          ? "复制失败"
          : state === "written"
            ? "已复制"
            : "已请求复制",
      );
    } catch {
      m.message.set("复制失败");
    }
  }
  return (
    <View
      testID={"inspirationCard" + p.index}
      class="group gap-3 py-4 px-[18px] rounded-[14px] border border-[#241f1b29] dark:border-[#ffffff29] bg-[#fffefa77] dark:bg-[#463e3477] hover:border-[#7a30285a] hover:shadow-md"
      style={{ width: p.width, zIndex: editing() ? 5 : 0 }}
    >
      {editing() ? (
        <InspirationInput
          value={m.draft}
          tags={m.tags}
          change={m.change}
          blur={m.finish}
          compose={(v) => {
            m.compose(v);
            p.app.closing.composing.set(v);
          }}
          limit={Math.max(card.content.length, 500)}
          input={{
            testID: "inspirationEdit",
            class: field,
            autoFocus: true,
            style: { height: 130, fontFamily: interfaceFont },
            placeholder: "记录此刻的灵感...",
          }}
        />
      ) : (
        <Button
          disabled={card.removed}
          accessibilityLabel={text()}
          onPress={() => m.edit(card)}
          class={"flex-row items-start min-h-[23px] gap-1.5 rounded" + feedback}
        >
          {chip() ? (
            <Text
              class="px-1.5 ml-0.5 line-clamp-1 rounded-md border border-[#7a30284c] bg-[#7a302829] text-[#7a3028] dark:text-[#ffb7a3] font-bold text-[13px]"
              style={{
                fontFamily: interfaceFont,
                lineHeight: 21,
                maxWidth: p.width * 0.45,
              }}
            >
              {"#" + chip()?.[1]}
            </Text>
          ) : null}
          <Text
            class="flex-1 text-[13px] text-[#241f1b] dark:text-[#f8f5ef]"
            style={{
              lineHeight: 21,
              fontFamily: interfaceFont,
              numberOfLines: expanded() ? undefined : 3,
            }}
          >
            {chip()?.[2] ?? text()}
          </Text>
        </Button>
      )}
      <View class="flex-row items-center gap-1 border-t border-[#99867524] pt-2">
        <Text
          class={note + " flex-1 line-clamp-1"}
          style={{ fontFamily: interfaceFont }}
        >
          {[stamp(), origin(), card.syncJot ? "同步至速记" : ""]
            .filter(Boolean)
            .join(" · ")}
        </Text>
        {editing() ? (
          <Action compact label="完成编辑" run={m.finish} />
        ) : (
          <View class="flex-row items-center gap-1">
            {overflow() ? (
              <Button
                class={feedback}
                onPress={() => expanded.set(!expanded())}
              >
                <Text class={note}>{expanded() ? "收起" : "展开"}</Text>
              </Button>
            ) : null}
            <View
              class={
                "flex-row gap-1" +
                (card.removed || pinned() || windowSize().width <= 768
                  ? ""
                  : " opacity-0 group-hover:opacity-100 focus-within:opacity-100")
              }
            >
              {!card.removed ? (
                <Tool
                  icon="bookmark"
                  label={pinned() ? "取消置顶" : "置顶"}
                  run={() => m.pin(card)}
                />
              ) : null}
              <Tool icon="copy" label="复制" run={copy} />
              <Tool
                icon={card.removed ? "rotateRight" : "trash"}
                label={card.removed ? "恢复卡片" : "移至废稿"}
                run={() => m.remove(card)}
              />
            </View>
          </View>
        )}
      </View>
    </View>
  );
}
function Tab(p: {
  m: State;
  name: string | null;
  count: number;
  width: number;
}) {
  const active = () => p.m.tab() === p.name;
  const label = () => (p.name === null ? "全部" : p.name || "未分类");
  return (
    <Button
      selected={active()}
      accessibilityLabel={(p.name ? "#" : "") + label() + " · " + p.count}
      class={
        "flex-row gap-2 items-center h-[36px] pb-1 border-b-[3px] hover:opacity-75 " +
        (active()
          ? "border-[#7a3028] dark:border-[#ffb7a3]"
          : "border-transparent") +
        feedback
      }
      onPress={() => p.m.choose(p.name)}
    >
      <Text
        class={
          "line-clamp-1 font-bold text-[13px] " +
          (active()
            ? "text-[#7a3028] dark:text-[#ffb7a3]"
            : "text-[#655e56] dark:text-[#cec6bb]")
        }
        style={{ fontFamily: interfaceFont, maxWidth: p.width - 80 }}
      >
        {label()}
      </Text>
      <Text
        class={note + " px-2 rounded-full bg-[#9685711a] font-bold"}
        style={{ lineHeight: 21 }}
      >
        {p.count}
      </Text>
    </Button>
  );
}
function List(p: Layout) {
  const { m } = p;
  const tile = () =>
    windowSize().width > 768 && p.width >= 580
      ? Math.floor((p.width - 50) / 2)
      : p.width - 34;
  return (
    <View
      testID="inspirationList"
      class={panel + " group"}
      style={{ backgroundColor: palette(p.app).surface }}
    >
      <View class="flex-row flex-wrap gap-2 items-center min-h-[22px]">
        <Text class={title} style={{ fontFamily: interfaceFont }}>
          灵感列表
        </Text>
        <View class="flex-1" />
        <View
          class={
            "flex-row gap-3" +
            (m.cards.global() && !m.cards.removed() && windowSize().width > 768
              ? " opacity-0 group-hover:opacity-100 focus-within:opacity-100"
              : "")
          }
        >
          <Button class={feedback} onPress={() => m.scope(false)}>
            <Text class={note}>
              {m.cards.global() ? "只看本书" : "查看全库灵感"}
            </Text>
          </Button>
          <Button class={feedback} onPress={() => m.scope(true)}>
            <Text class={note}>
              {m.cards.removed() ? "返回在用" : "查看废稿"}
            </Text>
          </Button>
        </View>
        <Text class={note} style={{ fontFamily: interfaceFont }}>
          共 {m.rows().length} 条
        </Text>
      </View>
      <View class="flex-row flex-wrap gap-3.5 border-b border-[#a395824a]">
        <Tab m={m} name={null} count={m.rows().length} width={p.width} />
        {m.tabs().map(([name, n]) => (
          <Tab m={m} name={name} count={n} width={p.width} />
        ))}
      </View>
      {m.message() ? <Text class={note}>{m.message()}</Text> : null}
      {!m.rows().length ? (
        <Text class={"text-center py-6 " + note}>
          {m.cards.query()
            ? "没有匹配的灵感"
            : m.cards.removed()
              ? "暂无废稿"
              : "暂无灵感，先记录一条吧"}
        </Text>
      ) : null}
      <View class="flex-row flex-wrap gap-4 items-start">
        <Each of={m.filtered().slice(0, m.limit())} key={(c) => c}>
          {(card, index) => (
            <Item
              m={m}
              app={p.app}
              card={card()}
              index={index()}
              width={tile()}
            />
          )}
        </Each>
      </View>
      {m.filtered().length > m.limit() ? (
        <Action label="加载更多灵感" run={() => m.limit.set(m.limit() + 16)} />
      ) : null}
    </View>
  );
}

export function Inspiration(p: Props) {
  const { app } = p;
  const m = createInspiration(app.session, app.navigation, app.assistant);
  cleanup(m.finish);
  cleanup(
    app.closing.beforeLeave(() => {
      m.finish();
      return true;
    }),
  );
  const width = signal(Math.min(windowSize().width - 32, 900));
  const wide = computed<boolean>(() => width() > 920);
  const main = () => (wide() ? width() - 298 : width());
  return (
    <View
      class="gap-4"
      onLayout={(e) => width.set(Math.floor(e.bounds.size.width))}
    >
      <View
        class={
          windowSize().width <= 768 ? "gap-3" : "flex-row items-center gap-4"
        }
      >
        <View class="flex-1 gap-1.5 min-h-[53px]">
          <Text
            class="text-xl font-bold text-[#241f1b] dark:text-[#faf7ef]"
            style={{ fontFamily: interfaceFont, lineHeight: 28 }}
          >
            灵感素材
          </Text>
          <Text
            class={note}
            style={{ fontFamily: interfaceFont, lineHeight: 17 }}
          >
            捕捉思绪，AI 助你笔下生花
          </Text>
        </View>
        <View
          testID="inspirationSearch"
          class="flex-row items-center gap-2 relative rounded-full px-3 h-9 border border-[#b8b1a7] bg-[#fffefa] dark:bg-[#342f28] shadow-md focus-within:border-[#7a3028]"
          style={{
            top: windowSize().width <= 768 ? 0 : -1.5,
            width: windowSize().width <= 768 ? width() : 280,
          }}
        >
          <Glyph name="search" size={12} color="#a8a299" />
          <Input
            class="flex-1 text-sm text-[#241f1b] dark:text-[#faf7ef]"
            style={{ fontFamily: interfaceFont }}
            testID="inspirationQuery"
            placeholder="搜索灵感..."
            value={m.cards.query()}
            onChange={(e) => m.search(e.value)}
          />
        </View>
      </View>
      <View
        class={wide() ? "flex-row items-start" : "items-start"}
        style={{ gap: 18 }}
      >
        <View style={{ width: main(), gap: 18 }}>
          <Compose m={m} app={app} width={main()} />
          <List m={m} app={app} width={main()} />
        </View>
        <Ideas m={m} app={app} width={wide() ? 280 : width()} />
      </View>
    </View>
  );
}
