import { View, Text } from "nsh";
import type { ApplicationState } from "../state/application";
import { Field } from "../ui/Field";
import { Action } from "../ui/Action";
export function Skills(p: { app: ApplicationState }) {
  const m = p.app.studio.context.skills;
  return (
    <View class="gap-1">
      <Action
        label={m.open() ? "收起技能库" : "本书技能库"}
        run={() => m.open.set(!m.open())}
      />
      {m.active() ? (
        <Action
          label={"移除本轮技能 · " + m.active()!.name}
          run={() => m.choose(null)}
        />
      ) : null}
      {m.open() ? (
        <View class="gap-1">
          <Text class="dark:text-white">
            每轮可选一项，也可在问题框输入 /
            选择。确认时仅带入名称和正文，说明仅供本机查阅。技能随全库 JSON
            保存。
          </Text>
          {m.draft() ? (
            <View class="gap-1">
              <Field
                testID="skillName"
                placeholder="技能名称"
                value={m.name()}
                change={(name) => m.name.set(name)}
              />
              <Field
                testID="skillSummary"
                placeholder="技能描述"
                value={m.summary()}
                change={(summary) => m.summary.set(summary)}
              />
              <Field
                testID="skillBody"
                placeholder="技能正文"
                value={m.body()}
                change={(body) => m.body.set(body)}
              />
              <Text class="dark:text-white">{m.error()}</Text>
              <Action label="保存技能" run={m.save} />
              <Action label="取消编辑技能" run={m.cancel} />
            </View>
          ) : m.deleting() ? (
            <View class="gap-1">
              <Text class="dark:text-white">
                删除「{m.deleting()!.name}」后无法撤销
              </Text>
              <Action label="确认删除技能" run={m.remove} />
              <Action label="保留技能" run={m.cancel} />
            </View>
          ) : (
            <View class="gap-1">
              <Action label="新建技能" run={() => m.start(null)} />
              {m.list().map((s) => (
                <View class="gap-1">
                  <Text class="dark:text-white">
                    {s.name} · {s.summary}
                  </Text>
                  {s.enabled && m.active() !== s ? (
                    <Action
                      label={"选用技能 · " + s.name}
                      run={() => m.choose(s)}
                    />
                  ) : null}
                  <Action
                    label={"编辑技能 · " + s.name}
                    run={() => m.start(s)}
                  />
                  <Action
                    label={(s.enabled ? "停用 · " : "启用 · ") + s.name}
                    run={() => m.toggle(s)}
                  />
                  <Action
                    label={"删除技能 · " + s.name}
                    run={() => m.deleting.set(s)}
                  />
                </View>
              ))}
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}
