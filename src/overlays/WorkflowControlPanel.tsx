import { codeOnly } from "../core/modelProfiles";
import { Scroll, Text, View, computed, signal } from "nsh";
import { Button, Input } from "nsh/base";
import { Action, feedback } from "../ui/Action";
import { Glyph } from "../ui/Glyph";
import { destination } from "../core/providers";
import { isUnfinished } from "../core/workflowTask";
import { WorkflowPolish } from "./WorkflowPolish";
import {
  type FlowProps,
  group,
  muted,
  heading,
  ink,
  input,
} from "./WorkflowView";

const warning = "text-xs leading-5 text-[#943723] dark:text-[#ffb595]";
function savedTime(time?: number) {
  if (!time) return "—";
  const at = new Date(time);
  return [at.getHours(), at.getMinutes(), at.getSeconds()]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
function Meta(p: { label: string; value: string }) {
  return (
    <View class="flex-1 gap-1">
      <Text class="text-[11px] text-[#716659] dark:text-[#bdb2a6]">
        {p.label}
      </Text>
      <Text class={ink} style={{ numberOfLines: 2 }}>
        {p.value}
      </Text>
    </View>
  );
}
function Status(p: FlowProps) {
  const f = p.flow;
  const w = f.w,
    t = w.task;
  const total = () => t()?.totalChapters || f.remaining();
  const done = () => t()?.finishedChapters ?? 0;
  const progress = () =>
    t()?.single
      ? (t()?.progress ?? 0)
      : total()
        ? Math.min(100, Math.round((done() * 100) / total()))
        : (t()?.progress ?? 0);
  const model = () => t()?.model || w.model();
  const badge = () =>
    f.failed()
      ? "#ae3728"
      : f.running() || f.reviewing()
        ? "#bd791b"
        : "#827565";
  return (
    <View class={group}>
      <View class="flex-row h-7 items-center">
        <Text class={heading + " flex-1"}>状态</Text>
        <View
          class="flex-row items-center gap-1.5 h-6 px-2.5 rounded-full"
          style={{ backgroundColor: badge() + "24" }}
        >
          <Glyph
            name={
              f.failed() || f.reviewing()
                ? "triangleExclamation"
                : f.running()
                  ? "hourglassHalf"
                  : t()?.status === "succeeded"
                    ? "check"
                    : "clock"
            }
            size={11}
            color={f.theme().ink}
          />
          <Text role="status" class="text-xs" style={{ color: f.theme().ink }}>
            {f.status()}
          </Text>
        </View>
      </View>
      {t()?.stage && t()?.stage !== f.status() ? (
        <Text class={muted}>{t()?.stage}</Text>
      ) : null}
      {f.failed() ? (
        <Text role="alert" class={warning}>
          {t()?.errorMessage || "自动生成已中断，已生成正文和断点仍然保留。"}
        </Text>
      ) : null}
      <View class="gap-2">
        <View class="flex-row items-center gap-2">
          <Text class={muted + " flex-1"} style={{ numberOfLines: 2 }}>
            {t()?.currentChapterTitle || "待生成 " + f.remaining() + " 章"}
          </Text>
          <Text class={heading}>{progress()}%</Text>
        </View>
        <View
          role="progressbar"
          accessibilityLabel="全书生成进度"
          accessibilityValue={{ min: 0, max: 100, now: progress() }}
          class="h-1 rounded-full bg-[#94867333]"
        >
          <View
            class="h-1 rounded-full"
            style={{
              width: (progress() + "%") as `${number}%`,
              backgroundColor: f.accent(),
            }}
          />
        </View>
      </View>
      <View class="flex-row gap-4 mt-1">
        <Meta
          label="已保存"
          value={
            Math.max(
              t()?.totalGeneratedWords ?? 0,
              t()?.generatedWords ?? 0,
            ).toLocaleString() + " 字"
          }
        />
        <Meta
          label={t()?.single ? "本章重写" : "全书进度"}
          value={done() + " / " + total() + " 章"}
        />
      </View>
      <View class="flex-row gap-4">
        <Meta
          label="当前模型"
          value={
            codeOnly(model()) ||
            "跟随正文模型"
          }
        />
        <Meta label="上次保存" value={savedTime(t()?.updatedAt)} />
      </View>
    </View>
  );
}

export function WorkflowScope(p: FlowProps) {
  const f = p.flow;
  return (
    <Text class={muted}>
      将向{destination(f.w.model())}
      发送本书设定、人物素材、章纲、前情与稿件。云端请求逐次确认。
    </Text>
  );
}

function Controls(p: FlowProps) {
  const f = p.flow;
  const w = f.w,
    t = w.task;
  const continuing = () =>
    !!t() &&
    !(t()?.single && isUnfinished(t())) &&
    !f.running() &&
    !f.reviewing() &&
    (isUnfinished(t()) || f.remaining() > 0);
  const blocked = () => f.blocked() || w.busy() || f.dirty();
  function run() {
    if (blocked() || !f.flush()) return;
    if (t() && isUnfinished(t())) w.resume();
    else w.start();
  }
  return (
    <View class={group}>
      <Text class={heading}>自动生成</Text>
      {w.message() && w.message() !== "没有待生成的章纲" ? (
        <Text class={warning} role="status">
          {w.message()}
        </Text>
      ) : null}
      {f.dirty() ? (
        <Action
          compact
          label={
            f.draft.count("规则")
              ? "写作规则尚未保存，前往核对"
              : "作品设定尚未保存，前往核对"
          }
          run={() => f.expand(f.draft.count("规则") ? "规则" : "作品")}
        />
      ) : null}
      {f.running() && !t()?.single ? (
        <Action tone="primary" label="暂停生成" run={() => w.pause()} />
      ) : continuing() || (!t() && f.remaining() > 0) ? (
        <View class="gap-2.5">
          <WorkflowScope flow={f} />
          <Action
            label={continuing() ? "继续生成" : "开始生成"}
            tone="primary"
            disabled={blocked() || (!isUnfinished(t()) && !w.canStart())}
            run={run}
          />
        </View>
      ) : !isUnfinished(t()) && !f.remaining() ? (
        <Action label="重写本章" run={() => f.expand("重写")} />
      ) : null}
      {isUnfinished(t()) && !(t()?.single && f.reviewing()) ? (
        <Action
          label={t()?.single ? "停止重写" : "停止自动生成"}
          tone="danger"
          disabled={f.reviewing() && f.app.closing.composing()}
          run={() => w.cancel()}
        />
      ) : null}
      {t()?.single && (f.failed() || t()?.status === "paused") ? (
        <Text class={muted}>请先停止重写，再到重写面板重新生成。</Text>
      ) : null}
      {f.running() && !t()?.single ? (
        <Text class={muted}>
          收起面板或返回书架后仍会在后台生成。暂停可保留断点。
        </Text>
      ) : null}
      {!f.running() &&
      !f.reviewing() &&
      !isUnfinished(t()) &&
      !w.canStart() &&
      f.remaining() > 0 ? (
        <Action
          compact
          label="查看生成设置"
          run={() => f.expand(f.draft.count("规则") ? "规则" : "作品")}
        />
      ) : null}
    </View>
  );
}

export function ReviewFeedback(p: FlowProps) {
  const f = p.flow;
  return (
    <View class="gap-2">
      <Button
        selected={f.showFeedback()}
        accessibilityLabel="补充要求（选填）"
        class={
          "flex-row h-8 gap-2 items-center hover:bg-[#97897319]" + feedback
        }
        onPress={() => {
          if (!f.app.closing.composing()) f.showFeedback.set(!f.showFeedback());
        }}
      >
        <Glyph name="nib" size={12} color={f.accent()} />
        <Text class={ink + " flex-1"}>补充要求（选填）</Text>
        {f.feedbackText().trim() && !f.showFeedback() ? (
          <Text class={muted}>已填写</Text>
        ) : null}
        <Glyph
          name={f.showFeedback() ? "down" : "right"}
          size={10}
          color={f.theme().secondary}
        />
      </Button>
      {f.showFeedback() ? (
        <View class="gap-2">
          <Input
            multiline
            testID="workflowFeedback"
            class={input + " h-20"}
            placeholder="例如：打斗收短一点，多写心理"
            maxLength={500}
            value={f.feedbackText()}
            onCompositionChange={(e) =>
              f.app.closing.composing.set(e.composing)
            }
            onChange={(e) => f.feedbackText.set(e.value)}
          />
          <Text class={muted + " self-end"}>
            {f.feedbackText().length} / 500
          </Text>
          <Button
            class={"flex-row items-center gap-1.5" + feedback}
            selected={f.includeRule()}
            accessibilityLabel="同时加入写作规则（以后每章都遵守）"
            onPress={() => f.includeRule.set(!f.includeRule())}
          >
            <View
              class="h-4 w-4 items-center justify-center rounded border border-[#99836488]"
              style={{
                backgroundColor: f.includeRule()
                  ? f.theme().accent
                  : "transparent",
              }}
            >
              {f.includeRule() ? (
                <Glyph name="check" color="#ffffff" size={10} />
              ) : null}
            </View>
            <Text class={muted + " flex-1"}>
              同时加入写作规则（以后每章都遵守）
            </Text>
          </Button>
          <Text class={muted}>
            补充要求只随重写操作提交。重写正文会保留章纲，重写剧情会先让你确认新章纲。
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export function WorkflowReview(p: FlowProps) {
  const f = p.flow;
  const w = f.w,
    t = w.task;
  const notice = () => (f.reviewing() ? t()?.review : t()?.suggestions);
  const locked = () => f.blocked() || w.busy() || f.dirty() || f.target() < 0;
  function review(action: "rewrite" | "plot" | "accept") {
    if (locked() || !f.flush() || !f.reviewing()) return;
    if (action === "accept") w.review("accept");
    else
      w.review(
        action,
        f.feedbackText().trim(),
        f.includeRule() && !!f.feedbackText().trim(),
      );
  }
  function confirm(accept: boolean) {
    if (
      !f.flush() ||
      !t()?.plot ||
      !f.reviewing() ||
      w.busy() ||
      (accept && locked())
    )
      return;
    w.confirmPlot(accept);
  }
  return (
    <View>
      {f.reviewing() && t()?.plot ? (
        <View class={group}>
          <View class="flex-row gap-2 items-center">
            <Glyph name="diagram" color={f.accent()} size={13} />
            <Text class={heading}>确认剧情章纲</Text>
          </View>
          <Text class={heading}>{t()?.plot?.title || "新章纲"}</Text>
          <Text class={ink}>
            {t()?.plot?.summary || "新章纲没有有效摘要，请丢弃后重试。"}
          </Text>
          <Text class={muted}>
            确认后才会生成新正文。丢弃会保留原章纲与原正文。
          </Text>
          <Action
            label="确认章纲并生成正文"
            tone="primary"
            disabled={locked() || !t()?.plot?.summary.trim()}
            run={() => confirm(true)}
          />
          <Action
            label="丢弃新章纲"
            disabled={w.busy() || f.blocked()}
            run={() => confirm(false)}
          />
        </View>
      ) : notice() ? (
        <View class={group}>
          <Button
            accessibilityLabel={
              f.collapsed() ? "展开本章检查结果" : "收起本章检查结果"
            }
            class={"flex-row items-center gap-2 h-7" + feedback}
            onPress={() => {
              if (!f.app.closing.composing()) f.collapsed.set(!f.collapsed());
            }}
          >
            <Glyph name="triangleExclamation" color={f.accent()} size={13} />
            <Text class={heading + " flex-1"}>
              {f.reviewing() ? "本章需要确认" : "本章检查结果"}
            </Text>
            <Glyph
              name={f.collapsed() ? "right" : "down"}
              color={f.theme().secondary}
              size={11}
            />
          </Button>
          {f.collapsed() ? null : (
            <View class="gap-2.5">
              <Text class={heading}>
                {t()?.currentChapterTitle || "第 " + t()?.chapterNo + " 章"}
              </Text>
              <Text class={muted}>模型：{t()?.model || "未记录"}</Text>
              {notice()?.summary ? (
                <Text class={ink}>{notice()?.summary}</Text>
              ) : null}
              {(notice()?.issues ?? []).map((issue, i) =>
                !f.reviewing() && f.ignored().includes(i) ? null : (
                  <View class="flex-row p-2 gap-2 items-center rounded-md bg-[#a8845317]">
                    <Text class={ink + " flex-1"}>{issue}</Text>
                    {!f.reviewing() ? (
                      <Action
                        compact
                        label="忽略"
                        run={() => f.ignored.set([...f.ignored(), i])}
                      />
                    ) : null}
                  </View>
                ),
              )}
              {!f.reviewing() && f.ignored().length ? (
                <View class="flex-row gap-2 items-center">
                  <Text class={muted}>已忽略 {f.ignored().length} 条建议</Text>
                  <Action
                    compact
                    label="恢复显示"
                    run={() => f.ignored.set([])}
                  />
                </View>
              ) : null}
              {f.target() < 0 ? (
                <Text class={warning}>待确认章节不存在，请核对目录。</Text>
              ) : null}
              {f.reviewing() ? (
                <View class="gap-2.5">
                  <Text class={muted}>
                    正文已经保存，是否重写由你决定。接受时使用本地最新正文。
                  </Text>
                  <WorkflowPolish flow={f} />
                  <ReviewFeedback flow={f} />
                  <Action
                    label={t()?.single ? "接受本章" : "接受本章并继续"}
                    tone="primary"
                    disabled={locked()}
                    run={() => review("accept")}
                  />
                  {t()?.single ? (
                    <Action
                      label="丢弃重写并恢复原稿"
                      tone="danger"
                      disabled={f.blocked() || w.busy()}
                      run={() => {
                        if (f.flush()) w.discardRewrite();
                      }}
                    />
                  ) : null}
                </View>
              ) : null}
              <Action
                label="在正文中修改"
                disabled={f.blocked() || f.target() < 0 || f.running()}
                run={() => f.select(f.target())}
              />
              {f.reviewing() ? (
                <View class="gap-2.5">
                  <Action
                    label="保留章纲并重写正文"
                    disabled={locked()}
                    run={() => review("rewrite")}
                  />
                  <Action
                    label="重写剧情与正文"
                    disabled={locked()}
                    run={() => review("plot")}
                  />
                </View>
              ) : null}
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}

function Logs(p: FlowProps) {
  const f = p.flow;
  const expanded = signal(true);
  const logs = () => f.w.task()?.logs ?? [];
  return (
    <View>
      {logs().length ? (
        <View class={group}>
          <Button
            class={"flex-row h-7 items-center gap-2" + feedback}
            selected={expanded()}
            accessibilityLabel="生成记录"
            onPress={() => expanded.set(!expanded())}
          >
            <Text class={heading + " flex-1"}>生成记录</Text>
            <Text class={muted}>{logs().length}</Text>
            <Glyph
              name={expanded() ? "down" : "right"}
              color={f.theme().secondary}
              size={11}
            />
          </Button>
          {expanded()
            ? logs()
                .slice()
                .reverse()
                .map((l) => (
                  <View class="flex-row gap-3">
                    <Text class={muted}>{l.time}</Text>
                    <Text class={ink + " flex-1"}>{l.text}</Text>
                  </View>
                ))
            : null}
        </View>
      ) : null}
    </View>
  );
}

export function WorkflowControlPanel(p: FlowProps) {
  const f = p.flow;
  const duplicates = computed(() => {
    const seen = new Set<string>();
    return f.app.session.b().chapters.flatMap((c, i) => {
      const title = c.title.trim();
      if (title && seen.has(title)) return ["第 " + (i + 1) + " 章 · " + title];
      seen.add(title);
      return [];
    });
  });
  return (
    <Scroll class="flex-1" testID="workflowControlPanel">
      {duplicates().length ? (
        <View class={group}>
          <Text class={heading}>章节标题提醒 · {duplicates().length}</Text>
          <Text class={muted}>
            部分章节标题重复，可继续生成，也可以在目录中修改。
          </Text>
          {duplicates().map((row) => (
            <Text class={ink}>{row}</Text>
          ))}
        </View>
      ) : null}
      <WorkflowReview flow={f} />
      <Status flow={f} />
      <Controls flow={f} />
      {f.w.preview() ? (
        <View class={group}>
          <Text class={heading}>正文预览</Text>
          <Scroll class="max-h-44 rounded bg-[#9583690f]">
            <Text class={ink + " p-2"}>{f.w.preview()}</Text>
          </Scroll>
        </View>
      ) : null}
      <Logs flow={f} />
    </Scroll>
  );
}
