import { View } from "nsh";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";
import type { ApplicationState } from "../state/application";
export function Threads(p: { app: ApplicationState }) {
  const m = p.app.studio.directory;
  return (
    <View class="gap-2">
      <Action
        label={m.opened() ? "收起对话管理" : "搜索与管理对话"}
        run={() => m.opened.set(!m.opened())}
      />
      {m.opened() ? (
        <View class="gap-2">
          <Field
            testID="threadQuery"
            placeholder="搜索问题、回答或分组"
            value={m.query()}
            change={(s) => m.query.set(s)}
          />
          <View class="flex-row flex-wrap gap-2">
            <Action
              label={m.trash() ? "返回在用对话" : "对话回收站"}
              run={() => {
                m.trash.set(!m.trash());
                m.filter.set("");
                m.query.set("");
              }}
            />
            <Action label="全部分组" run={() => m.filter.set("")} />
            {m.groups().map((g) => (
              <Action label={"分组 · " + g} run={() => m.filter.set(g)} />
            ))}
          </View>
          {!m.trash() && p.app.studio.history().length > 0 ? (
            <View class="gap-1">
              <Field
                testID="threadGroup"
                placeholder="当前对话分组，留空移出"
                value={m.group()}
                change={(s) => m.group.set(s)}
              />
              <Action label="设置当前对话分组" run={m.assign} />
            </View>
          ) : null}
          {m.results().map((r) => (
            <View class="gap-1">
              <Action
                label={
                  (m.trash() ? "恢复对话 · " : "打开对话 · ") +
                  r.turn!.question.slice(0, 35)
                }
                run={() =>
                  m.trash()
                    ? m.change(r.turn!.thread, true)
                    : m.select(r.turn!.thread)
                }
              />
              {!m.trash() ? (
                <Action
                  label={"回收对话 · " + r.turn!.question.slice(0, 35)}
                  run={() => m.change(r.turn!.thread, false)}
                />
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
