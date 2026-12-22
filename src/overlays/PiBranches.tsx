import { threadEvent } from "../core/threadGroups";
import { Text, View } from "nsh";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
export function PiBranches(p: { app: ApplicationState }) {
  const m = p.app.studio,
    h = m.timeline;
  const current = () => m.history()[0];
  return (
    <View class="gap-2">
      {h.rows()[0]?.pi ? (
        <View class="gap-2">
          <View class="flex-row items-center flex-wrap gap-2">
            <Action
              compact
              label={h.expanded() ? "收起会话记录" : "会话记录"}
              run={() => h.expanded.set(!h.expanded())}
            />
            <Text class="text-xs text-[#685e52] dark:text-[#d3c6b5]">
              {m.history().length} 轮 · {h.leaves().length} 个分支
            </Text>
            {h.selected() ? (
              <Action
                compact
                label="回到最新回复"
                disabled={m.busy()}
                run={() => h.choose(h.rows()[0])}
              />
            ) : null}
          </View>
          {h.notice() ? (
            <View class="gap-2">
              <Text class="text-sm text-[#933727] dark:text-[#ffd3b7]">
                {h.notice()}
              </Text>
              {h.conflict() ? (
                <Action
                  label="保留原文件，按书库另存会话"
                  disabled={h.syncing() || m.busy()}
                  run={h.restore}
                />
              ) : null}
            </View>
          ) : null}
          {h.expanded() ? (
            <View class="gap-2 border rounded-lg border-[#99745155] p-3">
              <Text class="text-xs dark:text-[#e8ded0]">
                选择回复可从此处继续，后续内容将保留在原分支中。
              </Text>
              {h.rows().map((r, i) => (
                <Action
                  compact
                  row
                  selected={current() === r}
                  disabled={m.busy()}
                  label={
                    String(h.rows().length - i) +
                    " · " +
                    (threadEvent(r.turn)?.label ?? r.turn!.question)
                      .replace(/\s+/g, " ")
                      .slice(0, 40)
                  }
                  run={() => h.choose(r)}
                />
              ))}
              <Action
                compact
                label={h.file ? "在访达中显示会话文件" : "校验会话文件"}
                disabled={m.busy() || h.syncing()}
                run={h.check}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
