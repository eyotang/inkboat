import { saveConnection, testConnection } from "../state/modelManager";
import { signal, Text, View } from "nsh";
import type { ApplicationState } from "../state/application";
import {
  canonicalModel,
  codeOnly,
  compatiblePrefix,
  interfaceLabel,
  type ModelProfile,
} from "../core/modelProfiles";
import { Action } from "../ui/Action";
import { label, hint } from "./ModelComposer";

type Props = {
  app: ApplicationState;
  rows: ModelProfile[];
  wide: boolean;
  inUse: (code: string) => boolean;
  select: (code: string) => void;
  edit: (row: ModelProfile) => void;
};

export function ModelTable(p: Props) {
  const profiles = p.app.models.profiles,
    current = p.app.assistant.model;
  const deletion = signal<ModelProfile | null>(null);
  const busy = () =>
    profiles.saving() || !!profiles.testing() || profiles.locked();
  async function remove(row: ModelProfile) {
    if (p.inUse(row.code)) return;
    if (await saveConnection(p.app, null, row)) {
      if (canonicalModel(current()) === row.code) current.set("");
      profiles.result.set("");
      deletion.set(null);
    }
  }
  function toggle(row: ModelProfile) {
    deletion.set(null);
    void saveConnection(p.app, { ...row, enabled: !row.enabled }, row);
  }
  return (
    <View class="gap-2">
      {p.wide ? (
        <View class="flex-row items-center gap-2 py-2 bg-[#998e7814] rounded-md">
          <Text class={"flex-1 " + hint}>模型名称</Text>
          <Text class={"flex-1 " + hint}>模型代码</Text>
          <Text class={"w-14 " + hint}>场景</Text>
          <Text class={"w-20 text-center " + hint}>状态</Text>
          <Text class={"w-20 " + hint}>测试</Text>
          <Text class={"w-32 " + hint}>接口</Text>
          <Text class={"w-[208px] text-center " + hint}>操作</Text>
        </View>
      ) : null}
      {p.rows.map((row) => (
        <View class="gap-2 border-t border-[#998e7830] pt-2">
          <View class={p.wide ? "flex-row items-center gap-2" : "gap-2"}>
            {p.wide ? (
              <>
                <View class="flex-1 gap-1">
                  <Text class={"font-bold line-clamp-2 " + label}>
                    {row.name}
                  </Text>
                  <Text class={hint}>{interfaceLabel(row.code)}</Text>
                </View>
                <Text class={"flex-1 line-clamp-2 " + label}>
                  {codeOnly(row.code)}
                </Text>
                <Text class={"w-14 " + hint}>文本</Text>
                <View class="w-20 items-center">
                  <Text class={hint}>{row.enabled ? "已启用" : "已禁用"}</Text>
                  <Action
                    compact
                    label={row.enabled ? "禁用模型" : "启用模型"}
                    disabled={busy()}
                    run={() => toggle(row)}
                  />
                </View>
                <Text class={"w-20 " + hint}>{profiles.status(row)}</Text>
                <Text class={"w-32 " + hint}>
                  127.0.0.1:11434
                  {row.code.startsWith(compatiblePrefix) ? "/v1" : "/api"}
                </Text>
              </>
            ) : (
              <View class="gap-1">
                <Text class={"font-bold " + label}>{row.name}</Text>
                <Text class={hint}>
                  {interfaceLabel(row.code)} · {codeOnly(row.code)} ·{" "}
                  {row.enabled ? "已启用" : "已禁用"}
                </Text>
                <Text class={hint}>{profiles.status(row)}</Text>
              </View>
            )}
            <View
              class={
                "flex-row flex-wrap gap-1.5 " +
                (p.wide ? "w-[208px] justify-end" : "")
              }
            >
              <Action
                label="选用"
                compact
                selected={current() === row.code}
                disabled={!row.enabled || profiles.locked()}
                run={() => p.select(row.code)}
              />
              <Action
                label="测试"
                compact
                disabled={busy() || !row.enabled}
                run={() => testConnection(p.app, row)}
              />
              <Action
                label="编辑"
                compact
                disabled={busy()}
                run={() => p.edit(row)}
              />
              {!p.wide ? (
                <Action
                  label={row.enabled ? "禁用模型" : "启用模型"}
                  compact
                  disabled={busy()}
                  run={() => toggle(row)}
                />
              ) : null}
              <Action
                label="删除"
                compact
                tone="danger"
                disabled={busy()}
                run={() => deletion.set(row)}
              />
            </View>
          </View>
          {deletion() === row ? (
            <View class="gap-2">
              <Text class={label}>
                {p.inUse(row.code)
                  ? "请先解除默认或场景绑定，再删除模型。"
                  : "删除「" +
                    row.name +
                    "」的本机配置？模型文件和已保存的工作流草稿会保留。"}
              </Text>
              <View class="flex-row gap-2">
                <Action
                  label="取消删除"
                  compact
                  run={() => deletion.set(null)}
                />
                {!p.inUse(row.code) ? (
                  <Action
                    label="确认删除模型"
                    tone="destructive"
                    disabled={busy()}
                    compact
                    run={() => remove(row)}
                  />
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
      ))}
    </View>
  );
}
