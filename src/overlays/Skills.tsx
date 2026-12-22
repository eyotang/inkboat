import { View, Text } from "nsh";
import { Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Field } from "../ui/Field";
import { Action } from "../ui/Action";
import { SkillSamples } from "./SkillSamples";
export function Skills(p: {
  app: ApplicationState;
  page?: boolean;
  back?: () => void;
}) {
  const m = p.app.studio.context.skills;
  const hint = "text-sm text-[#665a4c] dark:text-[#d8cabd]";
  return (
    <View class="gap-2">
      {p.page ? null : (
        <Action
          label={m.open() ? "收起技能库" : "本书技能库"}
          run={() => m.open.set(!m.open())}
        />
      )}
      {m.active() ? (
        <Action
          label={"移除本轮技能 · " + m.active()!.name}
          run={() => m.choose(null)}
        />
      ) : null}
      {p.page || m.open() ? (
        <View class="gap-3">
          {m.draft() ? (
            <View class="gap-2">
              <Text class={hint}>
                核对后保存到本书。脚本仅保存为文本，每次运行都要单独确认。
              </Text>
              <Field
                testID="skillName"
                placeholder="技能名称"
                value={m.name()}
                change={(v) => m.name.set(v)}
              />
              <Field
                testID="skillSummary"
                placeholder="技能描述"
                value={m.summary()}
                change={(v) => m.summary.set(v)}
              />
              <Input
                multiline
                testID="skillBody"
                placeholder="技能正文"
                value={m.body()}
                class="rounded-lg border border-[#95826a55] p-3 text-[#3e3229] bg-[#fffefa] dark:bg-[#30291f] dark:text-white"
                style={{ height: p.page ? 285 : 130 }}
                onChange={(e) => m.body.set(e.value)}
              />
              {m.files().length ? (
                <View class="gap-1">
                  {m.files().map((file) => (
                    <Text class={hint}>
                      {file.path} · {file.content.length} 字符
                    </Text>
                  ))}
                  <SkillSamples files={m.files()} name={m.name()} />
                </View>
              ) : null}
              <View class="flex-row gap-2 flex-wrap">
                <Action label="保存技能" tone="primary" run={m.save} />
                <Action label="取消编辑技能" run={m.cancel} />
              </View>
            </View>
          ) : m.deleting() ? (
            <View class="gap-2">
              <Text class="dark:text-white">
                {m.builtin(m.deleting()!)
                  ? "恢复内置内容会清除本书的自定义版本。"
                  : "删除「" + m.deleting()!.name + "」后无法撤销"}
              </Text>
              <Action
                label={
                  m.builtin(m.deleting()!) ? "确认恢复默认" : "确认删除技能"
                }
                run={m.remove}
              />
              <Action label="保留技能" run={m.cancel} />
            </View>
          ) : (
            <View class="gap-3">
              <View class="flex-row items-center gap-2 flex-wrap">
                <Text class={hint + " flex-1 min-w-[162px]"}>
                  在输入框使用 / 选择技能，发送前可核对原文。
                </Text>
                <Action
                  compact
                  label="导入 SKILL.md"
                  disabled={m.reading()}
                  run={() => m.load()}
                />
                <Action
                  compact
                  label="导入文件夹"
                  disabled={m.reading()}
                  run={() => m.load(true)}
                />
                <Action
                  compact
                  label="导入含脚本的技能包"
                  disabled={m.reading()}
                  run={() => m.load(true, true)}
                />
                <Action
                  compact
                  label="新建技能"
                  tone="primary"
                  disabled={m.reading()}
                  run={() => m.start(null)}
                />
              </View>
              {[...m.list(), ...m.builtins()].map((s) => (
                <View class="border-t border-[#9d86663b] py-3 gap-2">
                  <Text class="font-bold dark:text-white">
                    {s.name} ·{" "}
                    {m.builtin(s)
                      ? m.list().includes(s)
                        ? "本书自定义"
                        : "内置"
                      : "作者技能"}
                    {s.enabled ? "" : " · 已停用"}
                  </Text>
                  <Text class={hint}>{s.summary}</Text>
                  {s.enabled && "files" in s && s.files?.length ? (
                    <SkillSamples files={s.files} name={s.name} />
                  ) : null}
                  <View class="flex-row flex-wrap gap-2">
                    {s.enabled && m.active() !== s ? (
                      <Action
                        compact
                        label={"选用技能 · " + s.name}
                        run={() => {
                          m.choose(s);
                          p.back?.();
                        }}
                      />
                    ) : null}
                    <Action
                      compact
                      label={"编辑技能 · " + s.name}
                      run={() => m.start(s)}
                    />
                    <Action
                      compact
                      label={(s.enabled ? "停用 · " : "启用 · ") + s.name}
                      run={() => m.toggle(s)}
                    />
                    {m.list().includes(s) ? (
                      <Action
                        compact
                        label={
                          (m.builtin(s) ? "恢复默认 · " : "删除技能 · ") +
                          s.name
                        }
                        run={() => m.deleting.set(s)}
                      />
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          )}
          {m.error() ? (
            <Text class="text-[#933820] dark:text-[#ffbaa6]">{m.error()}</Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
