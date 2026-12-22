import { View, Text, computed, signal } from "nsh";
import type { SkillFile } from "../core/skills";
import { styleProfile } from "../core/styleExamples";
import { Field } from "../ui/Field";
import { Action } from "../ui/Action";

export function SkillSamples(p: { files: SkillFile[]; name: string }) {
  const open = signal(false),
    query = signal(""),
    page = signal(0);
  const hint = "text-sm text-[#665a4c] dark:text-[#d8cabd]";
  const samples = computed(() => {
    if (!p.files.some((f) => f.path === "references/examples.json")) return [];
    try {
      return styleProfile(p.files).samples;
    } catch {
      return null;
    }
  });
  const matches = computed(() => {
    const needle = query().trim().toLowerCase();
    return (samples() ?? []).filter(
      (row) =>
        !needle ||
        [row.scene, row.from, row.text, row.id].some((text) =>
          text.toLowerCase().includes(needle),
        ),
    );
  });
  const sample = () => matches()[page()];
  return (
    <View class="gap-2">
      {samples()?.length ? (
        <View class="flex-row flex-wrap gap-2 items-center">
          <Text class={hint}>
            {"文风样本库 · " + samples()!.length + " 段"}
          </Text>
          <Action
            compact
            label={(open() ? "收起文风样本" : "查看文风样本") + " · " + p.name}
            run={() => open.set(!open())}
          />
        </View>
      ) : (
        <Text class={hint}>
          {samples()
            ? "技能附件 " + p.files.length + " 份，均按文本保存。"
            : "文风样本库损坏，无法读取。"}
        </Text>
      )}
      {open() ? (
        <View class="gap-2 border rounded-lg border-[#95826a55] p-3">
          <Text class={hint}>{p.files.map((f) => f.path).join(" · ")}</Text>
          <Field
            testID={"skillSampleQuery-" + p.name}
            placeholder="查找场景、出处、段落或编号"
            value={query()}
            change={(v) => {
              query.set(v);
              page.set(0);
            }}
          />
          {sample() ? (
            <View class="gap-2">
              <View class="flex-row items-center flex-wrap gap-2">
                <Text class="font-bold dark:text-white">
                  {sample().scene +
                    " · " +
                    (page() + 1) +
                    " / " +
                    matches().length}
                </Text>
                <Action
                  compact
                  label="上一条样本"
                  disabled={!page()}
                  run={() => page.set(page() - 1)}
                />
                <Action
                  compact
                  label="下一条样本"
                  disabled={page() + 1 >= matches().length}
                  run={() => page.set(page() + 1)}
                />
              </View>
              <Text class={hint}>{sample().from + " · " + sample().id}</Text>
              <Text class="text-[#3e3229] dark:text-white">
                {sample().text}
              </Text>
            </View>
          ) : (
            <Text class={hint}>没有匹配的样本</Text>
          )}
        </View>
      ) : null}
    </View>
  );
}
