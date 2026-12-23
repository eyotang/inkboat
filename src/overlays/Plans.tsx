import { interfaceFont } from "../ui/typography";
import { isRemote } from "../core/providers";
import {
  Canvas,
  View,
  Text,
  Scroll,
  computed,
  signal,
  windowSize,
  effect,
  type ScrollRef,
} from "nsh";
import { Button, Tooltip } from "nsh/base";
import { launch } from "../state/commands";
import { Glyph } from "../ui/Glyph";
import { themes } from "../core/skin";
import { Action, dark, feedback } from "../ui/Action";
import { PlanResults } from "./PlanResults";
import { missingDirection, steps, storySettings } from "../core/plans";
import type { ApplicationState } from "../state/application";
import {
  fields,
  card,
  serif,
  Choice,
  ChoiceGrid,
  WritingField,
  panel,
  heading,
  muted,
  accent,
} from "./PlanFields";
import { PlanIcon, type PlanIconName } from "./PlanIcon";
import { PlanOutline, PlanSummary } from "./PlanOutline";

const palette = (app: ApplicationState) =>
  themes[dark() ? "dark" : app.desk.prefs().paperTone];
type Props = { app: ApplicationState };
type Layout = Props & { width: number };
const hints = [
  "先定方向，再找灵感",
  "补全篇幅与写法",
  "AI 快速生成大纲",
  "生成世界观与设定",
];
const directionKeys = ["platform", "reader", "genre", "tags", "model"] as const;

function Steps(p: Layout) {
  const m = p.app.plans,
    current = () => m.draft().step;
  const compact = () => p.width <= 760;
  const history = () => p.app.navigation.shelf();
  const wide = () => p.width > 900;
  return (
    <View
      class={
        card +
        " flex-row items-center gap-2 pr-3.5 py-1 min-h-[72px] " +
        (p.width < 980 ? "pl-[18px]" : "pl-5")
      }
      style={{ backgroundColor: palette(p.app).surface + "e0" }}
    >
      {steps.map((label, i) => (
        <>
          <View
            class={
              !wide()
                ? "flex-1 flex-row items-center gap-2"
                : "flex-row items-center"
            }
          >
            <Button
              selected={i === current()}
              disabled={m.busy()}
              class={
                (compact()
                  ? "flex-1 items-center gap-1"
                  : p.width < 980
                    ? "flex-row items-center gap-2"
                    : "flex-row items-center gap-3") +
                " rounded-lg py-1 hover:bg-[#f4efe6] dark:hover:bg-[#514d42]" +
                feedback
              }
              onPress={() => m.advance(i - current())}
            >
              <View
                class={
                  "rounded-full w-8 h-8 items-center justify-center " +
                  (i === current()
                    ? "shadow-md"
                    : "bg-[#edeae3] dark:bg-[#403931]")
                }
                style={{
                  backgroundColor:
                    i === current() ? palette(p.app).accent : undefined,
                }}
              >
                <Text
                  class={
                    i === current()
                      ? "text-white font-bold"
                      : "text-[#635d54] dark:text-[#dfd7ca] font-bold"
                  }
                  style={{ fontFamily: serif, fontSize: 15 }}
                >
                  {i + 1}
                </Text>
              </View>
              <View class="gap-1">
                <Text
                  class={
                    "font-bold " +
                    (i === current()
                      ? accent
                      : "text-[#554e44] dark:text-[#eee6dc]")
                  }
                  style={{
                    fontFamily: serif,
                    fontSize: compact() ? 12 : p.width > 1040 ? 14 : 13,
                    lineHeight: 16,
                  }}
                >
                  {compact() && !i ? "创作方向" : label}
                </Text>
                {wide() ? (
                  <Text
                    class={muted}
                    style={{ fontFamily: serif, fontSize: 12, lineHeight: 15 }}
                  >
                    {hints[i]}
                  </Text>
                ) : null}
              </View>
            </Button>
          </View>
          {i < 3 && wide() ? (
            <View class="flex-1 items-center">
              <Canvas
                style={{
                  width: Math.min(
                    72,
                    Math.max(8, Math.floor((p.width - 756) / 3)),
                  ),
                  height: 4,
                }}
                draw={(cx, { width }) => {
                  cx.strokeStyle = dark() ? "#9c9081" : "#a39c90";
                  cx.lineWidth = 1.5;
                  cx.setLineDash([4, 2]);
                  cx.beginPath();
                  cx.moveTo(0, 2);
                  cx.lineTo(width, 2);
                  cx.stroke();
                }}
              />
            </View>
          ) : null}
        </>
      ))}
      {history() ? (
        <Button
          testID="查看工作流历史"
          accessibilityLabel="查看工作流历史"
          tooltip={tip("查看工作流历史")}
          onPress={() => launch(p.app, "工作流历史", true)}
          class={
            "flex-row items-center justify-center gap-2 rounded-lg shadow-sm h-9 border border-[#be9e93] dark:border-[#716658] hover:opacity-80" +
            feedback
          }
          style={{
            width: wide() ? 107 : 36,
            marginLeft: wide() ? 20 : 0,
            backgroundColor: palette(p.app).surface + "e0",
            marginBottom: wide() ? (p.width < 980 ? 24 : 16) : 0,
          }}
        >
          <Glyph name="clock" size={14} color={palette(p.app).ink} />
          {wide() ? (
            <Text
              style={{
                fontFamily: serif,
                fontSize: 13,
                color: palette(p.app).ink,
              }}
            >
              历史记录
            </Text>
          ) : null}
        </Button>
      ) : null}
    </View>
  );
}

function PlanTitle(p: { icon: PlanIconName; label: string }) {
  return (
    <View class="flex-row items-center gap-2.5">
      <PlanIcon name={p.icon} />
      <Text class={heading} style={{ fontFamily: serif, lineHeight: 22 }}>
        {p.label}
      </Text>
    </View>
  );
}

function tip(label: string) {
  return (
    <Tooltip class="rounded-md px-2 py-1 bg-[#3a332d]">
      <Text class="text-xs text-white">{label}</Text>
    </Tooltip>
  );
}

function MiniAction(p: {
  name: PlanIconName;
  label: string;
  run: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      testID={p.label}
      tooltip={tip(p.label)}
      accessibilityLabel={p.label}
      disabled={p.disabled}
      onPress={p.run}
      class={
        "items-center justify-center w-7 h-7 rounded-md hover:bg-[#91715021] disabled:opacity-50" +
        feedback
      }
    >
      <PlanIcon
        name={p.name}
        size={16}
        color={dark() ? "#b6ac9e" : "#857b6e"}
      />
    </Button>
  );
}

function Inspiration(p: Layout) {
  const m = p.app.plans;
  const status = () => missingDirection(m.draft());
  const more = () => (extra() ? "收起方向补充" : "方向补充");
  const split = () => p.width > 900;
  const side = () =>
    split()
      ? Math.max(
          316,
          Math.round(((p.width - 20) * 0.9) / (p.width <= 1040 ? 2.28 : 2.3)),
        )
      : p.width;
  const main = () => (split() ? p.width - side() - 20 : p.width);
  const extra = signal(false);
  const disabled = () => m.busy() || !!status();
  const assist = (
    code: "generate" | "optimize",
    label: string,
    icon: PlanIconName,
  ) => (
    <Button
      class={
        "flex-row items-center justify-center gap-1.5 h-[34px] rounded-md border border-[#bfb5a8] dark:border-[#716658] hover:bg-[#fffefa] dark:hover:bg-[#514d42] disabled:opacity-50" +
        feedback
      }
      style={{ paddingHorizontal: main() >= 625 ? 16 : 9 }}
      disabled={disabled() || (code === "optimize" && !m.draft().idea.trim())}
      onPress={() => m.prepareIdea(code)}
    >
      <PlanIcon name={icon} size={14} />
      <Text
        class="text-[13px] text-[#332b23] dark:text-[#f0e5d7]"
        style={{ fontFamily: serif }}
      >
        {label}
      </Text>
    </Button>
  );
  return (
    <View class="gap-3">
      <View
        class={panel}
        style={{ backgroundColor: palette(p.app).surface + "e0" }}
      >
        <View class="flex-row flex-wrap gap-1.5 items-center">
          <PlanTitle icon="target" label="创作方向" />
          <View class="flex-1" />
          <Button
            class="flex-row items-center gap-1.5 hover:opacity-75"
            accessibilityLabel={more()}
            testID={more()}
            tooltip={tip(more())}
            onPress={() => extra.set(!extra())}
          >
            {!status() ? (
              <PlanIcon
                name="check"
                size={13}
                color={dark() ? "#45be7c" : "#526958"}
              />
            ) : null}
            <Text
              class={
                "text-xs " +
                (status() ? accent : "text-[#526958] dark:text-[#a8dcc0]")
              }
              style={{ fontFamily: serif }}
            >
              {status() || "定位已完整"}
            </Text>
          </Button>
        </View>
        <ChoiceGrid
          app={p.app}
          keys={[...directionKeys]}
          width={p.width - 42}
        />
      </View>
      <View class={split() ? "flex-row items-start gap-5" : "gap-3"}>
        <View
          class={card + " pt-[22px] pb-5 gap-3.5"}
          style={{
            backgroundColor: palette(p.app).surface + "e0",
            width: main(),
            paddingHorizontal: main() >= 530 ? 24 : 16,
          }}
        >
          <View class="gap-2">
            <PlanTitle icon="bulb" label="灵感输入" />
            <Text class={muted} style={{ fontFamily: serif, lineHeight: 19 }}>
              输入一句想法，AI 将结合上方创作方向生成
            </Text>
          </View>
          <WritingField
            m={m}
            name="idea"
            limit={1000}
            height={150}
            placeholder={
              "输入你的故事灵感、开头片段、主题概念、角色设想、世界背景等任何相关内容...\n越详细越有助于 AI 理解你的想法，为你生成更贴合的内容。\n你也可以输入一句话、一个关键词或一个情绪......"
            }
          />
          <View
            class={
              "gap-2 mt-[5px] px-4 py-3 rounded-lg bg-[#f3f0eb] dark:bg-[#36322c] " +
              (main() >= 592 ? "flex-row items-center" : "items-start")
            }
          >
            <View
              class={
                "flex-row items-center gap-2 " + (main() >= 592 ? "flex-1" : "")
              }
            >
              <PlanIcon name="magic" size={14} />
              <Text
                class={"flex-1 " + muted}
                style={{
                  fontFamily: serif,
                  fontSize: main() >= 610 ? 13 : 12,
                  lineHeight: 17,
                }}
              >
                AI 会遵守当前平台、读者、类型与风格标签
              </Text>
            </View>
            <View class="flex-row flex-wrap gap-2.5">
              {assist("generate", "按当前定位生成灵感", "magic")}
              {assist("optimize", "AI优化", "pen")}
            </View>
          </View>
        </View>
        <View
          class={card + " gap-3 pt-[23px] pb-3.5"}
          style={{
            backgroundColor: palette(p.app).surface + "e0",
            width: side(),
            paddingHorizontal: side() >= 350 ? 22 : 14,
          }}
        >
          <View class="flex-row items-center">
            <PlanTitle icon="magic" label="AI 灵感辅助" />
            <View class="flex-1" />
          </View>
          <View class="flex-row gap-2">
            {(
              [
                [
                  "expand",
                  "扩展成灵感",
                  "把一句想法扩成完整的故事灵感",
                  "magic",
                ],
                [
                  "random",
                  "随机来一个",
                  "不知道写什么，让 AI 先抛一个",
                  "dice",
                ],
              ] as const
            ).map(([code, label, hint, icon]) => (
              <Button
                class={
                  "flex-1 rounded-lg border border-[#ded9ce] bg-[#fffefa] hover:bg-[#efeae3] dark:border-[#635c52] dark:bg-[#352f29] dark:hover:bg-[#514d42] min-h-16 flex-row items-center disabled:opacity-60" +
                  feedback
                }
                style={{
                  gap: side() >= 350 ? 14 : 8,
                  paddingHorizontal: side() >= 350 ? 17 : 10,
                }}
                tooltip={tip(hint)}
                disabled={disabled()}
                onPress={() => m.prepareIdea(code)}
              >
                <View
                  class="items-center justify-center"
                  style={{ width: side() >= 350 ? 34 : 22 }}
                >
                  <PlanIcon name={icon} size={19} />
                </View>
                <View class="flex-1 gap-1">
                  <Text
                    class="font-bold text-[14px] text-[#332b23] dark:text-[#f9f4ea]"
                    style={{ fontFamily: serif }}
                  >
                    {label}
                  </Text>
                  <Text
                    class={"line-clamp-1 " + muted}
                    style={{ fontFamily: serif, fontSize: 12 }}
                  >
                    {hint}
                  </Text>
                </View>
              </Button>
            ))}
          </View>
          {!p.app.navigation.shelf() || m.draft().direction || extra() ? (
            <Choice app={p.app} name="direction" />
          ) : null}
        </View>
      </View>
    </View>
  );
}

function Parameters(p: Layout) {
  const m = p.app.plans;
  const split = () => p.width > 1040;
  const side = () =>
    split()
      ? Math.round(((p.width - 18) * 0.82) / (p.width > 1180 ? 2.37 : 2.22))
      : p.width;
  const main = () => (split() ? p.width - side() - 18 : p.width);
  const linked = () =>
    !!m.draft().idea.trim() &&
    m.draft().sellingPoint?.trim() === m.draft().idea.trim();
  return !p.app.navigation.shelf() ? (
    <EmbeddedParameters app={p.app} width={p.width} />
  ) : (
    <View class={split() ? "flex-row gap-[18px] items-start" : "gap-3"}>
      <View
        class={card + " p-[22px]"}
        style={{
          backgroundColor: palette(p.app).surface + "e0",
          width: main(),
          minHeight: split() ? windowSize().height - 239 : undefined,
        }}
      >
        <Text
          class="font-bold"
          style={{
            fontFamily: serif,
            fontSize: 20,
            lineHeight: 24,
            color: palette(p.app).ink,
          }}
        >
          写作参数
        </Text>
        <View class="mt-10">
          <ChoiceGrid
            app={p.app}
            width={main() - 46}
            keys={[
              "targetWords",
              "chapterTargetWords",
              "protagonist",
              "storyPerspective",
            ]}
          />
        </View>
        <View class="flex-row items-center flex-wrap gap-1.5 mt-[26px] mb-2.5">
          <Text
            class="font-bold"
            style={{
              fontFamily: serif,
              fontSize: 15,
              lineHeight: 19,
              color: palette(p.app).ink,
            }}
          >
            创作重点补充
          </Text>
          <View class="flex-1" />
          {linked() ? (
            <>
              <PlanIcon
                name="check"
                size={12}
                color={dark() ? "#a8dcc0" : "#526958"}
              />
              <Text
                class="text-xs text-[#526958] dark:text-[#a8dcc0]"
                style={{ fontFamily: serif }}
              >
                已自动带入第一步灵感，可继续修改
              </Text>
            </>
          ) : null}
        </View>
        <WritingField
          m={m}
          name="sellingPoint"
          height={148}
          placeholder="补充你希望大纲重点强化的冲突、节奏、人物关系或创作边界"
        />
        <Text class={muted + " mt-4"} style={{ fontFamily: serif }}>
          这些参数将用于控制大纲规模与后续正文生成。
        </Text>
      </View>
      <View
        class={card + " px-5 py-[18px] gap-2"}
        style={{
          backgroundColor: palette(p.app).surface + "e0",
          width: side(),
        }}
      >
        <View class="flex-row items-center gap-1.5 mb-1.5">
          <PlanIcon name="target" size={18} />
          <Text
            class={heading + " flex-1"}
            style={{ fontFamily: serif, lineHeight: 21 }}
          >
            本次创作方向
          </Text>
          <Button
            class={"flex-row items-center gap-1 hover:opacity-70" + feedback}
            onPress={() => m.advance(-1)}
          >
            <Glyph name="undo" size={11} color={palette(p.app).accent} />
            <Text
              class="text-xs"
              style={{ fontFamily: serif, color: palette(p.app).secondary }}
            >
              返回修改
            </Text>
          </Button>
        </View>
        {directionKeys.map((key) => (
          <View class="flex-row items-center min-h-[34px] rounded-md border border-[#ddd7cc] dark:border-[#534f48] px-2.5 bg-[#fffefa] dark:bg-[#352f29]">
            <Text
              class="w-[86px] text-xs"
              style={{ fontFamily: serif, color: palette(p.app).secondary }}
            >
              {fields[key]}
            </Text>
            <Text
              class="flex-1 text-xs"
              style={{ fontFamily: serif, color: palette(p.app).ink }}
            >
              {m.draft()[key]?.trim() ||
                (key === "model" ? "未配置可用模型" : "未设置")}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function EmbeddedParameters(p: Layout) {
  const m = p.app.plans;
  const side = () => (p.width >= 735 ? Math.floor(p.width * 0.38) : p.width);
  const main = () => (p.width >= 735 ? p.width - side() - 16 : p.width);
  return (
    <View class={p.width >= 735 ? "flex-row items-start gap-4" : "gap-4"}>
      <View
        class={panel}
        style={{
          backgroundColor: palette(p.app).surface + "e0",
          width: main(),
        }}
      >
        <Text class={heading} style={{ fontFamily: interfaceFont }}>
          写作参数
        </Text>
        <ChoiceGrid
          app={p.app}
          width={main() - 44}
          keys={[
            "targetWords",
            "chapterTargetWords",
            "protagonist",
            "storyPerspective",
          ]}
        />
        <Choice app={p.app} name="title" />
        <Text class="text-base font-bold text-[#302820] dark:text-[#faf7ef]">
          创作重点补充
        </Text>
        <WritingField
          m={m}
          name="sellingPoint"
          limit={1000}
          height={120}
          placeholder="补充你希望大纲重点强化的冲突、节奏、人物关系或创作边界"
        />
        <Text class={muted}>这些参数将用于控制大纲规模与后续正文生成。</Text>
      </View>
      <View
        class={panel}
        style={{
          backgroundColor: palette(p.app).surface + "e0",
          width: side(),
        }}
      >
        <View class="flex-row flex-wrap gap-1 items-center">
          <Text class={heading} style={{ fontFamily: interfaceFont }}>
            本次创作方向
          </Text>
          <View class="flex-1" />
          <Action compact label="返回修改" run={() => m.advance(-1)} />
        </View>
        <ChoiceGrid app={p.app} keys={[...directionKeys]} width={side() - 44} />
        <View class="flex-row flex-wrap gap-1">
          {(
            [
              ["platform", "番茄小说"],
              ["platform", "起点中文网"],
              ["reader", "男频"],
              ["reader", "女频"],
              ["genre", "玄幻"],
              ["genre", "悬疑"],
              ["genre", "言情"],
            ] as const
          ).map(([key, value]) => (
            <Action
              compact
              label={value}
              testID={"plan-choice-" + key + "-" + value}
              selected={m.draft()[key] === value}
              run={() => m.update(key, value)}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

function Manuscript(p: Layout) {
  const m = p.app.plans;
  const outline = computed<boolean>(() => m.draft().step === 2);
  return (
    <View
      class={panel}
      style={{ backgroundColor: palette(p.app).surface + "e0" }}
    >
      <View class="flex-row flex-wrap items-center gap-2">
        <Text class={heading} style={{ fontFamily: interfaceFont }}>
          {outline() ? "生成大纲" : "生成设定"}
        </Text>
        <View class="flex-1" />
        <Choice app={p.app} name="model" width={180} />
        <Action label="预览本步生成输入" run={m.prepare} disabled={m.busy()} />
      </View>
      {outline() ? (
        <View class="gap-2">
          <PlanOutline m={m} />
          <Text class={muted}>作品简介（可选）</Text>
          <WritingField
            m={m}
            name="intro"
            placeholder="将显示在书架与作品资料中"
            height={74}
            limit={500}
          />
        </View>
      ) : (
        <View class="gap-3">
          <Text class={muted}>人物、背景与故事设定</Text>
          <WritingField
            m={m}
            name="settings"
            placeholder="输入人物动机、世界观、势力及核心冲突"
            height={146}
          />
          <View class="flex-row flex-wrap gap-2 items-center">
            <Text class={heading} style={{ fontFamily: interfaceFont }}>
              章节细纲
            </Text>
            <Text class={muted}>
              可选，每行「完整章题｜细纲」或按顺序每章一行
            </Text>
            <View class="flex-1" />
            <Action
              label="预览后台细纲输入"
              run={m.previewDetails}
              disabled={m.busy()}
            />
          </View>
          <WritingField
            m={m}
            name="details"
            placeholder="按章节补充目标、冲突和转折"
            height={124}
          />
          <PlanSummary m={m} />
        </View>
      )}
    </View>
  );
}

function Workflow(p: Props) {
  const m = p.app.plans;
  m.resume();
  const step = computed<number>(() => m.draft().step);
  const width = signal(Math.min(740, windowSize().width - 48));
  const home = p.app.navigation.shelf;
  const minimize = () => {
    m.save();
    m.open.set(false);
  };
  const primaryWidth = () =>
    width() >= 700 ? 226 : width() >= 440 ? 175 : undefined;
  const noModel = signal(0);
  const fixed = () => home() && width() >= 735 && windowSize().height >= 640;
  const missing = () =>
    home() && noModel() === step() && step() >= 1 && !m.draft().model.trim();
  let viewport: ScrollRef | undefined;
  const notice = computed(() =>
    [step(), !!m.preview(), !!m.candidate(), m.message(), missing()].join("-"),
  );
  effect(() => {
    notice();
    if (fixed()) viewport?.scrollTo({ y: 0, animated: false });
  });
  function forward(manual = false) {
    const current = step();
    if (current === 3) {
      m.create(home());
      return;
    }
    const generation =
      home() &&
      !manual &&
      ((current === 1 && !m.draft().outline.trim()) ||
        (current === 2 && !storySettings(m.draft())));
    if (generation && !m.draft().model.trim()) {
      noModel.set(current);
      return;
    }
    noModel.set(0);
    m.advance(1);
    if (generation && step() === current + 1) m.prepare();
  }
  const Content = () => (
    <View class="gap-3">
      {missing() ? (
        <View class="border border-[#cca99b] dark:border-[#896051] rounded-lg bg-[#f4eee9] dark:bg-[#443030] px-5 py-3 gap-2">
          <View class="flex-row items-center gap-3">
            <Glyph
              name="triangleExclamation"
              size={16}
              color={dark() ? "#ffb8a2" : "#a14434"}
            />
            <Text
              class="flex-1 text-base font-bold text-[#302820] dark:text-[#faf7ef]"
              style={{ fontFamily: serif }}
            >
              {step() === 1 ? "大纲生成未完成" : "设定生成未完成"}
            </Text>
            <MiniAction
              name="close"
              label="关闭生成提示"
              run={() => noModel.set(0)}
            />
          </View>
          <Text class={muted + " ml-7"} style={{ fontFamily: serif }}>
            还没有可用模型：请先到「模型管理」添加并启用一个文本模型，或手动填写。
          </Text>
          <View class="flex-row gap-2 ml-7 flex-wrap">
            <Action
              label="选择本次模型"
              compact
              run={() => {
                noModel.set(0);
                m.advance(-step());
              }}
            />
            <Action
              label={step() === 1 ? "手动填写大纲" : "手动填写设定"}
              compact
              run={() => forward(true)}
            />
          </View>
        </View>
      ) : null}
      {m.preview() && !m.busy() ? (
        <View
          class={panel}
          style={{ backgroundColor: palette(p.app).surface + "e0" }}
        >
          <Text class={heading} style={{ fontFamily: interfaceFont }}>
            本次模型 · {m.draft().model}
          </Text>
          <Text class="text-sm text-[#443c33] dark:text-[#f9f5ed]">
            {m.preview()}
          </Text>
          <View class="flex-row flex-wrap gap-2">
            <Action label="取消发送" run={m.discard} />
            <Action
              tone="primary"
              label={
                isRemote(m.draft().model)
                  ? "核对云端请求"
                  : "确认发送到本机模型"
              }
              run={m.confirm}
            />
          </View>
        </View>
      ) : null}
      {m.candidate() ? (
        <View
          class={panel}
          style={{ backgroundColor: palette(p.app).surface + "e0" }}
        >
          <Text class={heading} style={{ fontFamily: interfaceFont }}>
            AI 生成结果
          </Text>
          <Text class="text-sm text-[#443c33] dark:text-[#f9f5ed]">
            {m.candidate()}
          </Text>
          <View class="flex-row gap-2">
            <Action label="关闭预览" run={m.discard} />
            <Action tone="primary" label="采用" run={m.adopt} />
          </View>
        </View>
      ) : null}
      {m.message() ? (
        <Text class={"text-sm " + accent}>{m.message()}</Text>
      ) : null}

      {m.busy() ? (
        <View class="items-start">
          <Action compact label="停止生成" run={m.stop} />
        </View>
      ) : null}
      {!step() ? (
        <Inspiration app={p.app} width={width()} />
      ) : step() === 1 ? (
        <Parameters app={p.app} width={width()} />
      ) : home() ? (
        <PlanResults app={p.app} width={width()} />
      ) : (
        <Manuscript app={p.app} width={width()} />
      )}
    </View>
  );
  return (
    <View
      class="gap-2"
      style={{
        paddingTop: home() && windowSize().height >= 570 ? 8 : 0,
        minHeight: home()
          ? Math.max(
              0,
              windowSize().height - (windowSize().height < 570 ? 56 : 78) - 12,
            )
          : undefined,
      }}
      onLayout={(e) => width.set(Math.floor(e.bounds.size.width))}
    >
      <View class="mb-1">
        <Steps app={p.app} width={width()} />
      </View>
      {fixed() ? (
        <Scroll
          ref={(v) => {
            viewport = v;
          }}
          style={{ height: Math.max(300, windowSize().height - 239) }}
        >
          <Content />
        </Scroll>
      ) : (
        <Content />
      )}
      {home() && !fixed() ? <View class="flex-1" /> : null}
      <View class="pt-2 border-t border-[#ddd7cc] dark:border-[#534f48] flex-row flex-wrap gap-3 items-center justify-end">
        {home() ? (
          width() < 925 ? (
            <MiniAction
              name="add"
              label="新建工作流草稿"
              run={m.start}
              disabled={m.busy()}
            />
          ) : null
        ) : (
          <Action
            compact
            label="新建工作流草稿"
            run={m.start}
            disabled={m.busy()}
          />
        )}
        <View class="flex-1" />
        <Button
          class={
            "flex-row h-10 gap-2 items-center justify-center px-3 rounded-md border border-[#bcb1a2] dark:border-[#706454] hover:opacity-80" +
            feedback
          }
          style={{
            width: width() >= 700 ? 160 : undefined,
            backgroundColor: palette(p.app).surface + "e0",
          }}
          onPress={m.save}
        >
          <PlanIcon name="save" size={15} color={palette(p.app).ink} />
          <Text
            class="text-sm text-[#302820] dark:text-[#faf7ef]"
            style={{ fontFamily: serif }}
          >
            保存当前进度
          </Text>
        </Button>
        {!home() ? <Action label="暂存并收起" run={minimize} /> : null}
        {step() ? (
          <Button
            class={
              "flex-row gap-1 items-center justify-center px-3 h-10 rounded-md border border-[#bcb1a2] dark:border-[#706454] hover:opacity-80" +
              feedback
            }
            style={{
              backgroundColor: palette(p.app).surface + "e0",
              width: home() && width() >= 700 ? 230 : undefined,
            }}
            onPress={() => m.advance(-1)}
            disabled={m.busy()}
          >
            <Glyph name="arrowLeft" size={14} color={palette(p.app).ink} />
            <Text
              class="text-sm text-[#302820] dark:text-[#faf7ef]"
              style={{ fontFamily: serif }}
            >
              上一步
            </Text>
            {home() && width() >= 700 ? (
              <Text
                class="text-sm"
                style={{ fontFamily: serif, color: palette(p.app).ink }}
              >
                ：{steps[step() - 1]}
              </Text>
            ) : null}
          </Button>
        ) : null}
        {home() && step() === 3 ? (
          <Action
            label="按方案建书并编辑"
            run={() => m.create()}
            disabled={m.busy()}
          />
        ) : null}
        <Button
          class={
            "flex-row items-center justify-center h-10 rounded-md shadow-md hover:opacity-85 px-3 disabled:opacity-60" +
            feedback
          }
          style={{
            backgroundColor: palette(p.app).accent,
            width: primaryWidth(),
          }}
          disabled={m.busy()}
          onPress={() => forward()}
        >
          <Text
            class="font-bold text-sm text-white"
            style={{ fontFamily: serif }}
          >
            {step() === 3
              ? home()
                ? "进入自动生文"
                : "按方案建书并编辑"
              : "下一步"}
          </Text>
          {step() < 3 ? (
            <View class="flex-row items-center gap-2">
              <Text
                class="text-sm font-bold text-white"
                style={{ fontFamily: serif }}
              >
                ：{steps[step() + 1]}
              </Text>
              <PlanIcon name="next" size={15} color="white" />
            </View>
          ) : null}
        </Button>
      </View>
      {home()
        ? null
        : p.app.session.b().plans.map((row, i) => (
            <View class="gap-2">
              <View class="flex-row gap-2">
                <View class="flex-1">
                  <Action
                    row
                    selected={m.active() === row}
                    label={
                      (row.created ? "复制已建书方案" : "续跑") +
                      " " +
                      (i + 1) +
                      " · " +
                      row.idea.slice(0, 20)
                    }
                    run={() => (row.created ? m.fork(row) : m.select(row))}
                    disabled={m.busy()}
                  />
                </View>
                {!m.busy() ? (
                  <Action
                    tone="danger"
                    label={"删除方案 " + (i + 1)}
                    run={() => m.pending.set(row)}
                  />
                ) : null}
              </View>
              {!m.busy() && m.deleting() === row ? (
                <View class="gap-2">
                  <Text class="text-[#583632] dark:text-white">
                    删除方案 {i + 1}「{row.idea}
                    」后不可恢复，已建作品不会被删除。
                  </Text>
                  <View class="flex-row gap-2">
                    <Action
                      tone="destructive"
                      label="确认删除方案"
                      run={m.remove}
                    />
                    <Action label="保留方案" run={() => m.pending.set(null)} />
                  </View>
                </View>
              ) : null}
            </View>
          ))}
    </View>
  );
}
export function Plans(p: Props) {
  const m = p.app.plans;
  return (
    <View class="gap-2">
      {!m.open() || !p.app.navigation.shelf() ? (
        <Action
          label={m.open() ? "收起建书" : "四步工作流建书"}
          run={() => m.open.set(!m.open())}
        />
      ) : null}
      {m.open() ? <Workflow app={p.app} /> : null}
    </View>
  );
}
