import { interfaceFont } from "../ui/typography";
import { View, Text, Scroll, signal, computed } from "nsh";
import { Button, Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action, feedback } from "../ui/Action";
import {
  kindLabels,
  scopeLabels,
  statusLabels,
  matchesResource,
} from "../core/piResources";
import { describe } from "../core/character";
import type { ResourceFormState } from "../state/piResourceForm";
import { PiResourceForm } from "./PiResourceForm";
const ink = "text-sm text-[#40352c] dark:text-[#f5ede2]";
const hint = "text-[13px] text-[#6a6158] dark:text-[#cbc2b9]";
const font = { fontFamily: interfaceFont };
const regular = "rounded-lg gap-1.5 border p-3.5 hover:bg-[#bfa47c13] ";
export function PiResources(p: { app: ApplicationState }) {
  return (
    <Each of={[p.app.studio.context.resourceForm()]} key={(draft) => draft}>
      {(draft) => <OwnerResources app={p.app} form={draft()} />}
    </Each>
  );
}

function OwnerResources(p: { app: ApplicationState; form: ResourceFormState }) {
  const app = p.app,
    ctx = app.studio.context,
    m = ctx.catalog;
  const form = p.form;
  const expanded = signal(false);
  const usage = computed(() =>
    app.studio
      .history()
      .slice()
      .reverse()
      .flatMap((run) => run.resourceUsage ?? []),
  );
  const query = signal(""),
    width = signal(780);
  const narrow = () => width() < 745;
  const list = computed(() =>
    m.sorted().filter((row) => matchesResource(row.current, query())),
  );
  const cards = computed(() =>
    [...ctx.bookCards(), ...ctx.sharedNotes()]
      .filter(
        (card) =>
          card.kind !== "提示词" &&
          [card.title, card.kind, card.content, describe(card.character)].some(
            (s) => s.toLowerCase().includes(query().trim().toLowerCase()),
          ),
      ),
  );
  const limit = signal(40);
  const toolbar = () => (
    <View class="flex-row gap-2 flex-wrap items-center">
      <Action
        compact
        tone="primary"
        label="新增资源"
        disabled={!m.writable()}
        run={() => form.select(null)}
      />
      <Action
        compact
        label="导入资源包"
        disabled={!m.writable()}
        run={m.importPacket}
      />
      <Action
        compact
        label="导出"
        disabled={!m.writable() || !m.sorted().length}
        run={m.exportPacket}
      />
    </View>
  );
  return (
    <Scroll
      class="flex-1"
      testID="piResources"
      onLayout={(e) => width.set(e.bounds.size.width)}
    >
      <View class={narrow() ? "p-3 gap-3" : "p-6 gap-3"}>
        <View class={narrow() ? "gap-2" : "flex-row gap-2 items-center"}>
          <Input
            testID="piResourceSearch"
            accessibilityLabel="筛选资源"
            class={
              (narrow() ? "" : "flex-1 ") +
              "h-9 px-3 rounded-md bg-[#fffefa] dark:bg-[#352f29] border border-[#c5b9aa] dark:border-[#756958] " +
              ink
            }
            style={font}
            placeholder="搜索名称、正文、标签或出处"
            value={query()}
            onChange={(e) => {
              query.set(e.value);
              limit.set(40);
            }}
          />
          {toolbar()}
        </View>
        <Text class={hint} style={font}>
          仅显示当前作品的私有内容和共享资源。灵感只引用文字，附件不会随请求发送。公共资源须经核对和验证。
        </Text>
        {m.error() ? (
          <Text class="text-sm text-[#9c3728] dark:text-[#ffc1ab]">
            {m.error()}
          </Text>
        ) : null}
        {m.notice() ? <Text class={hint}>{m.notice()}</Text> : null}
        {m.locked() ? (
          <Action
            label="重新加载资源"
            compact
            run={() => {
              void m.load();
            }}
          />
        ) : null}
        {m.packet() ? (
          <Input
            multiline
            testID="piResourcePacket"
            class={"h-40 p-2 rounded bg-[#998e7818] " + ink}
            value={m.packet()}
            onChange={() => {}}
          />
        ) : null}
        <View
          class={narrow() ? "gap-4 pt-2" : "flex-row gap-6 items-start pt-5"}
        >
          {narrow() && form.open() ? (
            <PiResourceForm app={app} form={form} narrow />
          ) : null}
          <View
            class="gap-2"
            style={{
              width: narrow() ? "100%" : Math.max(220, (width() - 48) * 0.3),
            }}
          >
            {!list().length && !m.busy() ? (
              <Text class={hint} style={{ ...font, lineHeight: 21 }}>
                暂无匹配资源。可导入已整理的资源包，或新增自己的方法和案例。
              </Text>
            ) : null}
            {list()
              .slice(0, limit())
              .map((row, i) => {
                const r = row.current;
                const selected = () => form.selected() === row;
                return (
                  <Button
                    testID={"piResourceRow" + i}
                    class={
                      regular +
                      (selected()
                        ? "border-[#8c3d2e] bg-[#ac644f19]"
                        : "border-[#96846555]") +
                      feedback
                    }
                    disabled={m.busy()}
                    onPress={() => form.select(row)}
                  >
                    <Text class={"font-bold line-clamp-2 " + ink} style={font}>
                      {r.title}
                    </Text>
                    <Text class={"line-clamp-2 " + ink} style={font}>
                      {r.problem}
                    </Text>
                    <Text class={hint}>
                      {kindLabels[r.kind]} ·{" "}
                      {r.scope === "book" ? "作品私有" : scopeLabels[r.scope]} ·{" "}
                      {r.enabled ? statusLabels[r.status] : "已停用"} · 第{" "}
                      {r.version} 版
                    </Text>
                  </Button>
                );
              })}
            {cards().length ? (
              <Text class={"font-bold pt-3 " + ink}>本书资料与共享灵感</Text>
            ) : null}
            {cards()
              .slice(0, limit())
              .map((card) => (
                <Button
                  class={regular + "border-[#96846555]" + feedback}
                  selected={ctx.resources().includes(card)}
                  onPress={() => ctx.choose(card)}
                >
                  <Text class={ink}>{ctx.labels().get(card)}</Text>
                  <Text class={hint+" line-clamp-2"}>{(ctx.sharedNotes().includes(card) ? "全库共享" : "本书") + " · " + card.kind + " · " + card.content.slice(0,80)}</Text>
                  <Text class={hint}>
                    {ctx.resources().includes(card)
                      ? "取消本轮引用"
                      : "引用到本轮"}
                  </Text>
                </Button>
              ))}
            {Math.max(list().length, cards().length) > limit() ? (
              <Action
                label="显示更多资源"
                compact
                run={() => limit.set(limit() + 40)}
              />
            ) : null}
          </View>
          {!narrow() && form.open() ? (
            <View class="flex-1">
              <PiResourceForm app={app} form={form} narrow={width() < 900} />
            </View>
          ) : null}
        </View>
        {usage().length ? (
          <View class="gap-2 mt-4">
            <Action
              label={"当前对话的资源使用记录（" + usage().length + "）"}
              selected={expanded()}
              run={() => expanded.set(!expanded())}
            />
            {expanded()
              ? usage().map((row) => (
                  <View class="px-3 py-2 gap-1 rounded-lg bg-[#97745512]">
                    <Text class={ink}>
                      {row.kind === "search"
                        ? "查询 · " + row.query
                        : "读取 · " +
                          row.title +
                          " · 第 " +
                          row.version +
                          " 版"}
                    </Text>
                    <Text class={hint}>
                      {row.kind === "search"
                        ? "候选 · " +
                          (row.candidates.map((c) => c.title).join("、") ||
                            "无匹配")
                        : "第 " +
                          row.paragraphFrom +
                          " 至 " +
                          row.paragraphTo +
                          " 段 · " +
                          (row.reason || "未填写理由")}
                    </Text>
                  </View>
                ))
              : null}
          </View>
        ) : null}
      </View>
    </Scroll>
  );
}
