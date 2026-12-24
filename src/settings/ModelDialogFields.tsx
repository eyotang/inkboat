import { View, Text, computed, effect, keymap, signal, type JSX } from "nsh";
import { Input, Select, Button } from "nsh/base";
import {
  type Composer,
  type Preset,
  presets,
  ollama,
  compatible,
  stable,
} from "../state/modelComposer";
import { Glyph } from "../ui/Glyph";
import { feedback } from "../ui/Action";
import { CenterTheme, centerSerif as serif } from "./CenterParts";

const popup =
  "p-1 rounded-lg border border-[#cec6bc] bg-[#fffefa] dark:bg-[#352f29] dark:border-[#776e62] shadow-lg";
const option =
  "flex-row items-center min-h-8 px-2 rounded text-xs text-[#302820] dark:text-[#faf7ef] focus:bg-[#f3e6de] dark:focus:bg-[#594531] selected:font-bold";
type Props = { m: Composer; width: number };
type FieldName =
  | "name"
  | "model"
  | "base"
  | "context"
  | "output"
  | "temperature"
  | "topP"
  | "extra"
  | "key";

function SelectField(p: {
  id: string;
  label: string;
  disabled?: boolean;
  value: string;
  options: readonly (readonly [string, string])[];
  change: (id: string) => void;
  width: number;
}) {
  const c = CenterTheme(),
    open = signal(false);
  effect(() => {
    if (open())
      return keymap.bind("escape", () => open.set(false), {
        when: "always",
        overFocused: true,
      });
  });
  return (
    <View
      class="border h-[34px] rounded-[7px]"
      style={{
        backgroundColor: c().control,
        borderColor: open() ? c().accent : c().edge,
      }}
    >
      <Select
        testID={"model-" + p.id}
        class="flex-1"
        accessibilityLabel={p.label}
        disabled={p.disabled}
        open={open()}
        onOpenChange={(e) => open.set(e.open)}
        value={p.value}
        items={p.options.map(([value, title]) => ({ value, title }))}
        onChange={(e) => {
          if (e.value) p.change(e.value);
        }}
        cover={false}
        placement="bottom"
        align="start"
        popupClass={popup}
        itemClass={option}
        popupStyle={{ width: p.width, maxHeight: 242 }}
        trigger={
          <View class="h-8 px-[7px] flex-row gap-1.5 items-center">
            <Text
              class="text-xs flex-1 line-clamp-1"
              style={{ ...serif, color: c().ink }}
            >
              {p.options.find(([key]) => key === p.value)?.[1] ?? "请选择"}
            </Text>
            {!p.disabled ? (
              <Glyph
                name={open() ? "up" : "down"}
                size={10}
                color={c().muted + "99"}
              />
            ) : null}
          </View>
        }
      />
    </View>
  );
}

function TextField(
  p: Props & {
    name: FieldName;
    placeholder: string;
    label: string;
    id?: string;
    step?: number;
    min?: number;
    max?: number;
    readonly?: boolean;
  },
) {
  const c = CenterTheme(),
    m = p.m,
    d = m.draft;
  const focused = signal(false),
    isKey = p.name === "key",
    code = p.name === "model";
  const value = () => (p.name === "key" ? m.key() : d()[p.name]);
  const update = (s: string) => {
    if (isKey) m.inputKey(s);
    else m.change({ [p.name]: s });
  };
  const limit = {
    name: 80,
    model: 120,
    base: 500,
    context: 12,
    output: 12,
    temperature: 16,
    topP: 16,
    key: 4096,
    extra: 16384,
  }[p.name];
  function increment(delta: number) {
    const v = Number(value()),
      next = Number.isFinite(v) ? v + delta : 0;
    update(String(Math.min(p.max ?? 1000000, Math.max(p.min ?? 0, next))));
  }
  const step = (up: boolean) => (
    <Button
      class={
        "flex-1 w-6 items-center justify-center hover:bg-[#8f76551c]" + feedback
      }
      accessibilityLabel={(up ? "增加" : "减少") + p.label}
      disabled={m.saving()}
      onPress={() => increment((up ? 1 : -1) * p.step!)}
    >
      <Glyph name={up ? "up" : "down"} size={8} color={c().muted + "99"} />
    </Button>
  );
  return (
    <View
      class="flex-row items-center border rounded-[7px]"
      style={{
        backgroundColor: c().control,
        borderColor: focused() ? c().accent : c().edge,
        height: p.name === "extra" ? 78 : 34,
      }}
    >
      <Input
        class={
          "flex-1 text-xs px-1.5 " +
          (p.name === "extra" ? "py-1.5 h-[76px]" : "h-8")
        }
        testID={"model-" + (p.id ?? p.name)}
        accessibilityLabel={p.label}
        value={value()}
        readonly={m.saving() || p.readonly}
        placeholder={p.placeholder}
        style={{
          color: c().ink,
          placeholderColor: c().muted,
          textAlign: p.step ? "center" : "left",
        }}
        masked={isKey && !m.reveal()}
        multiline={p.name === "extra"}
        maxLength={limit}
        autoComplete="off"
        onCompositionChange={(e) => m.composing.set(e.composing)}
        onFocus={() => {
          focused.set(true);
          if (code && m.codes().length) m.expanded.set(true);
        }}
        onBlur={() => focused.set(false)}
        onChange={(e) => update(e.value)}
      />
      {isKey && m.key() ? (
        <Button
          accessibilityLabel={m.reveal() ? "隐藏密钥" : "显示密钥"}
          class={"h-8 w-8 items-center justify-center" + feedback}
          onPress={() => m.reveal.set(!m.reveal())}
        >
          <Glyph
            name={m.reveal() ? "eyeSlash" : "eye"}
            size={13}
            color={c().muted}
          />
        </Button>
      ) : null}
      {isKey && m.remembered() ? (
        <Button class={"px-2 h-8 justify-center" + feedback} onPress={m.forget}>
          <Text class="text-xs" style={{ ...serif, color: c().accent }}>
            忘记密钥
          </Text>
        </Button>
      ) : null}
      {p.step ? (
        <View
          class="h-8 border-l items-center"
          style={{ borderColor: c().edge }}
        >
          {step(true)}
          <View class="h-px w-6" style={{ backgroundColor: c().border }} />
          {step(false)}
        </View>
      ) : null}
      {code && m.codes().length ? (
        <Select
          testID="model-list"
          accessibilityLabel="可用模型列表"
          open={m.expanded()}
          onOpenChange={(e) => m.expanded.set(e.open)}
          items={m.codes().map((value) => ({ value, title: value }))}
          value={d().model || null}
          cover={false}
          placement="bottom"
          align="end"
          onChange={(e) => {
            if (e.value) m.change({ model: e.value });
          }}
          popupStyle={{ width: p.width, maxHeight: 178 }}
          popupClass={popup}
          itemClass={option}
          trigger={
            <View class="items-center justify-center w-7 h-8">
              <Glyph name="down" size={10} color={c().muted} />
            </View>
          }
        />
      ) : null}
    </View>
  );
}

export function ModelDialogFields(p: Props) {
  const c = CenterTheme(),
    m = p.m,
    d = m.draft;
  const single = () => p.width < 530;
  const preset = computed(() => d().preset);
  const half = () => (single() ? p.width : (p.width - 12) / 2);
  const fields = (
    name: string,
    control: JSX.Element,
    note?: string,
    width = half(),
  ) => (
    <View class="gap-[6px]" style={{ width }}>
      <View class="flex-row flex-wrap items-center gap-x-1">
        <Text
          class="font-bold text-xs leading-[16.5px]"
          style={{ ...serif, color: c().muted }}
        >
          {name}
        </Text>
        {note ? (
          <Text
            class="text-[11px] leading-4"
            style={{ ...serif, color: c().muted }}
          >
            {note}
          </Text>
        ) : null}
      </View>
      {control}
    </View>
  );
  const select = (
    name: string,
    id: string,
    value: string,
    rows: readonly (readonly [string, string])[],
    change: (v: string) => void,
    note?: string,
    disabled = false,
    width = half(),
  ) =>
    fields(
      name,
      <SelectField
        id={id}
        label={name}
        value={value}
        options={rows}
        change={change}
        width={width}
        disabled={disabled}
      />,
      note,
      width,
    );
  const thinking = () =>
    m.base() === ollama
      ? "（由本机模型决定支持情况）"
      : m.support() === "both"
        ? "（支持开启与关闭）"
        : m.support() === "off"
          ? "（此供应商只支持关闭，开启即跟随默认）"
          : "（此供应商建议跟随模型默认）";
  const spacing = "flex-row flex-wrap gap-x-3 gap-y-2.5";
  return (
    <View class="gap-4">
      <View class={spacing}>
        {select(
          "使用场景",
          "scene",
          d().scene,
          [
            ["text", "文字生成（续写、建书、对话）"],
            ["image", "图像生成（封面）"],
          ],
          (v) => m.selectScene(v === "image" ? "image" : "text"),
          undefined,
          !!m.original,
        )}
        {select(
          "服务商",
          "provider",
          d().preset,
          presets.map((item) => [item.id, item.label]),
          (v) => m.selectProvider(v as Preset),
          undefined,
          m.fixedSD,
        )}
        {fields(
          m.host() ? "连接名称" : "模型名称",
          <TextField
            m={m}
            width={half()}
            name="name"
            label="模型名称"
            placeholder="我的 DeepSeek"
          />,
        )}
        {fields(
          m.host() ? "默认模型 ID" : "模型代码",
          <View class="flex-row items-center gap-2">
            <View class="flex-1">
              <TextField
                m={m}
                width={half() - 80}
                name="model"
                id="code"
                label="模型代码"
                placeholder={m.host() ? "留空自动拉取，或手动填写模型 ID" : "模型代码"}
                readonly={m.isSD()}
              />
            </View>
            <Button
              testID="model-retrieve"
              disabled={!!m.job() || m.isSD() || m.saving()}
              class={
                "h-8 w-[72px] border rounded-md flex-row gap-1.5 justify-center items-center hover:opacity-80" +
                feedback
              }
              style={{
                backgroundColor: c().control,
                borderColor: c().edge,
                opacity: m.isSD() ? 0.5 : 1,
              }}
              onPress={() => void m.run("list")}
            >
              <Glyph name="cloudArrowDown" size={15} color={c().accent} />
              <Text class="text-xs" style={{ ...serif, color: c().accent }}>
                {m.job() === "list" ? "拉取中" : "拉取"}
              </Text>
            </Button>
          </View>,
        )}
        {m.host() ? (
          <Text class="text-xs" style={{ color: c().muted, width: p.width }}>
            {m.codes().length
              ? "已拉取 " + m.codes().length + " 个模型，保存后可在各功能中按模型 ID 选择。"
              : "保存时会用 API Key 拉取模型列表。若接口不支持拉取，请手动填写模型 ID。"}
          </Text>
        ) : null}
        {fields(
          "Base URL",
          <View class="flex-row gap-2 items-center">
            <View class="flex-1">
              <TextField
                m={m}
                width={p.width}
                name="base"
                id="url"
                label="Base URL"
                placeholder="https://api.example.com/v1"
                readonly={m.fixedSD}
              />
            </View>
            {preset() === "local" && !m.fixedSD ? (
              <View style={{ width: single() ? 105 : 160 }}>
                <SelectField
                  id="protocol"
                  label="本机接口"
                  options={
                    m.isImage()
                      ? [
                          [compatible, "OpenAI 兼容"],
                          [stable, "SD WebUI"],
                        ]
                      : [
                          [compatible, "OpenAI 兼容"],
                          [ollama, "Ollama 原生"],
                        ]
                  }
                  width={single() ? 125 : 160}
                  value={m.base()}
                  change={m.selectLocal}
                />
              </View>
            ) : null}
          </View>,
          preset() === "custom"
            ? "（仅限预设供应商与本机地址，不接受其他主机）"
            : undefined,
          p.width,
        )}
        {fields(
          "API Key",
          <TextField
            m={m}
            width={p.width}
            name="key"
            label="API Key"
            placeholder={
              m.remembered()
                ? "已记住，留空则不修改"
                : m.reuse()
                  ? "留空复用此供应商已保存的 API Key"
                  : m.original
                    ? "留空则不修改"
                    : "请输入 API Key"
            }
            readonly={!m.host()}
          />,
          "（保存后密钥写入本机数据库。测试和拉取会直接请求服务）",
          p.width,
        )}
        {!m.isImage() ? (
          <>
            {fields(
              "最大上下文",
              <TextField
                m={m}
                width={half()}
                name="context"
                label="最大上下文"
                placeholder="跟随模型默认"
                min={1024}
                step={1024}
              />,
            )}
            {fields(
              "最大输出 Tokens",
              <TextField
                m={m}
                width={half()}
                name="output"
                label="最大输出 Tokens"
                placeholder="跟随模型默认"
                step={512}
                min={128}
                max={Number(d().context) || 1000000}
              />,
              "（各家上限不同，思考型模型建议 32768 以上）",
            )}
            {select(
              "思考模式",
              "think",
              d().think,
              [
                ["off", "关闭（结构化任务更快更稳）"],
                ["default", "跟随模型默认"],
                ["on", "开启（请调大最大输出 Tokens）"],
              ],
              (v) => m.change({ think: v }),
              thinking(),
            )}
            {fields(
              "额外请求参数",
              <TextField
                m={m}
                width={half()}
                name="extra"
                label="额外请求参数"
                placeholder={
                  '{"chat_template_kwargs":{"enable_thinking":false}}'
                }
              />,
              "（JSON 对象，仅接受支持的字段）",
            )}
          </>
        ) : null}
      </View>
      {!m.isImage() ? (
        <View class="border-y" style={{ borderColor: c().edge }}>
          <Button
            testID="model-advanced"
            class={
              "flex-row items-center gap-2 h-12 pr-2 hover:opacity-80" +
              feedback
            }
            selected={m.advanced()}
            onPress={() => m.advanced.set(!m.advanced())}
          >
            <Text
              class="text-[13px] flex-1"
              style={{ ...serif, color: c().ink }}
            >
              高级设置
            </Text>
            <Glyph
              name={m.advanced() ? "down" : "right"}
              size={10}
              color={c().muted}
            />
          </Button>
          {m.advanced() ? (
            <View class="flex-row flex-wrap gap-3 pt-1.5 pb-7">
              <View class="gap-1.5" style={{ width: Math.min(360, p.width) }}>
                {select(
                  "等待模型开始回复",
                  "wait",
                  "" + d().wait,
                  [
                    ["120", "2 分钟"],
                    ["300", "5 分钟"],
                    ["600", "10 分钟"],
                  ],
                  (s) => m.change({ wait: Number(s) as 120 | 300 | 600 }),
                  undefined,
                  false,
                  Math.min(360, p.width),
                )}
                <Text
                  class="text-[11px]"
                  style={{ ...serif, color: c().muted }}
                >
                  仅影响连接测试。云端默认 2 分钟，本地默认 5 分钟。
                </Text>
              </View>
              {fields(
                "采样温度",
                <TextField
                  m={m}
                  width={144}
                  name="temperature"
                  label="采样温度"
                  placeholder="默认（0–2）"
                />,
                undefined,
                144,
              )}
              {fields(
                "Top P",
                <TextField
                  m={m}
                  width={144}
                  name="topP"
                  label="Top P"
                  placeholder="默认（0–1）"
                />,
                undefined,
                144,
              )}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
