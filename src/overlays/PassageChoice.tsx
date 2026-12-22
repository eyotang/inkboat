import { View, Text, signal, computed } from "nsh";
import { Button } from "nsh/base";
import { passageContext } from "../core/proseBrief";
import type { selectionReview } from "../state/revisions";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";

export function PassageChoice(p: {
  app: ApplicationState;
  choice: ReturnType<typeof selectionReview>;
}) {
  const agent = p.app.studio.agent;
  const page = signal(0),
    chosen = signal(0);
  const total = () => p.choice.starts.length;
  const size = 4;
  const pages = () => Math.ceil(total() / size);
  const entries = () =>
    p.choice.starts
      .slice(page() * size, (page() + 1) * size)
      .map((_, i) => passageContext(p.choice, page() * size + i + 1));
  const pick = (n: number) => {
    page.set(n);
    chosen.set(0);
  };
  return (
    <View
      testID="passageChoice"
      class="gap-3 border border-[#97745250] rounded-lg bg-[#fffdf8] dark:bg-[#292622] p-4"
    >
      <Text class="text-xs font-bold text-[#8d3427] dark:text-[#ffc3b2]">
        询问作者 · 共 {total()} 处
      </Text>
      <Text class="font-bold text-base dark:text-[#faf7ef]">
        {p.choice.call.args.draftId
          ? "候选里有多处相同文字，要改哪一处？"
          : "原章里有多处相同文字，要改哪一处？"}
      </Text>
      <Text class="line-clamp-2 text-sm text-[#716356] dark:text-[#ddcebc]">
        选段「{p.choice.selection}」
      </Text>
      {entries().map((item) => (
        <Button
          testID={"passage-" + item.occurrence}
          selected={chosen() === item.occurrence}
          onPress={() => chosen.set(item.occurrence)}
          class={
            "gap-1 rounded-md border px-3 py-2 " +
            (chosen() === item.occurrence
              ? "border-[#8d3427] bg-[#8d342710] dark:border-[#ffc3b2] dark:bg-[#ffc3b211]"
              : "border-[#97745240]")
          }
        >
          <Text class="text-sm font-bold text-[#52352b] dark:text-[#f5d5c9]">
            第 {item.occurrence} 处
          </Text>
          <Text class="text-sm text-[#574d45] dark:text-[#ddcebc]">
            {item.before.replace(/\n/g, " ↵ ")}
            <Text class="font-bold text-[#8d3427] dark:text-[#ffc3b2]">
              【选段】
            </Text>
            {item.after.replace(/\n/g, " ↵ ")}
          </Text>
        </Button>
      ))}
      {pages() > 1 ? (
        <View class="flex-row gap-3 items-center">
          <Action
            compact
            label="上一页"
            disabled={!page()}
            run={() => pick(page() - 1)}
          />
          <Text class="text-sm dark:text-white">
            {page() + 1} / {pages()}
          </Text>
          <Action
            compact
            label="下一页"
            disabled={page() + 1 >= pages()}
            run={() => pick(page() + 1)}
          />
        </View>
      ) : null}
      <View class="flex-row flex-wrap gap-2">
        <Action label="取消本次选择" run={agent.cancel} />
        <Action
          label="确认位置"
          tone="primary"
          disabled={!chosen()}
          run={() => agent.choosePassage(p.choice, chosen())}
        />
      </View>
    </View>
  );
}

export function PassagePreview(p: { result: string }) {
  const expanded = signal(false);
  const data = computed(() => JSON.parse(p.result));
  const selected = () => data().选段改写;
  return (
    <View
      class="gap-3 border border-[#97745250] rounded-lg bg-[#fffdf8] dark:bg-[#292622] p-4"
      testID="passagePreview"
    >
      <Text class="text-xs font-bold text-[#8d3427] dark:text-[#ffc3b2]">
        本书工具 · 改写选段
      </Text>
      <Text class="text-base font-bold dark:text-white">
        {data().候选标题 ? "候选 · " + data().候选标题 : data().章题} · 第{" "}
        {selected().occurrence} 处
      </Text>
      <Text class="leading-7 text-[#584e41] dark:text-[#e3d6c8]">
        {selected().before}
        <Text class="font-bold text-[#8d3427] dark:text-[#ffc3b2] underline">
          {selected().selection}
        </Text>
        {selected().after}
      </Text>
      <Text class="text-sm text-[#716356] dark:text-[#ddcebc]">
        只改写下划线标出的文字，前后文用于衔接。
      </Text>
      <Action
        compact
        label={expanded() ? "收起改稿简报" : "查看完整改稿简报"}
        run={() => expanded.set(!expanded())}
      />
      {expanded() ? (
        <Text class="text-sm dark:text-white">
          {JSON.stringify(data(), null, 2)}
        </Text>
      ) : null}
    </View>
  );
}
