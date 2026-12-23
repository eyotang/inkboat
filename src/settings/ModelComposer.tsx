import {
  refreshConnection,
  saveConnection,
  testConnection,
} from "../state/modelManager";
import { signal, Text, View, cleanup } from "nsh";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";
import type { ApplicationState } from "../state/application";
import {
  codeOnly,
  compatiblePrefix,
  modelCode,
  modelProbe,
  type ModelProfile,
} from "../core/modelProfiles";

export const card =
  "p-4 gap-3 border border-[#998e7840] shadow-sm rounded-xl bg-[#fbfaf6] dark:bg-[#282722]";
export const label = "text-sm text-[#483d35] dark:text-[#ede7db]";
export const hint = "text-xs text-[#675b50] dark:text-[#cfc7ba]";
export const title = "text-base font-bold text-[#342b25] dark:text-[#f6efe6]";

export function TestStatus(p: { app: ApplicationState }) {
  const m = p.app.models.profiles;
  return (
    <>
      {m.testing() ? (
        <View class="flex-row gap-2 items-center">
          <Text class={"flex-1 " + label}>
            等待模型回复 · {m.testing()} · {m.elapsed()} 秒
          </Text>
          <Action
            compact
            label="取消测试"
            run={() => {
              m.cancel();
              p.app.toast.show("modelNotice", "测试已取消");
            }}
          />
        </View>
      ) : m.result() ? (
        <Text class={label}>{m.result()}</Text>
      ) : null}
    </>
  );
}

export function ModelComposer(p: {
  app: ApplicationState;
  original?: ModelProfile;
  code: string;
  close: () => void;
  wide: boolean;
  protocol: boolean;
}) {
  const m = p.app.models,
    profiles = m.profiles;
  const before = p.original,
    params = before?.parameters;
  const compatible = signal(
    p.code ? p.code.startsWith(compatiblePrefix) : p.protocol,
  );
  const code = signal(codeOnly(p.code)),
    name = signal(before?.name ?? codeOnly(p.code));
  const text = (v?: number) => (v === undefined ? "" : String(v));
  const context = signal(text(params?.context)),
    output = signal(text(params?.output)),
    temperature = signal(text(params?.temperature)),
    top = signal(text(params?.topP));
  const think = signal<boolean | undefined>(params?.think),
    wait = signal<ModelProfile["wait"]>(before?.wait ?? 300);
  const disabled = () =>
    profiles.loading() ||
    profiles.locked() ||
    profiles.saving() ||
    !!profiles.testing();
  const advance = signal(false),
    showList = signal(false);
  const number = (v: string) => (v.trim() ? Number(v.trim()) : undefined);
  function row(): ModelProfile {
    return {
      name: name().trim(),
      code: modelCode(code(), compatible()),
      enabled: before?.enabled ?? true,
      wait: wait(),
      parameters: {
        temperature: number(temperature()),
        output: number(output()),
        topP: number(top()),
        ...(compatible() ? {} : { context: number(context()), think: think() }),
      },
    };
  }
  function changed() {
    profiles.cancel();
    profiles.result.set("");
    profiles.message.set("");
  }
  function pick(value: string) {
    changed();
    if (!name().trim() || name() === code()) name.set(codeOnly(value));
    code.set(codeOnly(value));
    showList.set(false);
  }
  async function save() {
    const model = row();
    if (await saveConnection(p.app, model, before)) {
      if (!p.app.assistant.model() && model.enabled)
        p.app.assistant.model.set(model.code);
      p.close();
    }
  }
  const field = (
    caption: string,
    id: string,
    variable: typeof output,
    placeholder: string,
  ) => (
    <View class="flex-1 gap-1">
      <Text class={label}>{caption}</Text>
      <Field
        testID={id}
        value={variable()}
        placeholder={placeholder}
        change={(v) => {
          changed();
          variable.set(v);
        }}
      />
    </View>
  );
  cleanup(profiles.cancel);
  return (
    <View class={card}>
      <View class="flex-row items-center">
        <Text class={"flex-1 " + title}>
          {before ? "编辑模型" : "添加模型"}
        </Text>
        <Action
          compact
          label="取消"
          disabled={profiles.saving()}
          run={p.close}
        />
      </View>
      <Text class={title}>供应商</Text>
      <View class="flex-row gap-3">
        {[false, true].map((isV1) => (
          <Action
            label={isV1 ? "OpenAI 兼容" : "Ollama"}
            selected={isV1 === compatible()}
            disabled={!!before && isV1 !== compatible()}
            run={() => {
              changed();
              compatible.set(isV1);
              showList.set(false);
            }}
          />
        ))}
      </View>
      <Text class={hint}>
        文字生成 · 仅本机 http://127.0.0.1:11434
        {compatible() ? "/v1/chat/completions" : "/api/generate"}
      </Text>
      <Text class={title}>连接信息</Text>
      <View class={p.wide ? "flex-row gap-3 items-end" : "gap-3"}>
        <View class={p.wide ? "flex-1 gap-1" : "gap-1"}>
          <Text class={label}>模型名称</Text>
          <Field
            testID="profileName"
            value={name()}
            placeholder="例如，长篇创作"
            change={(v) => {
              changed();
              name.set(v);
            }}
          />
        </View>
        <View class={p.wide ? "flex-1 gap-1" : "gap-1"}>
          <Text class={label}>模型代码</Text>
          {before ? (
            <Text class={"h-10 py-2 " + label}>{code()}</Text>
          ) : (
            <View class="flex-row gap-2">
              <Field
                grow
                testID="profileCode"
                value={code()}
                placeholder="输入本机模型代码"
                change={(v) => {
                  changed();
                  code.set(v);
                }}
              />
              <Action
                label="拉取"
                disabled={m.busy()}
                run={() => {
                  showList.set(true);
                  void refreshConnection(p.app, compatible());
                }}
              />
            </View>
          )}
        </View>
      </View>
      {showList() ? (
        <View class="gap-2">
          <Text class={hint}>{m.message()}</Text>
          <View class="flex-row flex-wrap gap-2">
            {m
              .rows()
              .filter((c) => c.startsWith(compatiblePrefix) === compatible())
              .map((value) => (
                <Action
                  compact
                  label={codeOnly(value)}
                  run={() => pick(value)}
                />
              ))}
          </View>
        </View>
      ) : null}
      {before ? (
        <Text class={hint}>
          切换接口或代码时请另建模型，已绑定的场景仍使用原代码。
        </Text>
      ) : null}
      <View class="flex-row gap-3">
        {!compatible()
          ? field("最大上下文", "profileContext", context, "1024 – 1000000")
          : null}
        {field("最大输出 Tokens", "profileOutput", output, "128 – 1000000")}
      </View>
      <View class="flex-row gap-3">
        {field("采样温度", "profileTemperature", temperature, "0 – 2")}
        {field("Top P", "profileTopP", top, "大于 0，至多 1")}
      </View>
      <Text class={hint}>
        留空沿用本机服务默认参数。场景提示词设有采样温度时，使用该场景的温度。
      </Text>
      {!compatible() ? (
        <View class="flex-row flex-wrap items-center gap-2">
          <Text class={label}>思考模式</Text>
          {([undefined, false, true] as const).map((v) => (
            <Action
              compact
              label={v === undefined ? "跟随模型默认" : v ? "开启" : "关闭"}
              selected={think() === v}
              run={() => {
                changed();
                think.set(v);
              }}
            />
          ))}
        </View>
      ) : null}
      <View class="flex-row items-center flex-wrap gap-2">
        <Action
          compact
          label="高级设置"
          selected={advance()}
          run={() => advance.set(!advance())}
        />
        {advance() ? (
          <View class="flex-row items-center gap-2">
            <Text class={hint}>连接测试超时</Text>
            {([120, 300, 600] as const).map((n) => (
              <Action
                compact
                label={n / 60 + " 分钟"}
                selected={wait() === n}
                run={() => wait.set(n)}
              />
            ))}
          </View>
        ) : null}
      </View>
      <Text class={hint}>
        测试仅向本机发送固定短句，不读取作品或填写的草稿。{modelProbe}
      </Text>
      <TestStatus app={p.app} />
      {profiles.message() ? (
        <Text class="text-sm text-[#a83725] dark:text-[#ffb29a]">
          {profiles.message()}
        </Text>
      ) : null}
      <View class="flex-row gap-2 justify-end items-center border-t border-[#998e7844] pt-3">
        <Action
          label="测试连接"
          disabled={disabled()}
          run={() => void testConnection(p.app, row())}
        />
        <Action
          label={before ? "保存修改" : "保存模型"}
          tone="primary"
          disabled={disabled()}
          run={save}
        />
      </View>
    </View>
  );
}
