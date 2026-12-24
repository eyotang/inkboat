import { codeOnly } from "../core/modelProfiles";
import { Scroll, Text, View } from "nsh";
import { Input, Select } from "nsh/base";
import { planChoices } from "../core/plans";
import { WritingLore } from "./WritingLore";
import { isUnfinished } from "../core/workflowTask";
import { destination } from "../core/providers";
import { launch } from "../state/commands";
import { Action } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { WorkflowReview, WorkflowScope } from "./WorkflowControlPanel";
import { type WorkflowForm, type WorkflowField } from "./WorkflowDraft";
import {
  type FlowProps,
  muted,
  group,
  ink,
  input,
  heading,
} from "./WorkflowView";

const narrative = [
  ...new Set([
    ...planChoices.tags,
    "顺叙推进",
    "双线交织",
    "多线群像",
    "倒叙悬念",
    "单元剧结构",
  ]),
];
const labels = {
  writingRules: "写作规则",
  writingStyle: "文风要求",
  narrativeStyle: "叙事风格",
  perspective: "叙事视角",
  platform: "发布平台",
  category: "作品分类",
  coreSetting: "核心设定",
  storyLine: "故事主线",
  model: "写作模型",
};
function id(key: WorkflowField) {
  if (key === "writingRules") return "workflowRules";
  return "workflow" + key[0].toUpperCase() + key.slice(1);
}
function Area(p: FlowProps & { name: WorkflowField; hint: string }) {
  const { app, draft } = p.flow;
  const key = p.name;
  return (
    <View class="gap-1.5">
      <View class="flex-row items-center">
        <Text class={ink + " flex-1"}>{labels[key]}</Text>
        <Text class={muted}>
          {draft.value(key).length} / {draft.limit(key)}
        </Text>
      </View>
      <Input
        testID={id(key)}
        accessibilityLabel={labels[key]}
        multiline
        class={input + (key === "writingRules" ? " h-32" : " h-20")}
        value={draft.value(key)}
        maxLength={draft.limit(key)}
        placeholder={p.hint}
        onCompositionChange={(e) => app.closing.composing.set(e.composing)}
        onChange={(e) => draft.change(key, e.value)}
      />
    </View>
  );
}
function Choice(
  p: FlowProps & { name: WorkflowField; options: string[]; hint?: string },
) {
  const f = p.flow,
    d = f.draft,
    key = p.name;
  return (
    <View class="flex-row items-center gap-2">
      <Text class={ink}>{labels[key]}</Text>
      <View class="flex-1 flex-row items-center rounded-md border border-[#99836466] bg-[#fffefa] dark:bg-[#201f1c]">
        <Input
          class="flex-1 h-9 pl-2 text-[13px] dark:text-[#f7f1e7]"
          selectTextOnFocus
          value={d.value(key)}
          placeholder={p.hint ?? "请选择或输入"}
          accessibilityLabel={labels[key]}
          testID={id(key)}
          onCompositionChange={(e) => f.app.closing.composing.set(e.composing)}
          onChange={(e) => d.change(key, e.value)}
        />
        {p.options.length ? (
          <Select
            testID={id(key) + "Select"}
            accessibilityLabel={"选择" + labels[key]}
            items={p.options.map((title) => ({ value: title, title: key === "model" ? codeOnly(title) : title }))}
            value={d.value(key)}
            onChange={(e) => {
              if (e.value) d.change(key, e.value);
            }}
            cover={false}
            placement="bottom"
            align="end"
            popupClass="rounded-lg border border-[#cec6bc] bg-[#fffefa] dark:bg-[#352f29] dark:border-[#776e62] p-1"
            popupStyle={{ minWidth: 152 }}
            itemClass="flex-row items-center h-8 px-3 rounded text-sm text-[#302820] dark:text-[#faf7ef] focus:bg-[#f3e6de] dark:focus:bg-[#425c59] selected:font-bold"
            trigger={
              <View class="w-9 h-8 items-center justify-center hover:bg-[#eeeae3] dark:hover:bg-[#514d42]">
                <Glyph name="down" size={11} color={f.theme().secondary} />
              </View>
            }
          />
        ) : null}
      </View>
    </View>
  );
}
function Footer(p: FlowProps & { form: WorkflowForm }) {
  const f = p.flow,
    d = f.draft;
  const changed = () => d.count(p.form);
  const locked = () => !changed() || f.blocked();
  return (
    <View class="gap-2 border-t border-[#97897333] p-3">
      {p.form === "作品" && d.confirming() ? (
        <View class="gap-2">
          <Text class={heading}>确认切换写作模型</Text>
          <Text class={muted}>
            模型切换可能改变文风和人物语气。当前章节仍使用原模型，新模型从下一章生效。
            {f.reviewing()
              ? "待确认正文按原模型归档，重写时才使用新模型。"
              : ""}
          </Text>
          <View class="flex-row gap-2 justify-end">
            <Action
              compact
              label="取消切换"
              run={() => {
                d.change("model", f.app.session.b().workflowModel ?? "");
                d.confirming.set(false);
              }}
            />
            <Action
              compact
              tone="primary"
              label="切换并保存"
              disabled={locked()}
              run={() => d.save("作品", true)}
            />
          </View>
        </View>
      ) : (
        <View class="gap-2">
          <Text class={muted}>
            {d.notice(p.form) || "保存后自下一章生效，正在生成的章节不受影响。"}
          </Text>
          <View class="flex-row justify-end items-center gap-2 flex-wrap">
            {changed() ? (
              <Text class={muted + " flex-1"}>{changed()} 项修改待应用</Text>
            ) : null}
            <Action
              compact
              label="放弃修改"
              disabled={!changed() || f.app.closing.composing()}
              run={() => d.clear(p.form)}
            />
            <Action
              compact
              tone="primary"
              label="保存并应用"
              disabled={locked()}
              run={() => d.save(p.form)}
            />
          </View>
        </View>
      )}
    </View>
  );
}

export function WorkflowRules(p: FlowProps) {
  const f = p.flow;
  return (
    <View class="flex-1">
      <Scroll class="flex-1" testID="workflowRulesPanel">
        <View class={group}>
          <Text class={muted}>每行一条硬性要求，优先于系统写作建议。</Text>
          <Area
            flow={f}
            name="writingRules"
            hint="例如：每章至少一场正面冲突"
          />
        </View>
        <View class={group}>
          <Text class={heading}>文风与叙事</Text>
          <Text class={muted}>
            语言气质与叙事框架，与写作规则一起参与后续章节生成。
          </Text>
          <Area
            flow={f}
            name="writingStyle"
            hint="语言节奏、描写密度、对白和表达偏好"
          />
          <Choice flow={f} name="narrativeStyle" options={narrative} />
          <Choice
            flow={f}
            name="perspective"
            options={planChoices.storyPerspective}
          />
        </View>
        <View class={group}>
          <Text class={muted}>写作模型 · {f.w.model() || "未选择"}</Text>
          <Action compact label="调整生文模型" run={() => f.expand("作品")} />
        </View>
      </Scroll>
      <Footer flow={f} form="规则" />
    </View>
  );
}

function WorkflowWorkPanel(p: FlowProps) {
  const f = p.flow,
    { app, w, draft: d } = f,
    b = app.session.b;
  const codes = () =>
    Array.from(
      new Set([
        ...app.models.profiles
          .options()
          .filter((m) => m.enabled)
          .map((m) => m.code),
        ...app.models
          .rows()
          .filter((code) => app.models.profiles.enabled(code)),
      ]),
    );
  return (
    <View class="flex-1">
      <Scroll class="flex-1" testID="workflowWorkPanel">
        <View class={group}>
          <Text class={heading}>作品定位 · {b().name}</Text>
          <Text class={muted}>这些设置会参与后续章节规划与正文生成。</Text>
          <Choice flow={f} name="platform" options={planChoices.platform} />
          <Choice flow={f} name="category" options={planChoices.genre} />
        </View>
        <View class={group}>
          <Text class={heading}>故事骨架</Text>
          <Text class={muted}>用于补充或覆盖后续章节必须遵守的故事约束。</Text>
          <Area
            flow={f}
            name="coreSetting"
            hint="人物目标、世界规则和不可违背的限制"
          />
          <Area
            flow={f}
            name="storyLine"
            hint="后续章节需要持续推进的主要矛盾和目标"
          />
        </View>
        <View class={group}>
          <Text class={heading}>写作模型</Text>
          <Text class={muted}>
            {b().workflowModel ? "本书指定" : "跟随正文模型"} ·{" "}
            {w.model() || "未选择"}
          </Text>
          <Choice
            flow={f}
            name="model"
            options={codes()}
            hint="模型代码，留空跟随正文模型"
          />
          {d.value("model") ? (
            <Text class={muted}>{destination(d.value("model"))}</Text>
          ) : null}
          <View class="flex-row gap-2 flex-wrap">
            <Action
              compact
              label="跟随正文模型"
              selected={!d.value("model")}
              run={() => d.change("model", "")}
            />
            <Action
              compact
              label="模型管理"
              run={() => {
                if (f.flush()) {
                  f.close();
                  launch(app, "模型管理", true);
                }
              }}
            />
          </View>
        </View>
        <View class={group}>
          <Text class={ink}>{b().profile?.intro || "暂无作品简介"}</Text>
          {b().prosePlan?.sellingPoint ? (
            <Text class={muted}>核心卖点 · {b().prosePlan?.sellingPoint}</Text>
          ) : null}
          {b().prosePlan?.storyHook ? (
            <Text class={muted}>故事钩子 · {b().prosePlan?.storyHook}</Text>
          ) : null}
          <Action
            label="修改作品信息"
            run={() => {
              if (f.flush()) {
                f.close();
                app.navigation.toggle("设定");
              }
            }}
          />
          <Action
            label="查看工作流历史"
            run={() => {
              if (f.flush()) {
                f.close();
                launch(app, "工作流历史", true);
              }
            }}
          />
        </View>
      </Scroll>
      <Footer flow={f} form="作品" />
    </View>
  );
}

export function WorkflowRewrite(p: FlowProps) {
  const f = p.flow;
  const { app, w } = f,
    { b, c } = app.session;
  const plot = () => f.rewriteMode() === "plot";
  const reason = () => {
    if (isUnfinished(w.task())) return "请先完成或停止当前任务";
    if (!b().chapters.includes(c()) || !c().body.trim())
      return "先在左侧目录打开有正文的章节，再回到这里发起重写。";
    if (c().rich || c().formatted || c().step)
      return "本章有排版或待处理队列，请先核对正文。";
    if (f.dirty()) return "请先应用或放弃写作规则修改。";
    return "";
  };
  function start() {
    if (!f.flush() || reason()) return;
    w.rewrite(
      f.rewriteMode(),
      f.rewriteText().trim(),
      f.rewriteRule() && !!f.rewriteText().trim(),
    );
    if (w.busy()) {
      f.rewriteText.set("");
      f.rewriteRule.set(false);
      f.expand("任务");
    }
  }
  return (
    <Scroll class="flex-1" testID="workflowRewritePanel">
      {f.reviewing() ? (
        <WorkflowReview flow={f} />
      ) : (
        <View class={group}>
          <Text class={heading}>重写本章</Text>
          <Text class={ink}>
            {c().volume} · {c().title}
          </Text>
          {reason() ? <Text class={muted}>{reason()}</Text> : null}
          <View class="flex-row gap-2 flex-wrap">
            <Action
              label="只重写正文"
              compact
              selected={!plot()}
              run={() => f.rewriteMode.set("rewrite")}
            />
            <Action
              label="重写剧情"
              compact
              selected={plot()}
              run={() => f.rewriteMode.set("plot")}
            />
          </View>
          <Text class={muted}>
            {plot()
              ? "先生成新章纲，确认后再生成正文。"
              : "沿用原章纲，生成后由你确认正文。"}
          </Text>
          <Text class={ink}>补充要求（选填）</Text>
          <Input
            testID="workflowRewriteText"
            multiline
            class={input + " h-28"}
            value={f.rewriteText()}
            maxLength={500}
            onCompositionChange={(e) => app.closing.composing.set(e.composing)}
            onChange={(e) => f.rewriteText.set(e.value)}
          />
          <View class="flex-row gap-2 items-center flex-wrap">
            <Action
              compact
              label="同时加入写作规则"
              selected={f.rewriteRule()}
              run={() => f.rewriteRule.set(!f.rewriteRule())}
            />
            <Text class={muted}>{f.rewriteText().length} / 500</Text>
          </View>
          <WorkflowScope flow={f} />
          {w.message() && !reason() && w.message() !== "没有待生成的章纲" ? (
            <Text class={muted}>{w.message()}</Text>
          ) : null}
          <Action
            tone="primary"
            label={plot() ? "生成新章纲" : "开始重写"}
            disabled={!!reason() || f.blocked() || w.busy()}
            run={start}
          />
        </View>
      )}
      <View class="p-4">
        <Action label="查看生成任务" run={() => f.expand("任务")} />
      </View>
    </Scroll>
  );
}

export function WorkflowReferences(p: FlowProps) {
  const f = p.flow;
  return f.tab() === "角色" ? (
    <WritingLore app={f.app} kind="角色" mode="workflow" />
  ) : f.tab() === "世界" ? (
    <WritingLore app={f.app} kind="世界" mode="workflow" />
  ) : (
    <WorkflowWorkPanel flow={f} />
  );
}
