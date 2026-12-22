import { View, Text, cleanup, signal } from "nsh";
import { Action } from "../ui/Action";
import type { ApplicationState } from "../state/application";
export function PiTrash(p: { app: ApplicationState }) {
  const m = p.app.studio.piTrash,
    show = signal(false);
  cleanup(m.reset);
  return (
    <View class="gap-2">
      {m.message() ? (
        <Text class="text-sm dark:text-[#f2dfcc]">{m.message()}</Text>
      ) : null}
      {m.review() ? (
        <View class="rounded-md border border-[#cb8c76] p-2 gap-2">
          <Text class="text-sm dark:text-[#f2dfcc]">
            彻底删除{m.review()!.label}
            ？将移除本书对话、分支、候选和对应会话文件，无法撤销。已采用的稿件和旧备份保留。
          </Text>
          <Action
            compact
            disabled={m.working()}
            label="取消删除对话"
            run={m.reset}
          />
          <Action
            compact
            disabled={m.working()}
            label="确认彻底删除"
            run={m.confirm}
            tone="destructive"
          />
        </View>
      ) : m.titles().length ? (
        <View class="gap-1">
          <Action
            compact
            label={show() ? "收起永久删除" : "管理回收站"}
            run={() => show.set(!show())}
          />
          {show() ? (
            <View class="gap-1">
              {m.titles().map(([id, name]) => (
                <Action
                  compact
                  tone="danger"
                  label={"彻底删除 · " + name.slice(0, 28)}
                  run={() => m.prepare(id)}
                />
              ))}
              <Action
                compact
                tone="danger"
                label="清空回收站"
                run={() => m.prepare()}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
