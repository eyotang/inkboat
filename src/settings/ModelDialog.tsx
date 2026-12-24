import {
  Scroll,
  Text,
  View,
  windowSize,
  fontScale,
  keymap,
  cleanup,
} from "nsh";
import { Button } from "nsh/base";
import {
  createModelComposer,
  presets,
  type ComposerProps,
  type Composer,
} from "../state/modelComposer";
import { feedback } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";
import { ProviderIcon } from "../ui/ProviderIcon";
import { CenterTheme, centerColors, centerSerif as serif } from "./CenterParts";
import { ModelDialogFields } from "./ModelDialogFields";

const compact = () => windowSize().height < 610;
function Providers(p: { m: Composer; width: number }) {
  const panelWidth = () => p.width - 30;
  const m = p.m,
    c = CenterTheme();
  const count = () =>
    Math.max(1, Math.floor((panelWidth() + 8) / (150 * fontScale() + 8)));
  // Round down before wrapping. Fractional widths can otherwise shift the
  // last supplier in a full row onto the next line.
  const width = () =>
    Math.floor(100 * ((panelWidth() + 8) / count() - 8)) / 100;
  return (
    <View class="flex-row flex-wrap gap-2" testID="model-providers">
      {presets.map(({ id, label, desc }, i) => {
        const selected = () => m.draft().preset === id;
        return (
          <Button
            testID={"model-provider-" + id}
            accessibilityLabel={label}
            class={
              "flex-row border rounded-lg items-center gap-2.5 py-2.5 pl-2.5 pr-7 hover:opacity-80" +
              feedback
            }
            style={{
              width: width(),
              minHeight: count() === 6 ? [69, 96, 60][Math.floor(i / 6)] : 60,
              opacity: m.fixedSD && !selected() ? 0.5 : 1,
              borderColor: selected() ? c().accent : c().border,
              backgroundColor: selected() ? c().surface : c().surface + "e6",
              backgroundImage: selected()
                ? "linear-gradient(135deg," + c().fill + "14, transparent 56%)"
                : undefined,
            }}
            selected={selected()}
            disabled={m.fixedSD || m.saving()}
            onPress={() => m.selectProvider(id)}
          >
            <View
              class="w-9 h-9 items-center justify-center rounded-lg border"
              style={{
                backgroundColor:
                  id === "custom" ? c().fill + "14" : c().control,
                borderColor:
                  id === "custom" ? c().fill + "36" : c().edge + "b8",
              }}
            >
              <ProviderIcon provider={id} size={id === "custom" ? 14 : 24} />
            </View>
            <View class="flex-1 gap-1">
              <Text
                class="font-bold text-xs leading-[16px]"
                style={{ color: c().ink }}
              >
                {label}
              </Text>
              <Text
                class="text-[10px] leading-[13.5px]"
                style={{ color: c().muted, letterSpacing: -0.14 }}
              >
                {desc}
              </Text>
            </View>
            {selected() ? (
              <>
                <View
                  class="absolute w-[3px] top-3 bottom-3 left-0 rounded-r"
                  style={{ backgroundColor: c().fill }}
                />
                <View
                  class="absolute right-2 top-2 w-4 h-4 items-center justify-center rounded-full"
                  style={{ backgroundColor: c().fill }}
                >
                  <Glyph name="tick" size={9} color="#ffffff" />
                </View>
              </>
            ) : null}
          </Button>
        );
      })}
    </View>
  );
}
function Footer(p: { m: Composer; width: number }) {
  const tiny = () => p.width < 380,
    narrow = () => p.width < 560;
  const m = p.m,
    c = CenterTheme(),
    d = m.draft;
  const button = (
    id: string,
    label: string,
    run: () => void,
    disabled: boolean,
    icon?: IconName,
    primary = false,
  ) => (
    <Button
      testID={"model-" + id}
      onPress={run}
      disabled={disabled}
      class={
        "flex-row h-8 border items-center justify-center gap-1.5 rounded-md hover:opacity-80" +
        feedback
      }
      style={{
        paddingHorizontal: tiny() ? 9 : narrow() ? 12 : 18,
        minWidth: narrow()
          ? undefined
          : id === "close"
            ? 70
            : id === "save"
              ? 116
              : 120,
        borderColor: primary ? c().fill : c().edge,
        backgroundColor: primary ? c().fill : c().control + "73",
        opacity: disabled ? 0.5 : 1,
        boxShadow: primary ? "0px 3px 8px #241f1b20" : undefined,
      }}
    >
      {icon && !tiny() ? (
        <Glyph name={icon} size={14} color={primary ? "#fff" : c().muted} />
      ) : null}
      <Text
        class={primary ? "text-sm font-bold" : "text-sm"}
        style={{ ...serif, color: primary ? "#fff" : c().muted }}
      >
        {label}
      </Text>
    </Button>
  );
  return (
    <View
      class={
        "border-t " + (compact() ? "gap-2 py-2" : "gap-3 py-3") + " px-3.5"
      }
      style={{ borderColor: c().border }}
    >
      <View class="flex-row flex-wrap items-center gap-2 justify-between">
        <Button
          testID="model-enabled"
          accessibilityLabel="启用模型"
          selected={d().enabled}
          disabled={m.saving()}
          onPress={() => m.change({ enabled: !d().enabled })}
          class={
            "flex-row gap-2.5 min-h-6 items-center hover:opacity-90" + feedback
          }
        >
          <Text
            class="text-sm"
            style={{ ...serif, color: d().enabled ? c().muted : c().ink }}
          >
            禁用
          </Text>
          <View
            class="w-[42px] h-[22px] p-0.5 justify-center rounded-full"
            style={{
              alignItems: d().enabled ? "flex-end" : "flex-start",
              backgroundColor: d().enabled ? c().fill : "#aeaba5",
            }}
          >
            <View class="w-[18px] h-[18px] rounded-full bg-white" />
          </View>
          <Text
            class="text-sm"
            style={{ ...serif, color: d().enabled ? c().ink : c().muted }}
          >
            启用
          </Text>
        </Button>
        <View class="flex-row flex-wrap items-center justify-end gap-2">
          {button("close", "返回", m.close, m.saving())}
          {m.job()
            ? button(
                "cancel",
                m.job() === "list" ? "取消拉取" : "取消测试",
                m.cancel,
                false,
              )
            : button(
                "test",
                "测试连接",
                () => void m.run("test"),
                m.saving() || m.isSD(),
                "plugCircleCheck",
              )}
          {button(
            "save",
            m.saving() ? "保存中…" : m.original ? "保存修改" : "保存模型",
            () => void m.save(),
            !!m.job() || m.saving(),
            "save",
            true,
          )}
        </View>
      </View>
    </View>
  );
}

export function ModelEditor(p: ComposerProps & { width: number }) {
  const m = createModelComposer(p);
  cleanup(
    keymap.bind(
      "escape",
      () => {
        if (p.app.remote.pending()) return;
        if (m.expanded()) m.expanded.set(false);
        else m.close();
      },
      { when: "always", overFocused: true },
    ),
  );
  const c = () => centerColors(p.app);
  const title = m.original ? "编辑模型" : "添加模型";
  const section = (name: string, hint: string) => (
    <View class="flex-row gap-2.5 items-start">
      <Text
        class="font-bold text-[13px] leading-[17px]"
        style={{ ...serif, color: c().ink }}
      >
        {name}
      </Text>
      <Text
        class="text-xs leading-[17px] flex-1"
        style={{ ...serif, color: c().muted }}
      >
        {hint}
      </Text>
    </View>
  );
  return (
    <CenterTheme.Provider value={c}>
      <View
        testID="model-editor"
        class="border rounded-lg self-center"
        style={{
          width: p.width,
          height: Math.max(300, windowSize().height - 136),
          borderColor: c().border,
          backgroundColor: c().surface,
        }}
      >
        <View
          class="h-[46px] flex-row items-center px-3.5 gap-3 border-b"
          style={{ borderColor: c().border }}
        >
          <View
            class="w-1 h-4 rounded-full"
            style={{ backgroundColor: c().fill }}
          />
          <Text
            class="flex-1 text-lg"
            style={{
              ...serif,
              color: c().ink,
              fontWeight: "600",
              letterSpacing: 1.25,
            }}
          >
            {title}
          </Text>
          <Button
            testID="model-x"
            accessibilityLabel="返回模型列表"
            onPress={m.close}
            disabled={m.saving()}
            class={
              "w-6 h-6 rounded items-center justify-center hover:bg-[#92846e20]" +
              feedback
            }
          >
            <Glyph name="close" size={11} color={c().muted} />
          </Button>
        </View>
        <Scroll testID="model-scroll" class="flex-1">
          <View class="px-3.5 pt-[15.5px] pb-3.5 gap-[15px]">
            <View class="gap-2.5">
              {section(
                "供应商",
                "选一家预设会自动填好接口地址与推荐参数，也可以选「自定义」",
              )}
              <Providers m={m} width={p.width} />
            </View>
            <View class="gap-2.5">
              {section(
                "连接信息",
                "连接名称仅用于管理，选择模型时显示供应商返回的模型 ID",
              )}
              <ModelDialogFields m={m} width={p.width - 30} />
              {m.result()?.kind === "ok" ? (
                <View testID="model-test-details" class="gap-1">
                  <Text class="text-xs" style={{ color: c().muted }}>
                    耗时 {m.result()!.duration} ms
                    {m.result()!.tokens != null
                      ? " · Token 用量 " + m.result()!.tokens
                      : ""}
                  </Text>
                  {m.result()!.reply ? (
                    <Text class="line-clamp-2 text-xs" style={{ color: c().ink }}>
                      模型回复：{m.result()!.reply}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </View>
          </View>
        </Scroll>
        <Footer m={m} width={p.width} />
      </View>
    </CenterTheme.Provider>
  );
}
