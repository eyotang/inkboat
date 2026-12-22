import { Text, View, Image, signal, computed, cleanup } from "nsh";
import { sizeLabel } from "../core/cover";
import type { ApplicationState } from "../state/application";
import type { AgentCovers } from "../state/agentCovers";
import { Action } from "../ui/Action";

type Selection = ReturnType<AgentCovers["selection"]>;
const ink = "text-sm text-[#3e362e] dark:text-[#f4ede5]";
const muted = "text-xs text-[#716153] dark:text-[#d5c6b6]";

export function AgentCoverResult(p: { app: ApplicationState; id: string }) {
  const { session, studio } = p.app;
  const width = signal(225);
  const busy = signal(false),
    confirming = signal<Selection | null>(null);
  const problem = signal<{ id: string; message: string } | null>(null);
  let mounted = true;
  cleanup(() => {
    mounted = false;
  });
  let shown: Selection | undefined;
  const selected = computed<Selection | null>(() => {
    try {
      const item: Selection = studio.covers.selection(
        session.b(),
        studio.threadId(),
        p.id,
      );
      // Preserve the cover the author saw on opening this preview. A later
      // book edit cannot silently refresh the consent to replace that cover.
      if (!shown || shown.task !== item.task || shown.image !== item.image)
        shown = item;
      return shown ?? null;
    } catch {
      shown = undefined;
      return null;
    }
  });
  const adopted = () => {
    session.data();
    return !!selected()?.task.appliedAt;
  };
  const error = () => (problem()?.id === p.id ? problem()?.message : "");
  async function apply() {
    const item = selected();
    if (!item || busy() || adopted()) return;
    if (item.existing && confirming() !== item) {
      confirming.set(item);
      return;
    }
    confirming.set(null);
    busy.set(true);
    problem.set(null);
    try {
      await item.apply(() => mounted && selected() === item);
    } catch (e) {
      if (mounted && selected() === item)
        problem.set({
          id: item.task.id,
          message: e instanceof Error ? e.message : "保存封面失败",
        });
    } finally {
      if (mounted) busy.set(false);
    }
  }
  return (
    <View
      class="gap-3 p-3"
      onLayout={(e) =>
        width.set(
          Math.max(1, Math.min(320, Math.floor(e.bounds.size.width - 24))),
        )
      }
    >
      {selected() ? (
        <>
          <View
            class="rounded-lg overflow-hidden border border-[#97745250] bg-[#ece8df] dark:bg-[#322f29]"
            style={{
              width: width(),
              height: Math.round((width() * 400) / 225),
            }}
          >
            <Image
              src={selected()!.image}
              testID="agentCoverArt"
              class="flex-1"
              style={{ objectFit: "cover" }}
              onError={() =>
                problem.set({ id: p.id, message: "无法解码预览图片" })
              }
            />
          </View>
          <Text class={ink}>{selected()!.task.brief.summary}</Text>
          <Text class={muted}>
            模型 {selected()!.task.modelName} ·{" "}
            {sizeLabel(selected()!.task.brief.size)}
          </Text>
          {busy() ? (
            <Text class={muted}>正在合成并保存封面…</Text>
          ) : adopted() ? (
            <Text class={ink}>已采用为作品封面</Text>
          ) : (
            <>
              {confirming() === selected() ? (
                <Text class={muted}>
                  确认替换《{selected()!.task.bookTitle}》现有封面？
                </Text>
              ) : null}
              <View class="flex-row flex-wrap gap-2 items-center">
                <Action
                  label={
                    confirming() === selected() ? "确认替换封面" : "采用为封面"
                  }
                  tone="primary"
                  run={apply}
                  disabled={session.failed() || error() === "无法解码预览图片"}
                />
                {confirming() === selected() ? (
                  <Action label="保留原封面" run={() => confirming.set(null)} />
                ) : null}
              </View>
            </>
          )}
          <Text class={muted}>想换一张，在对话里说你想怎么改。</Text>
          {session.failed() ? (
            <Text class={muted}>保存失败，请先重试保存再采用封面。</Text>
          ) : null}
          {error() ? <Text class={ink}>{error()}</Text> : null}
        </>
      ) : (
        <Text class={muted}>本会话没有这张封面候选。</Text>
      )}
    </View>
  );
}
