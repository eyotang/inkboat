import { View, Text, computed } from "nsh";
import { Input } from "nsh/base";
import { Action } from "../ui/Action";
import { extras, steps } from "../core/plans";
import type { ApplicationState } from "../state/application";
const fields = [
  [
    ["direction", "创作方向"],
    ["idea", "灵感"],
  ],
  [
    ["platform", "发布平台"],
    ["reader", "目标读者"],
    ["genre", "小说类型或自定义"],
    ["model", "本次本机模型"],
  ],
  [["outline", "首行书名，其后每行一个章题"]],
  [
    ["settings", "人物、背景与故事设定"],
    ["details", "章节细纲（可选，建书后保存在大纲卡）"],
  ],
] as const;
export function Plans(p: { app: ApplicationState }) {
  const m = p.app.plans;
  const step = computed<number>(() => m.active()?.step ?? 0),
    editing = computed<boolean>(() => !!m.active() && !m.active()?.created);
  return (
    <View class="gap-2">
      <Action
        label={m.open() ? "收起建书" : "四步工作流建书"}
        run={() => m.open.set(!m.open())}
      />
      {m.open() ? (
        <View class="gap-2">
          <Action label="新建工作流草稿" run={m.start} />
          {p.app.session.b().plans.map((row, i) => (
            <View class="gap-1">
              <Action
                label={
                  (row.created ? "复制已建书方案" : "续跑") +
                  " " +
                  (i + 1) +
                  " · " +
                  row.idea.slice(0, 20)
                }
                run={() => (row.created ? m.fork(row) : m.select(row))}
              />
              {!m.busy() ? (
                m.deleting() === row ? (
                  <View class="gap-1">
                    <Text class="dark:text-white">
                      删除方案 {i + 1}「{row.idea}
                      」后不可恢复，已建作品不会被删除。
                    </Text>
                    <Action label="确认删除方案" run={m.remove} />
                    <Action label="保留方案" run={() => m.pending.set(null)} />
                  </View>
                ) : (
                  <Action
                    label={"删除方案 " + (i + 1)}
                    run={() => m.pending.set(row)}
                  />
                )
              ) : null}
            </View>
          ))}
          {editing() ? (
            <View class="gap-2">
              <Text class="dark:text-white">
                第 {(m.active()?.step ?? 0) + 1} 步 ·{" "}
                {steps[m.active()?.step ?? 0]}
              </Text>
              {fields[step()].map(([key, title]) => (
                <Input
                  class={
                    ["outline", "settings", "details", "idea"].includes(key)
                      ? "h-28 dark:text-white"
                      : "h-9 dark:text-white"
                  }
                  multiline={[
                    "outline",
                    "settings",
                    "details",
                    "idea",
                  ].includes(key)}
                  testID={"plan-" + key}
                  placeholder={title}
                  value={m.active()?.[key] ?? ""}
                  onChange={(e) => m.update(key, e.value)}
                />
              ))}
              {step() === 1 ? (
                <View class="gap-2">
                  <View class="flex-row flex-wrap gap-2">
                    {(
                      [
                        ["platform", "番茄小说"],
                        ["platform", "起点中文网"],
                        ["reader", "男频"],
                        ["reader", "女频"],
                        ["genre", "玄幻"],
                        ["genre", "悬疑"],
                        ["genre", "言情"],
                      ] as const
                    ).map(([k, label]) => (
                      <Action label={label} run={() => m.update(k, label)} />
                    ))}
                  </View>
                  {(Object.keys(extras) as (keyof typeof extras)[]).map((k) => (
                    <View>
                      <Text class="dark:text-white">{extras[k]}（可选）</Text>
                      <Input
                        testID={"plan-" + k}
                        class="h-9 dark:text-white"
                        value={m.active()?.[k] ?? ""}
                        onChange={(e) => m.update(k, e.value)}
                      />
                    </View>
                  ))}
                </View>
              ) : null}
              {(m.active()?.step ?? 0) >= 2 ? (
                <Action label="预览本步生成输入" run={m.prepare} />
              ) : null}
              {step() === 3 ? (
                <Action label="预览后台细纲输入" run={m.previewDetails} />
              ) : null}
              {m.preview() ? (
                <View>
                  <Text class="dark:text-white">
                    本次模型 · {m.active()?.model}
                  </Text>
                  <Text class="dark:text-white">{m.preview()}</Text>
                  <Action label="确认发送到本机模型" run={m.confirm} />
                </View>
              ) : null}
              <View class="flex-row flex-wrap gap-3">
                <Action label="上一步" run={() => m.advance(-1)} />
                <Action
                  label="暂存并收起"
                  run={() => {
                    p.app.session.edit(() => {});
                    m.open.set(false);
                  }}
                />
                {m.active()?.step === 3 ? (
                  <Action label="按方案建书并编辑" run={m.create} />
                ) : (
                  <Action label="下一步" run={() => m.advance(1)} />
                )}
              </View>
              <Text class="dark:text-white">{m.message()}</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
