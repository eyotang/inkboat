import { threadEvent } from "../core/threadGroups";
import { View, Text, Scroll, windowSize } from "nsh";
import { Dialog } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";

// A search hit can be an ancestor or belong to another branch. Reading
// it must not change the selected timeline or the next model's context.
export function ThreadLocator(p: { app: ApplicationState; open: () => void }) {
  const m = p.app.studio,
    list = m.directory;
  const hit = list.focused()!,
    row = hit.run,
    turn = row.turn!;
  const count = () =>
    p.app.session
      .b()
      .runs.filter((r) => r.turn?.thread === turn.thread && !r.turn.removed)
      .reverse()
      .indexOf(row) + 1;
  const close = () => list.location.set(null);
  const body = "text-base text-[#30281f] dark:text-[#ebdfd4]";
  const hint = "text-sm text-[#736657] dark:text-[#d2c1b4]";
  return (
    <Dialog
      open
      closeOnEscape={!p.app.palette.visible()}
      onOpenChange={(e) => {
        if (!e.open) close();
      }}
      animation="fade"
      backdropClass="bg-[#1a15134f]"
      class="m-auto p-5 gap-3 rounded-xl border border-[#998e7840] shadow-lg bg-[#fbfaf6] dark:bg-[#282722]"
      style={{
        width: Math.min(680, windowSize().width - 36),
        maxHeight: windowSize().height - 40,
      }}
    >
      <Text class={"font-bold " + body}>
        搜索定位 · 第 {count()} 轮 · {hit.field}
      </Text>
      <Text class="rounded-md p-2 text-sm bg-[#af83521a] text-[#823723] dark:text-[#ffc9a3]">
        {hit.excerpt}
      </Text>
      <Scroll class="shrink">
        <View class="gap-2">
          <Text class={hint}>{threadEvent(turn) ? "任务" : "提问"}</Text>
          <Text class={body} style={{ lineHeight: 25 }}>
            {threadEvent(turn)?.label ?? turn.question}
          </Text>
          {turn.decisions?.length ? (
            <View class="gap-2">
              <Text class={hint}>确认</Text>
              <Text class={body}>{turn.decisions.join("\n")}</Text>
            </View>
          ) : null}
          <Text class={hint}>回复</Text>
          <Text class={body} style={{ lineHeight: 25 }}>
            {row.output}
          </Text>
        </View>
      </Scroll>
      <View class="flex-row justify-end flex-wrap gap-2">
        <Action label="返回搜索" run={close} />
        <Action
          label="进入对话"
          tone="primary"
          disabled={m.busy()}
          run={p.open}
        />
      </View>
    </Dialog>
  );
}
