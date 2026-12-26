import { cliNames } from "../core/cliModels";
import { modelLabel } from "../core/modelProfiles";
import { View, Text, windowSize, fontScale, signal } from "nsh";
import { Select, Button } from "nsh/base";
import { discoverCli, modelDetails, type Manager } from "../state/modelManager";
import type { ApplicationState } from "../state/application";
import { CenterTheme, centerSerif as serif } from "./CenterParts";
import { Glyph, type IconName } from "../ui/Glyph";
import { ProviderIcon } from "../ui/ProviderIcon";
import { feedback } from "../ui/Action";

const primary = [
  ["text_assist", "写作助手", "续写、润色、妙笔、取名等日常功能", "wand"],
  [
    "workflow_book",
    "工作流建书",
    "按大纲逐章生成正文，建议用最强的模型",
    "diagram",
  ],
  ["image_generation", "图像生成", "作品封面", "image"],
] as const;
const advanced = [
  ["weixin", "微信助手", "在微信里跟砚舟对话时用", "commentDots"],
  [
    "background",
    "后台整理",
    "每章写完后自动整理人物状态与伏笔，调用次数多，可选便宜的",
    "clipboardList",
  ],
  [
    "agent_planner",
    "Agent 规划",
    "Agent 对话主循环：理解指令、调用工具、规划拍子",
    "diagram",
  ],
  ["agent_writer", "Agent 写作", "生成正文与定向修订，可以选更强的模型", "nib"],
  ["agent_critic", "Agent 评审", "读者模拟体检，可与写作模型不同", "search"],
  [
    "agent_indexer",
    "Agent 索引",
    "章节卡提取与记忆整理，调用次数多，建议用便宜快的模型",
    "layers",
  ],
] as const;
type Slot = (typeof primary)[number] | (typeof advanced)[number];
export type ModelProps = {
  app: ApplicationState;
  m: Manager;
  width: () => number;
};
const follow = (key: Slot[0]) =>
  key === "agent_writer"
    ? "Agent 规划"
    : advanced.some((v) => v[0] === key)
      ? "写作助手"
      : "";
function ModelSymbol(p: { icon: IconName; code: string }) {
  const c = CenterTheme();
  return (
    <View
      class="h-7 w-7 items-center justify-center rounded-md border"
      style={{ backgroundColor: c().surface, borderColor: c().border }}
    >
      {p.code ? (
        <ProviderIcon provider={modelDetails(p.code).provider} size={18} />
      ) : (
        <Glyph name={p.icon} size={14} color={c().muted} />
      )}
    </View>
  );
}
function DefaultOption(p: ModelProps & { definition: Slot }) {
  const { app, m } = p,
    c = CenterTheme(),
    slots = app.models.slots;
  const [id, label, hint, icon] = p.definition;
  const scene = id === "image_generation" ? "image" : "text",
    kind = scene === "image" ? "生图" : "文本";
  const rows = () =>
    scene === "image"
      ? app.imageModels.options().filter((r) => r.enabled && (r.code !== "sd-webui" || app.imageModels.configured().includes(r)))
      : app.models.profiles.options().filter((r) => r.enabled);
  const open = signal(false);
  const actual = () => slots.resolve(id);
  const saved = () => slots.saved(id);
  const fallback = follow(id);
  const resolveName = (code: string) =>
    modelLabel(code);
  const empty = () => {
    if (id === "workflow_book") return "未设置";
    const name = resolveName(actual());
    return fallback
      ? "跟随" + fallback + (name ? " · " + name : "")
      : name
        ? "自动 · " + name
        : "未添加" + kind + "模型";
  };
  const description =
    id === "workflow_book"
      ? "建书消耗大，请明确选一个，不会自动借用写作助手的模型"
      : fallback
        ? "不单独选时与" + fallback + "用同一个模型"
        : "不指定时自动用列表里第一个启用的" + kind + "模型";
  const items = () => [
    { value: "", title: empty() },
    ...rows().map((r) => ({ value: r.code, title: modelLabel(r.code) })),
  ];
  const selected = () =>
    items().find((entry) => entry.value && entry.value === saved());
  const disabled = () => m.busy() || m.locked(scene) || !!m.checking();
  return (
    <View
      testID={"models-field-" + id}
      class="justify-between gap-1"
      style={{ width: p.width() }}
    >
      <View class="flex-row items-start gap-1 min-h-[17px]">
        <Text
          testID={"models-label-" + id}
          class="font-bold text-xs leading-[17px]"
          style={{ ...serif, color: c().muted }}
        >
          {label}
        </Text>
        <Text
          class="flex-1 text-[11px] leading-[15px]"
          style={{ ...serif, color: c().muted }}
        >
          {hint}
        </Text>
      </View>
      {rows().length || saved() ? (
        <Select
          testID={"models-default-" + id}
          accessibilityLabel={label}
          items={items()}
          value={selected()?.value ?? ""}
          disabled={disabled()}
          class="rounded-md border"
          style={{
            borderColor: open() ? c().accent : c().edge,
            backgroundColor: c().control,
          }}
          cover={false}
          offset={8}
          placement="bottom"
          popupClass="p-1.5 rounded-lg border"
          popupStyle={{
            width: p.width(),
            maxHeight: 320,
            borderColor: c().border,
            backgroundColor: c().surface,
            boxShadow: "0px 8px 24px #39261725",
          }}
          itemClass="px-2 py-1.5 rounded-md hover:bg-[#aa81461a] selected:bg-[#a37e522b] focus-visible:bg-[#a37e522b]"
          onOpenChange={(e) => open.set(e.open)}
          trigger={
            <View class="flex-row items-center gap-1.5 h-[34px] pl-2 pr-2.5">
              <ModelSymbol icon={icon} code={actual()} />
              <Text
                class="flex-1 text-xs line-clamp-1"
                style={{ ...serif, color: selected() ? c().ink : c().muted }}
              >
                {selected()?.title || empty()}
              </Text>
              <Glyph
                name={open() ? "up" : "angleDown"}
                size={12}
                color={c().muted}
              />
            </View>
          }
          renderItem={(entry) => (
            <View
              testID={"models-option-" + id + "-" + (entry.value || "auto")}
              class="flex-row items-center gap-2.5"
            >
              <ModelSymbol icon={icon} code={entry.value} />
              <View class="flex-1 gap-0.5">
                <Text
                  class="text-[13px] leading-5"
                  style={{ ...serif, color: c().ink }}
                >
                  {entry.title}
                </Text>
                {!entry.value ? (
                  <Text
                    class="text-[11px] leading-4"
                    style={{ ...serif, color: c().muted }}
                  >
                    {description}
                  </Text>
                ) : null}
              </View>
            </View>
          )}
          onChange={async (e) => {
            if (e.value === null) return;
            if (await slots.set(id, e.value)) m.message("默认模型已更新");
            else m.message(slots.message() || "默认模型设置失败", "warning");
          }}
        />
      ) : (
        <View
          class="flex-row flex-wrap rounded-md items-center px-2.5 gap-0.5 min-h-9 border"
          style={{ borderStyle: "dashed", borderColor: c().edge + "aa" }}
        >
          <View class="mr-1">
            <Glyph name="circleInfo" size={12} color={c().accent} />
          </View>
          <Text class="text-xs" style={{ ...serif, color: c().muted }}>
            还没有{kind}模型，
          </Text>
          <Button
            testID={"models-add-" + id}
            accessibilityLabel={label + "添加一个"}
            disabled={disabled()}
            onPress={() => m.add(scene)}
            class={"h-[30px] justify-center hover:opacity-75" + feedback}
          >
            <Text
              class="text-xs underline leading-[18px]"
              style={{ ...serif, color: c().accent }}
            >
              添加一个
            </Text>
          </Button>
          <Text class="text-xs" style={{ ...serif, color: c().muted }}>
            ，添加后自动启用。
          </Text>
        </View>
      )}
    </View>
  );
}
export function ModelDefaults(p: ModelProps) {
  const c = CenterTheme(),
    profiles = p.app.models.profiles,
    m = p.m;
  const size = () =>
    windowSize().width <= 920
      ? p.width()
      : p.width() >= 850 * fontScale()
        ? Math.floor(((p.width() - 24) * 100) / 3) / 100
        : p.width() >= 570 * fontScale()
          ? (p.width() - 12) / 2
          : p.width();
  const grid = (rows: readonly Slot[]) => (
    <View class="flex-row flex-wrap items-stretch gap-x-3 gap-y-2.5">
      {rows.map((slot) => (
        <DefaultOption definition={slot} width={size} m={m} app={p.app} />
      ))}
    </View>
  );
  return (
    <View
      testID="models-defaults"
      class="rounded-lg border p-3.5"
      style={{
        backgroundColor: c().surface + "e0",
        borderColor: c().border,
        boxShadow: "0px 4px 14px #331f1214",
      }}
    >
      <View class="flex-row items-center mb-3 gap-3">
        <View class="flex-1 gap-1">
          <Text
            class="text-[15px] leading-[21px] font-bold"
            style={{ ...serif, color: c().ink }}
          >
            默认模型
          </Text>
          <Text
            class="text-xs leading-[19px]"
            style={{ ...serif, color: c().muted }}
          >
            没选时自动用列表里第一个启用的模型，建书消耗大，需要你明确选一个。
          </Text>
          {m.locked("text") || m.locked("image") ? (
            <Text class="text-xs" style={{ ...serif, color: c().accent }}>
              部分模型读取失败，请刷新重试
            </Text>
          ) : null}
        </View>
        {profiles.cliAvailable ? (
          <Button
            testID="models-cli"
            accessibilityLabel="发现 CLI 模型"
            class={"border rounded-md h-[30px] px-2 justify-center hover:opacity-75" + feedback}
            style={{borderColor:c().edge}}
            disabled={profiles.cliBusy()}
            onPress={() => void discoverCli(p.app)}
          >
            <Text class="text-xs" style={{ ...serif, color: c().muted }}>
              {profiles.cliBusy() ? "发现中…" : profiles.cliGroupsFound().length ? "刷新 CLI" : "发现 CLI"}
            </Text>
          </Button>
        ) : null}
        <Button
          class={
            "border rounded-md h-[30px] w-[50px] items-center justify-center hover:opacity-75" +
            feedback
          }
          style={{ borderColor: c().edge, backgroundColor: c().surface + "88" }}
          testID="models-refresh"
          accessibilityLabel="刷新"
          disabled={m.busy() || !!m.checking()}
          onPress={() => void m.reload()}
        >
          <Text class="text-xs" style={{ ...serif, color: c().muted }}>
            刷新
          </Text>
        </Button>
      </View>
      {profiles.cliGroupsFound().length ? (
        <View class="flex-row flex-wrap gap-3 mb-3">
          {profiles.cliGroupsFound().map(group => (
            <Text class="text-xs" style={{...serif,color:c().muted}}>
              {cliNames[group.provider]} · {group.status === "missing" ? "未安装" : group.status === "ready" ? group.models.length + " 个模型" : "未获取列表，请检查登录"}
            </Text>
          ))}
        </View>
      ) : null}
      {grid(primary)}
      <View
        class="mt-[15px] pt-2.5 border-t mb-[10px] flex-row items-center gap-2"
        style={{ borderStyle: "dashed", borderColor: c().edge + "aa" }}
      >
        <Text
          class="text-xs leading-[17px] font-bold"
          style={{ ...serif, color: c().ink }}
        >
          进阶
        </Text>
        <Text
          class="flex-1 text-[11px] leading-[15px]"
          style={{ ...serif, color: c().muted }}
        >
          默认跟随上面的设置或自动启用，一般不用改
        </Text>
      </View>
      {grid(advanced)}
    </View>
  );
}
