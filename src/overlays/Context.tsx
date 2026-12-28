import { View, Text } from "nsh";
import type { ApplicationState } from "../state/application";
import { fields } from "../state/context";
import { Field } from "../ui/Field";
import { Action } from "../ui/Action";
export function Context(p: { app: ApplicationState }) {
  const m = p.app.studio.context;
  return (
    <View class="gap-1">
      <Action
        label={m.open() ? "收起本轮参考" : "记忆、故事状态与写作资源"}
        run={() => m.open.set(!m.open())}
      />
      {m.open() ? (
        <View class="gap-2">
          <Text class="dark:text-white">
            内容保存在本书。只带入本轮选中的非空内容，生成后清除选择。
          </Text>
          {p.app.session.provenance.pending(p.app.session.b()).length?<Text class="dark:text-white">已隔离来源不明的旧卡。请在工具中核对旧卡来源。</Text>:null}
          {fields.map((key, i) => (
            <View class="gap-1">
              <Field
                testID={"context" + i}
                placeholder={key}
                value={m.value(key)}
                change={(v) => m.update(key, v)}
              />
              <Action
                label={(m.selected().includes(key) ? "移除" : "带入") + key}
                run={() => m.toggle(key)}
              />
            </View>
          ))}
          <Field
            testID="resourceQuery"
            placeholder="查资源名、标签、内容、角色别名或分组"
            value={m.query()}
            change={(v) => m.query.set(v)}
          />
          <Text class="dark:text-white">
            已选 {m.cards().filter((c) => m.resources().includes(c)).length}{" "}
            项，筛选时保留已选项
          </Text>
          {m.visible().map((c) => (
            <Action
              label={
                (m.resources().includes(c) ? "移除资源 · " : "带入资源 · ") +
                (m.labels().get(c) ?? c.title)
              }
              run={() => m.choose(c)}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
