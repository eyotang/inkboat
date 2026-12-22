import {
  Scroll,
  Text,
  View,
  windowSize,
  fontScale,
  keymap,
  cleanup,
} from "nsh";
import { Button, Dialog } from "nsh/base";
import {
  createModelComposer,
  presets,
  type ComposerProps,
  type Composer,
} from "../state/modelComposer";
import { feedback, dark } from "../ui/Action";
import { Glyph, type IconName } from "../ui/Glyph";
import { ProviderIcon } from "../ui/ProviderIcon";
import { CenterTheme, centerColors, centerSerif as serif } from "./CenterParts";
import { ModelDialogFields } from "./ModelDialogFields";

const dialogWidth = () => Math.min(1040, windowSize().width - 32);
const narrow = () => dialogWidth() < 560;
const tiny = () => dialogWidth() < 380;
const panelWidth = () => dialogWidth() - 30;
const compact = () => windowSize().height < 610;
function Providers(p: { m: Composer }) {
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
function Status(p: { m: Composer }) {
  const m = p.m,
    c = CenterTheme(),
    r = m.result;
  const tone = () => (m.job() ? "warning" : (r()?.kind ?? "idle"));
  const color = () =>
    ({
      idle: c().ink,
      ok: dark() ? "#b8e1c3" : "#246438",
      error: dark() ? "#ffbbab" : "#8f261f",
      warning: dark() ? "#f0d6a7" : "#8d5913",
    })[tone()];
  const icon = () =>
    m.job()
      ? "clock"
      : r()?.kind === "error"
        ? "close"
        : r()?.kind === "ok"
          ? "tick"
          : "signal";
  const headline = () =>
    m.job() === "list"
      ? "正在拉取"
      : m.job()
        ? "正在测试"
        : (r()?.title ?? "等待测试");
  const hint = () =>
    m.job()
      ? (m.isImage() || m.job() === "list"
          ? "正在检查模型列表"
          : "等待模型回复") +
        "，" +
        m.elapsed() +
        " 秒"
      : (r()?.message ??
        (m.isSD()
          ? "SD WebUI 不提供兼容模型列表，生成时连接本机服务"
          : m.isImage()
            ? "仅检查模型列表，不生成图片，不验证生图效果"
            : "请求一句简短回复，可能产生少量模型用量"));
  const meta = () => [
    ...(!m.isImage()
      ? [["Token 用量", r()?.tokens == null ? "未获取" : String(r()!.tokens)]]
      : []),
    ["耗时", (r()?.duration ?? 0) + " ms"],
    ["时间", r()?.time ?? ""],
    ["地址", r()?.address ?? ""],
  ];
  return (
    <View
      testID="model-status"
      class={
        "flex-row items-center rounded-lg border gap-3.5 px-3 " +
        (compact() ? "py-1.5" : "py-2.5")
      }
      style={{
        backgroundColor: tone() === "idle" ? c().control : color() + "0b",
        borderColor: tone() === "idle" ? c().edge : color() + "55",
      }}
    >
      {!tiny() ? (
        <View
          class="items-center justify-center rounded-full w-7 h-7 border"
          style={{ borderColor: color() }}
        >
          <Glyph name={icon()} size={14} color={color()} />
        </View>
      ) : null}
      <View class="flex-1 gap-0.5">
        <Text
          class="font-bold text-[13px] leading-[19px]"
          style={{ ...serif, color: color() }}
        >
          {headline()}
        </Text>
        <Text
          class="text-xs leading-[19px] line-clamp-2"
          style={{ ...serif, color: color() }}
        >
          {hint()}
        </Text>
        {r()?.reply ? (
          <Text class="line-clamp-2 text-xs" style={{ color: c().ink }}>
            模型回复：{r()!.reply}
          </Text>
        ) : null}
        {r()?.time && dialogWidth() < 880 && !compact() ? (
          <Text class="text-[11px] line-clamp-2" style={{ color: c().muted }}>
            {meta()
              .map((entry) => entry.join(" "))
              .join("  ")}
          </Text>
        ) : null}
      </View>
      {r()?.time && dialogWidth() >= 880 ? (
        <View
          class="flex-row gap-3.5 items-center"
          style={{ maxWidth: dialogWidth() * 0.65 }}
        >
          {meta().map(([label, value]) => (
            <View class="flex-row items-center gap-1">
              <Text
                class="text-xs opacity-75"
                style={{ ...serif, color: color() }}
              >
                {label}
              </Text>
              <Text
                class="text-xs max-w-[216px] line-clamp-1"
                style={{ ...serif, color: color() }}
              >
                {value}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
function Footer(p: { m: Composer }) {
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
      <Status m={m} />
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
          {button("close", "关闭", m.close, m.saving())}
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

export function ModelDialog(p: ComposerProps) {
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
      <Dialog
        open={!p.app.remote.pending()}
        closeOnBackdropPress={false}
        closeOnEscape={false}
        animation="fade"
        accessibilityLabel={title}
        onOpenChange={(e) => {
          if (!e.open && !p.app.remote.pending()) m.close();
        }}
        backdropClass="bg-[#00000066]"
        backdropStyle={{
          backdropFilter: "blur(3px)",
          maskImage: "linear-gradient(#fff,#fff)",
        }}
        class="m-auto border rounded-lg shadow-lg"
        style={{
          width: dialogWidth(),
          height: Math.round(windowSize().height * 0.92),
          borderColor: c().border,
          backgroundColor: dark()
            ? "#292621"
            : p.app.desk.prefs().paperTone === "new"
              ? "#e8e6e1"
              : c().bg,
        }}
      >
        <View class="flex-1" testID="model-dialog">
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
              accessibilityLabel="关闭模型窗口"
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
                <Providers m={m} />
              </View>
              <View class="gap-2.5">
                {section(
                  "连接信息",
                  "支持预设地址与本机接口，API Key 仅本次运行使用",
                )}
                <ModelDialogFields m={m} width={panelWidth()} />
              </View>
            </View>
          </Scroll>
          <Footer m={m} />
        </View>
      </Dialog>
    </CenterTheme.Provider>
  );
}
