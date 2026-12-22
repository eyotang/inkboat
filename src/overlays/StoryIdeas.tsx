import { View, Text, Scroll } from "nsh";
import { Action } from "../ui/Action";
import { destination, isRemote } from "../core/providers";
import type { StoryState } from "../state/stories";

export function StoryIdeas(p: { m: StoryState }) {
  const ai = p.m.ideas;
  const ink = " text-[#332c26] dark:text-[#f2eee7]";
  return (
    <View class="flex-1 gap-2">
      <View class="flex-row gap-2 items-center">
        <Text class={"flex-1 font-bold text-sm" + ink}>
          {ai.rows().length ? "AI 故事线建议" : "故事线生成 · 核对资料"}
        </Text>
        <Action
          compact
          label={ai.rows().length ? "清空" : ai.busy() ? "取消生成" : "取消"}
          run={ai.reset}
        />
      </View>
      <Scroll class="flex-1">
        {ai.rows().length ? (
          <View class="gap-2">
            {ai.rows().map((row) => (
              <View class="p-3 gap-1.5 rounded-lg bg-[#fffdf8] dark:bg-[#39342e] border border-[#8d704d44]">
                <View class="flex-row items-center gap-2">
                  <Text class={"flex-1 font-bold text-sm" + ink}>
                    {row.title}
                  </Text>
                  <Text class={"text-xs" + ink}>
                    {row.lineType === "main" ? "主线" : "支线"}
                  </Text>
                  <Action
                    compact
                    label={row.accepted ? "已采纳" : "采纳"}
                    disabled={row.accepted}
                    run={() => ai.adopt(row)}
                  />
                </View>
                <Text class={"text-sm" + ink}>{row.summary}</Text>
              </View>
            ))}
          </View>
        ) : (
          <View class="gap-2 pb-3">
            <Text class={"text-sm" + ink}>
              {destination(ai.preview()?.model)} · {ai.preview()?.model}
            </Text>
            <Text class={"text-sm" + ink}>{ai.preview()?.text}</Text>
          </View>
        )}
      </Scroll>
      {p.m.detached() && isRemote(ai.preview()?.model) && !ai.rows().length ? (
        <Text class={"text-xs" + ink}>
          核对云端请求时将收回侧栏，在主窗口确认。
        </Text>
      ) : null}
      {!ai.rows().length ? (
        <Action
          compact
          tone="primary"
          disabled={ai.busy()}
          label={
            ai.busy()
              ? "生成中…"
              : isRemote(ai.preview()?.model)
                ? "核对云端请求"
                : "确认生成故事线"
          }
          run={() => {
            if (p.m.detached() && isRemote(ai.preview()?.model)) p.m.dock();
            void ai.generate();
          }}
        />
      ) : null}
    </View>
  );
}
