import { View, Text, signal } from "nsh";
import type { ApplicationState } from "../state/application";
import {
  claudePreset,
  providers,
  providerUrl,
  remoteCode,
  remoteTarget,
  type Provider,
} from "../core/providers";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";

export function Providers(p: {
  app: ApplicationState;
  select: (code: string) => void;
}) {
  const app = p.app,
    remote = app.remote;
  const current = () => remoteTarget(app.assistant.model());
  const open = signal(false);
  const provider = signal<Provider>(providers[0]);
  const name = signal("");
  const code = () => remoteCode(provider(), name());
  const valid = () => !!remoteTarget(code());
  const ink = "text-sm text-[#544637] dark:text-[#efe8db]";
  function toggle() {
    if (!open()) {
      provider.set(current()?.provider ?? providers[0]);
      name.set(current()?.model ?? "");
      remote.status.set("");
    }
    open.set(!open());
  }
  return (
    <View class="gap-3">
      <View class="flex-row items-center gap-2 flex-wrap">
        <Action
          label={open() ? "收起云端供应商" : "云端供应商"}
          compact
          selected={open()}
          run={toggle}
        />
        {current() ? (
          <Text class={ink}>
            {current()!.provider.name} · {current()!.model}
          </Text>
        ) : null}
        {remote.remembered().length ? (
          <Action compact label="忘记本次所有密钥" run={remote.clear} />
        ) : null}
      </View>
      {open() ? (
        <View class="gap-3 p-3 rounded-xl bg-[#998e7815]">
          <Text class={ink}>
            云端文字模型 ·
            按次核对发送内容，密钥仅在请求预览中输入。行内自动续写限本机模型。
          </Text>
          <View class="flex-row gap-2 flex-wrap">
            {providers.map((item) => (
              <Action
                label={item.name}
                compact
                selected={item.id === provider().id}
                run={() => {
                  if (provider() !== item) name.set("");
                  provider.set(item);
                  remote.status.set("");
                }}
              />
            ))}
          </View>
          <Text class={ink}>{providerUrl(provider())}</Text>
          {provider().id === "claude" ? (
            <Text class={ink}>
              Anthropic Messages · 预设上下文 {claudePreset.maxContext}
              ，默认最大输出 {claudePreset.maxOutputTokens}{" "}
              tokens。支持流式续写与工具对话。
            </Text>
          ) : null}
          <Field
            testID="remoteModel"
            value={name()}
            placeholder={
              provider().id === "claude"
                ? "输入 Claude 模型 ID"
                : "输入供应商的模型代码"
            }
            change={(v) => {
              name.set(v);
              remote.status.set("");
            }}
          />
          <View class="flex-row flex-wrap gap-2 items-center">
            <Action
              label="测试云端连接"
              disabled={!valid() || remote.testing()}
              run={() =>
                remote.test(code(), app.models.profiles.services.runLocal)
              }
            />
            <Action
              label="选为当前模型"
              tone="primary"
              disabled={!valid() || remote.testing()}
              run={() => {
                p.select(code());
                open.set(false);
              }}
            />
            {remote.status() ? (
              <Text class={ink}>{remote.status()}</Text>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}
