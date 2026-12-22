import { View, Text, signal, computed, windowSize } from "nsh";
import { Button, Input } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { themes } from "../core/skin";
import {
  settingTabs,
  settingKeys,
  storySettings,
  type SettingField,
} from "../core/plans";
import { readOutline, renameOutline } from "../core/planOutline";
import { Action, dark, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import {
  card,
  heading,
  muted,
  serif,
  Choice,
  WritingField,
} from "./PlanFields";
import { PlanOutline, PlanSummary } from "./PlanOutline";

type Props = { app: ApplicationState; width: number };
const palette = (app: ApplicationState) =>
  themes[dark() ? "dark" : app.desk.prefs().paperTone];
const placeholders = {
  settings: "描述时代、地域、世界规则和背景冲突",
  coreSetting: "补充核心机制、力量体系、代价与禁忌",
  characters: "填写角色姓名、身份、动机、关系与成长弧线",
  storylines: "描述主线、支线、关键转折与收束",
};
function SettingsEditor(p: {
  app: ApplicationState;
  field: SettingField;
  change: (key: SettingField) => void;
}) {
  const m = p.app.plans;
  function add() {
    const key = p.field,
      prior = m.draft()[key] || "";
    m.update(
      key,
      prior +
        (prior ? "\n\n" : "") +
        (key === "characters"
          ? "角色姓名：\n身份与动机：\n关系与成长："
          : "故事线：\n目标：\n转折与收束："),
    );
  }
  return (
    <View class="gap-3">
      {m.draft().settingsStale ? (
        <View class="flex-row items-center flex-wrap gap-2">
          <Text class="text-sm text-[#9d4938] dark:text-[#ffb8a2]">
            大纲已变更，当前设定可能与新大纲对不上，建议复查或重新生成。
          </Text>
          <Action
            compact
            label="已核对设定"
            run={m.acknowledgeSettings}
            disabled={m.busy()}
          />
        </View>
      ) : null}
      <View class="flex-row items-center flex-wrap gap-2">
        {settingKeys.map((key) => (
          <Button
            selected={p.field === key}
            disabled={m.busy()}
            onPress={() => p.change(key)}
            class={
              "px-3 h-9 items-center justify-center rounded-lg hover:opacity-75" +
              feedback
            }
            style={{
              backgroundColor:
                p.field === key ? palette(p.app).accent : undefined,
            }}
          >
            <Text
              style={{
                fontSize: 14,
                fontFamily: serif,
                color: p.field === key ? "#ffffff" : palette(p.app).ink,
              }}
            >
              {settingTabs[key]}
            </Text>
          </Button>
        ))}
        <View class="flex-1" />
        {p.field === "characters" || p.field === "storylines" ? (
          <Action
            compact
            label={p.field === "characters" ? "新增角色" : "新增故事线"}
            run={add}
            disabled={m.busy()}
          />
        ) : null}
      </View>
      <WritingField
        m={m}
        name={p.field}
        height={194}
        placeholder={placeholders[p.field]}
      />
      <View class="flex-row flex-wrap items-center gap-2">
        <Text class={heading} style={{ fontFamily: serif }}>
          章节细纲
        </Text>
        <View class="flex-1" />
        <Action
          compact
          label="预览后台细纲输入"
          run={m.previewDetails}
          disabled={m.busy()}
        />
      </View>
      <WritingField
        m={m}
        name="details"
        height={112}
        placeholder="可选。按章节顺序每行一条，或填写「完整章题｜细纲」。"
      />
      <PlanSummary m={m} />
    </View>
  );
}
function OutlineConfig(p: { app: ApplicationState }) {
  const m = p.app.plans;
  const outline = computed(() => {
    try {
      return readOutline(m.draft().outline);
    } catch {
      return null;
    }
  });
  const selected = () => outline()?.title || m.draft().title || "";
  const intro = () => m.draft().intro ?? outline()?.intro ?? "";
  function rename(name: string) {
    const doc = outline();
    if (!doc?.volumes.length) {
      m.update("title", name);
      return;
    }
    renameOutline(doc, name);
    m.editOutline(m.draft().outlinePosition, doc);
  }
  return (
    <View class="gap-2.5">
      <Text class={muted} style={{ fontFamily: serif }}>
        书名
      </Text>
      <Input
        testID="plan-title"
        class="px-3 h-9 text-sm text-[#302820] dark:text-[#faf7ef] rounded-md border border-[#d7cebf] dark:border-[#70675d] bg-[#fffefa] dark:bg-[#352f29]"
        style={{ fontFamily: serif }}
        placeholder="填写书名"
        value={selected()}
        onChange={(e) => rename(e.value)}
      />
      <Text class={muted} style={{ fontFamily: serif }}>
        简介
      </Text>
      <Input
        testID="plan-intro"
        multiline
        class="p-3 h-24 text-sm text-[#302820] dark:text-[#faf7ef] rounded-md border border-[#d7cebf] dark:border-[#70675d] bg-[#fffefa] dark:bg-[#352f29]"
        style={{ fontFamily: serif, lineHeight: 22 }}
        placeholder="补充作品简介"
        value={intro()}
        maxLength={intro().length <= 500 ? 500 : undefined}
        onChange={(e) => m.update("intro", e.value)}
      />
      <View class="flex-row flex-wrap gap-2">
        {[
          m.draft().platform,
          m.draft().reader,
          m.draft().genre,
          m.draft().targetWords,
          m.draft().chapterTargetWords,
        ]
          .filter((v) => v)
          .map((v) => (
            <Text class={muted} style={{ fontFamily: serif }}>
              {v}
            </Text>
          ))}
      </View>
    </View>
  );
}
export function PlanResults(p: Props) {
  const m = p.app.plans;
  const outline = computed<boolean>(() => m.draft().step === 2);
  const split = () => p.width > 1040;
  const side = () =>
    split()
      ? Math.round(
          (p.width - 18) *
            (p.width <= 1180
              ? 0.82 / 2.2
              : outline()
                ? 0.72 / 2.24
                : 0.72 / 2.3),
        )
      : p.width;
  const field = signal<SettingField>("settings");
  const adjustment = signal(false),
    instruction = signal("");
  function reset() {
    adjustment.set(false);
    instruction.set("");
  }
  const generate = (prompt?: string) =>
    m.prepareSection(
      outline() ||
        (!prompt && field() === "settings" && !storySettings(m.draft()))
        ? undefined
        : field(),
      prompt,
    );
  const existing = () => !!m.draft()[outline() ? "outline" : field()]?.trim();
  return (
    <View class={split() ? "flex-row items-start gap-[18px]" : "gap-3"}>
      <View
        class={card + " p-5 gap-4"}
        style={{
          width: split() ? p.width - side() - 18 : p.width,
          backgroundColor: palette(p.app).surface,
          minHeight: split() ? windowSize().height - 239 : undefined,
        }}
      >
        <View class="flex-row items-center gap-2">
          <Glyph
            name={outline() ? "openBook" : "wand"}
            size={18}
            color={dark() ? "#ffb8a2" : palette(p.app).accent}
          />
          <Text class={heading} style={{ fontFamily: serif }}>
            {outline() ? "AI 生成大纲结果" : "设定生成与编辑"}
          </Text>
        </View>
        {outline() ? (
          <PlanOutline m={m} />
        ) : (
          <SettingsEditor
            app={p.app}
            field={field()}
            change={(key) => {
              field.set(key);
              reset();
              m.discard();
            }}
          />
        )}
      </View>
      <View
        class={card + " p-5 gap-3"}
        style={{ width: side(), backgroundColor: palette(p.app).surface }}
      >
        <View class="flex-row items-center gap-2">
          {outline() ? (
            <Glyph
              name="contents"
              size={17}
              color={dark() ? "#ffb8a2" : palette(p.app).accent}
            />
          ) : null}
          <Text class={heading} style={{ fontFamily: serif }}>
            {outline() ? "当前配置信息" : "设定操作"}
          </Text>
        </View>
        {outline() ? (
          <OutlineConfig app={p.app} />
        ) : (
          <Text class={muted} style={{ fontFamily: serif, lineHeight: 20 }}>
            可以只让 AI
            修改当前页签的内容。生成前可核对大纲、已有设定和本次要求。
          </Text>
        )}
        <Choice app={p.app} name="model" />
        {adjustment() ? (
          <View class="gap-2">
            <Text class={muted}>
              {outline() ? "调整大纲" : settingTabs[field()]} · 调整要求
            </Text>
            <Input
              testID="plan-adjustment"
              multiline
              value={instruction()}
              placeholder="描述要保留的内容与修改方向"
              class="h-24 p-3 text-sm bg-[#fffefa] dark:bg-[#352f29] rounded-md border border-[#ded9ce] dark:border-[#534f48] text-[#302820] dark:text-[#faf7ef]"
              style={{ fontFamily: serif }}
              onChange={(e) => {
                instruction.set(e.value);
                m.discard();
              }}
            />
            <View class="flex-row gap-2">
              <Action
                compact
                label="取消调整"
                run={() => {
                  reset();
                  m.discard();
                }}
                disabled={m.busy()}
              />
              <Action
                compact
                tone="primary"
                label="预览调整输入"
                disabled={m.busy() || !instruction().trim()}
                run={() => generate(instruction())}
              />
            </View>
          </View>
        ) : (
          <Action
            tone="primary"
            label={outline() ? "按要求调整大纲" : "按要求调整设定"}
            run={() => adjustment.set(true)}
            disabled={m.busy()}
          />
        )}
        <Action
          label={
            existing()
              ? outline()
                ? "直接重新生成"
                : "重新生成设定"
              : "预览本步生成输入"
          }
          run={() => generate()}
          disabled={m.busy()}
        />
        <Text class={muted} style={{ fontFamily: serif, lineHeight: 20 }}>
          {existing()
            ? "先生成候选，不会覆盖当前版本"
            : "发送前核对模型与输入，也可手动填写。"}
        </Text>
        {!outline() ? (
          <Text class={muted} style={{ fontFamily: serif, lineHeight: 20 }}>
            进入自动生文后，模型将按章读取本书设定、人物、备忘、章纲、前情和稿件，生成正文并核对。云端请求会逐次确认，未选模型时可手动逐章生成。
          </Text>
        ) : null}
      </View>
    </View>
  );
}
