import { View, Text, signal } from "nsh";
import type { ApplicationState } from "../state/application";
import {
  claudePreset,
  providers,
  providerUrl,
  remoteCode,
  remoteTarget,
  validApiKey,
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
  const key = signal(""),
    status = signal(""),
    profiles = app.models.profiles;
  let pending: AbortController | undefined;
  function resetProbe() {
    pending?.abort();
    pending = undefined;
    status.set("");
  }
  async function probe() {
    const id = code();
    if (!key().trim() && !remote.remembered().includes(id)) {
      status.set("请填写 API Key 后重试");
      return;
    }
    if (key().trim() && !validApiKey(key().trim())) {
      status.set("请检查 API Key 格式");
      return;
    }
    const request = (pending = new AbortController());
    status.set("正在测试");
    const reply = await profiles.probe(
      { code: id, name: name(), enabled: true, parameters: {}, wait: 120 },
      request.signal,
      key().trim(),
    );
    if (pending !== request) return;
    pending = undefined;
    if (id === code() && open())
      status.set(reply?.ok ? "已连接 · " + id : reply?.message || "测试未通过");
  }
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
    }
    resetProbe();
    key.set("");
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
          <Action
            compact
            label="忘记所有模型密钥"
            run={() => {
              resetProbe();
              key.set("");
              remote.clear();
            }}
          />
        ) : null}
      </View>
      {open() ? (
        <View class="gap-3 p-3 rounded-xl bg-[#998e7815]">
          <Text class={ink}>
            云端文字模型 ·
            测试仅发送固定短句，写作请求仍需核对。行内自动续写限本机模型。
          </Text>
          <View class="flex-row gap-2 flex-wrap">
            {providers.map((item) => (
              <Action
                label={item.name}
                compact
                selected={item.id === provider().id}
                run={() => {
                  if (provider() !== item) {
                    name.set("");
                    key.set("");
                  }
                  provider.set(item);
                  resetProbe();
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
              resetProbe();
            }}
          />
          <Field
            testID="provider-test-key"
            masked
            value={key()}
            placeholder="API Key · 仅用于连接测试"
            change={(v) => {
              key.set(v);
              resetProbe();
            }}
          />
          <View class="flex-row flex-wrap gap-2 items-center">
            <Action
              label="测试云端连接"
              disabled={!valid() || !!profiles.testing()}
              run={probe}
            />
            <Action
              label="选为当前模型"
              tone="primary"
              disabled={!valid() || !!profiles.testing()}
              run={() => {
                key.set("");
                p.select(code());
                open.set(false);
              }}
            />
            {status() ? <Text class={ink}>{status()}</Text> : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}
