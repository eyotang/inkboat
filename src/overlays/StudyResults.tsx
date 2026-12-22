import {
  View,
  Text,
  Scroll,
  signal,
  computed,
  windowSize,
  cleanup,
  keymap,
  type ScrollRef,
} from "nsh";
import { Dialog } from "nsh/base";
import { Action } from "../ui/Action";
import { readDetails, reportLines } from "../core/studyResults";
import { agentDraft } from "../state/selectionRoutes";
import type { ApplicationState } from "../state/application";
import { ink, heading, subtle, card } from "./StudySource";

export function StudyResults(p: {
  app: ApplicationState;
  close: () => void;
  records: () => void;
}) {
  const m = p.app.studio,
    d = m.breakdown,
    b = p.app.session.b;
  const page = signal(0),
    expanded = signal(false),
    error = signal("");
  const progress = signal(""),
    saving = signal(false),
    summary = signal("");
  let controller: AbortController | undefined;
  cleanup(() => controller?.abort());
  async function repair() {
    if (controller) return;
    error.set("");
    progress.set("正在读取");
    controller = new AbortController();
    try {
      const result = await d.repair(controller, (text, committing) => {
        progress.set(text);
        saving.set(!!committing);
      });
      summary.set(result);
      expanded.set(false);
      jump(0);
    } catch (cause) {
      error.set(cause instanceof Error ? cause.message : String(cause));
    } finally {
      controller = undefined;
      progress.set("");
      saving.set(false);
    }
  }
  const results = computed(() =>
    d
      .ownStats()
      .index.points.flatMap((x) =>
        x.card ? [{ title: x.title, no: x.no, data: x.card }] : [],
      ),
  );
  const count = () => results().length;
  const start = () =>
    Math.min(page(), Math.max(0, Math.floor((count() - 1) / 20) * 20));
  const report = computed(() => reportLines(d.plan().workbenchReview));
  let body: ScrollRef | undefined;
  function jump(offset: number) {
    page.set(offset);
    body?.scrollTo({ y: 0, animated: false });
  }
  function analyse() {
    const message = agentDraft(
      p.app,
      "@" +
        b().name +
        "\n\n请读取这本参考书已有的拆书结果，继续分析写法；尚未拆出的章节请注明，不要重复拆解。",
      "breakdown",
    );
    if (message) error.set(message);
    else p.close();
  }
  cleanup(
    keymap.bind({ escape: p.close }, { when: "always", overFocused: true }),
  );
  return (
    <Dialog
      open
      closeOnEscape={false}
      accessibilityLabel="拆书结果"
      backdropClass="bg-[#00000066]"
      class="m-auto rounded-xl bg-[#f8f6f0] dark:bg-[#24221f] shadow-xl"
      style={{
        width: Math.min(880, windowSize().width - 28),
        height: Math.round(windowSize().height * 0.84),
      }}
      onOpenChange={(e) => {
        if (!e.open) p.close();
      }}
    >
      <View class="flex-row items-center gap-2 px-5 py-4 border-b border-[#998e7838]">
        <Text class={"flex-1 " + heading}>拆书结果</Text>
        {m.reports().length ? (
          <Action compact label="历史拆解" run={p.records} />
        ) : null}
        <Action compact label="关闭" testID="closeStudyResults" run={p.close} />
      </View>
      <Scroll
        class="flex-1"
        ref={(ref) => {
          body = ref;
        }}
      >
        <View class="p-5 gap-4">
          <View class="flex-row flex-wrap items-center gap-3">
            {count() || report().length ? (
              <Text class={subtle}>已保存到拆书工作台</Text>
            ) : null}
            <Text class={ink}>
              《{b().name}》已生成 {count()}/{b().chapters.length} 章的章节卡。
            </Text>
          </View>
          {b().studyProject?.legacyParser ? (
            <View class={card + " p-4 gap-3"}>
              <Text class={ink}>
                这本书由旧版分章器导入，带标点的章名可能被并入上一章。修复会保留原目录和旧成果，未改变章节的结果继续复用。
              </Text>
              <View class="flex-row gap-3 items-center flex-wrap">
                <Action
                  compact
                  label="检查并修复分章"
                  disabled={!!progress() || m.busy()}
                  run={() => void repair()}
                />
                {progress() ? (
                  <Text class={ink} role="status">
                    {progress()}
                  </Text>
                ) : null}
                {progress() && !saving() ? (
                  <Action
                    compact
                    label="取消"
                    testID="cancelStudyRepair"
                    run={() => controller?.abort()}
                  />
                ) : null}
              </View>
            </View>
          ) : null}
          {b().studyProject?.repairNote ? (
            <Text class={ink}>
              {b().studyProject?.repairNote}
              {summary()}
            </Text>
          ) : null}
          {report().length ? (
            <View class={card + " p-4 gap-3"}>
              <Action
                compact
                selected={expanded()}
                label={expanded() ? "收起全书报告" : "已保存的全书报告"}
                run={() => expanded.set(!expanded())}
              />
              {d.plan().covered.length < d.plan().count ? (
                <Text class={subtle}>
                  报告仅覆盖已拆解的第{d.plan().covered.join("、")}章
                </Text>
              ) : null}
              {expanded()
                ? report().map((line) => <Text class={ink}>{line}</Text>)
                : null}
            </View>
          ) : count() ? (
            <Text class={ink}>尚未生成汇总报告，下面的章节卡可直接阅读。</Text>
          ) : null}
          {count() && b().studySource ? (
            <View class="flex-row">
              <Action
                compact
                tone="primary"
                label={
                  report().length ? "去对话继续分析" : "去对话生成拆书报告"
                }
                disabled={!!progress()}
                run={analyse}
              />
            </View>
          ) : !count() ? (
            <Text class={ink}>尚无有效章节卡。可回到对话选择拆解范围。</Text>
          ) : null}
          {error() ? (
            <Text class={ink} role="alert">
              {error()}
            </Text>
          ) : null}
          {results()
            .slice(start(), start() + 20)
            .map((x) => {
              const detail = readDetails(x.data);
              return (
                <View class={card + " p-4 gap-2"}>
                  <Text class={heading}>{x.title}</Text>
                  <Text class={ink}>{x.data.oneLine}</Text>
                  {detail ? (
                    detail.events.map((line) => (
                      <Text class={ink}>• {line}</Text>
                    ))
                  ) : (
                    <Text class={subtle}>
                      旧版仅保留摘要，重新导入原备份可读取详情。
                    </Text>
                  )}
                  {Object.entries({
                    钩子:
                      detail?.hooks ??
                      (x.data.endHook ? [x.data.endHook.type] : []),
                    爽点: detail?.payoffs ?? x.data.payoffTypes,
                    埋下的伏笔: detail?.planted ?? [],
                    回收的伏笔: detail?.paid ?? [],
                  }).map(([name, lines]) =>
                    lines.length ? (
                      <View class="flex-row items-start gap-3">
                        <View class="w-[82px] pt-0.5">
                          <Text class={subtle}>{name}</Text>
                        </View>
                        <View class="flex-1 gap-1">
                          {lines.map((t) => (
                            <Text class={ink}>{t}</Text>
                          ))}
                        </View>
                      </View>
                    ) : null,
                  )}
                </View>
              );
            })}
        </View>
      </Scroll>
      {count() > 20 ? (
        <View class="flex-row justify-center items-center gap-4 py-3 border-t border-[#998e7838]">
          <Action
            compact
            label="上一页"
            disabled={!start()}
            run={() => jump(start() - 20)}
          />
          <Text class={ink}>
            {start() + 1}–{Math.min(start() + 20, count())} / {count()}
          </Text>
          <Action
            compact
            label="下一页"
            disabled={start() + 20 >= count()}
            run={() => jump(start() + 20)}
          />
        </View>
      ) : null}
    </Dialog>
  );
}
