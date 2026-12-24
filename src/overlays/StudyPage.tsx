import { StudyResults } from "./StudyResults";
import { View, Text, signal, cleanup, windowSize } from "nsh";
import { projectProgress } from "../core/studyWork";
import { Glyph } from "../ui/Glyph";
import { Action } from "../ui/Action";
import { Field } from "../ui/Field";
import { bookLabel } from "../core/identity";
import { destination, isRemote } from "../core/providers";
import type { ApplicationState } from "../state/application";
import { StudyDrawer } from "./StudyDrawer";
import { Compare, ReviewBatch, Breakdown } from "./Breakdown";
import { Journal } from "./Journal";
import { StudyReportDrawer } from "./StudyReportDrawer";
import { StudyReport, ReportResult } from "./StudyReport";
import { StudySource, ink, subtle, card, heading } from "./StudySource";

type Props = { app: ApplicationState };
function StudyModel(p: Props & { index?: boolean }) {
  const { studio, assistant, models } = p.app;
  const slot = p.index ? models.scenes.agent_indexer : models.scenes.analysis;
  const label = p.index ? "Agent 索引模型" : "拆书模型";
  return slot.saved() ? (
    <Text class={ink}>
      {label} · {slot.resolve()}
    </Text>
  ) : (
    <View class="flex-1 min-w-[220px] flex-row items-center gap-2">
      <Text class={ink}>{label}</Text>
      <Field
        testID={p.index ? "studyIndexModel" : "studyModel"}
        grow
        placeholder="模型名，离线笔记无需填写"
        value={assistant.model()}
        change={(s) => {
          assistant.model.set(s);
          studio.cancel();
          studio.breakdown.cancel();
        }}
      />
    </View>
  );
}
function PacingDrawer(p: Props) {
  const d = p.app.studio.breakdown;
  return (
    <StudyDrawer id="studyPacing" title="节奏与对比" close={d.closePacing}>
      <View class="gap-3.5 pt-3">
        <View class="flex-row items-center flex-wrap gap-2">
          <StudyModel app={p.app} index />
          {d.running() && !d.otherWindow() ? (
            <Action compact label={d.stopLabel()} run={d.cancel} />
          ) : null}
        </View>
        {d.message() || d.otherWindow() ? (
          <Text class={ink}>
            {d.otherWindow()
              ? "此项目正在其他窗口拆解，进度会自动更新"
              : d.message()}
          </Text>
        ) : null}
        {d.preview() ? <ReviewBatch app={p.app} /> : null}
        <Compare app={p.app} workbench />
      </View>
    </StudyDrawer>
  );
}
function Workbench(p: Props & { back: () => void }) {
  const { studio: m, session } = p.app;
  const d = m.breakdown,
    results = signal(false),
    indexed = () => d.ownStats().index.summary.indexedChapters,
    history = signal(false),
    limit = signal(6);
  const preview = () => m.preview();
  const showSaveStatus = () =>
    p.app.palette.fromHome() &&
    !session.failed() &&
    session.status().length <= 6;
  const count = () => d.plan().count - d.missing().length;
  const project = () => session.b().studyProject;
  const tags = () =>
    project()?.tags.length ? project()!.tags : ["未设置标签"];
  return (
    <View class="gap-4">
      <View
        testID="studyHeader"
        class={
          card +
          " gap-4 px-5 py-4" +
          (windowSize().width > 900
            ? " flex-row flex-wrap items-center justify-between"
            : "")
        }
      >
        <View class="flex-row flex-wrap items-center gap-3.5">
          <Action
            compact
            label="返回"
            disabled={m.busy() && !d.running()}
            run={p.back}
          />
          <View class="w-10 h-10 items-center justify-center rounded-xl bg-[#9a46322a]">
            <Glyph name="books" size={20} color="#a45540" />
          </View>
          <View class="gap-1" style={{ maxWidth: 310 }}>
            <Text class={heading + " line-clamp-1"} testID="studyTitle">
              {bookLabel(session.data(), session.b())}
            </Text>
            <Text class={subtle}>
              作者：{project()?.author || "未知作者"} ·{" "}
              {d.indexing()
                ? "索引中"
                : projectProgress(
                    d.directory.rows(),
                    !!d.processing() || d.otherWindow(),
                  )}{" "}
              · 总章数 {session.b().chapters.length}
            </Text>
          </View>
          {tags().map((tag) => (
            <View class="px-2 py-1 rounded-full bg-[#9a46321a]">
              <Text class={subtle + " line-clamp-1"}>{tag}</Text>
            </View>
          ))}
        </View>
        <View class="flex-row flex-wrap items-center gap-2">
          {count() ? (
            <Action
              compact
              testID="studyOpenReport"
              label={d.plan().workbenchReview ? "查看全书报告" : "生成全书报告"}
              disabled={m.busy()}
              run={() =>
                d.plan().workbenchReview
                  ? d.reportOpen.set(true)
                  : d.prepare("workbench")
              }
            />
          ) : null}
          <Action
            compact
            label="历史章节卡与报告"
            selected={history()}
            run={() =>
              !indexed() &&
              !project()?.legacyParser &&
              !project()?.repairNote &&
              !d.plan().workbenchReview &&
              m.reports().length
                ? history.set(!history())
                : results.set(true)
            }
          />
          <Action compact label="节奏与对比" run={d.showPacing} />
          <Action
            compact
            label="导出 Markdown"
            disabled={m.report.saving()}
            run={m.report.saveWorkbench}
          />
          {d.running() && !d.otherWindow() && !d.indexing() && !d.pacingOpen() ? (
            <Action compact label={d.stopLabel()} tone="destructive" run={d.cancel} />
          ) : (
            <Action
              compact
              label="继续拆解"
              tone="primary"
              disabled={m.busy() || !d.directory.next().length}
              run={d.continueChapter}
            />
          )}
        </View>
      </View>
      {d.reportOpen() && d.plan().workbenchReview && !p.app.remote.pending() ? (
        <StudyReportDrawer
          report={d.plan().workbenchReview!}
          coverage={
            d.plan().covered.length < d.plan().count
              ? "仅覆盖已拆解的第" + d.plan().covered.join("、") + "章"
              : undefined
          }
          close={() => d.reportOpen.set(false)}
        />
      ) : null}
      {d.pacingOpen() && !p.app.remote.pending() ? (
        <PacingDrawer app={p.app} />
      ) : null}
      {indexed() ? (
        <View class={card + " p-3 flex-row flex-wrap items-center gap-3"}>
          <Text class={ink}>
            已保存 {indexed()}/{session.b().chapters.length} 章的历史章节卡。
          </Text>
          <Action compact label="查看拆书结果" run={() => results.set(true)} />
          <Text class={subtle}>下方为逐段深拆工作台，使用独立的分析结果。</Text>
        </View>
      ) : null}
      {results() && !p.app.remote.pending() ? (
        <StudyResults
          app={p.app}
          close={() => results.set(false)}
          records={() => {
            results.set(false);
            history.set(true);
          }}
        />
      ) : null}
      <ReportResult app={p.app} />
      {history() ? (
        <View class={card + " p-4"}>
          <View class="flex-row items-center gap-2">
            <Text class={"flex-1 " + heading}>
              历史拆解 · {m.reports().length} 条
            </Text>
            <Action compact label="收起记录" run={() => history.set(false)} />
          </View>
          {!m.reports().length ? (
            <Text class={ink}>暂无已保存的章节卡或报告</Text>
          ) : null}
          {m
            .reports()
            .slice(0, limit())
            .map((r) => (
              <View class="gap-2 pt-3 border-t border-[#998e7838]">
                <Text class={heading}>
                  {r.studyPart ? "章节小结" : r.task} · {r.model}
                </Text>
                <Text class={subtle}>{new Date(r.time).toLocaleString()}</Text>
                <Text class={ink}>{m.historyText(r)}</Text>
                {!r.applied ? (
                  <Action label="保存为参考卡" run={() => m.retain(r)} />
                ) : null}
              </View>
            ))}
          {m.reports().length > limit() ? (
            <Action label="显示更多记录" run={() => limit.set(limit() + 6)} />
          ) : null}
        </View>
      ) : null}
      <Breakdown app={p.app} workbench>
        <StudyModel app={p.app} />
        {showSaveStatus() ? (
          <Text class={subtle} role="status">
            {session.status()}
          </Text>
        ) : null}
      </Breakdown>
      <View class={card + " p-4"}>
        <Journal app={p.app} />
        <StudyReport app={p.app} workbench />
        {preview() && preview()?.task !== "写作对话" && !m.busy() ? (
          <View class="gap-2">
            <Text class={ink}>
              确认后发送至{destination(preview()?.model)} ·{" "}
              {preview()?.model || "尚未选择模型"}
            </Text>
            <Text class={ink}>{preview()?.text}</Text>
            <Action
              label={
                isRemote(preview()?.model) ? "核对云端请求" : "确认本机生成"
              }
              run={m.confirm}
            />
            <Action label="取消本次生成" run={m.cancel} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

export function StudyPage(p: Props) {
  const { studio: m, session, palette } = p.app;
  const history = !palette.fromHome() && palette.text().includes("拆书历史");
  const work = palette.studyWorkbench;
  function enter(owner?: ReturnType<typeof session.b>, select = false) {
    if (m.studyLocked() || session.failed()) return;
    if (m.breakdown.running() && owner === session.b()) {
      if (!m.breakdown.open()) m.breakdown.show();
      work.set(true);
      return;
    }
    if (owner) m.openStudy(owner);
    if (!m.breakdown.open()) m.breakdown.show();
    m.breakdown.change("章节卡");
    m.breakdown.directory.expanded.set(select);
    work.set(true);
  }
  function back() {
    if (!m.breakdown.running()) {
      if (m.busy()) return;
      m.breakdown.reset();
      m.cancel();
    }
    m.discardFile();
    work.set(false);
  }
  p.app.toast.bind("studyNotice", m.message);
  p.app.toast.bind("studyWindowNotice", m.breakdown.windows.notice);
  cleanup(m.discardFile);
  cleanup(m.breakdown.windows.watch());
  return (
    <View class="gap-3 pb-8">
      {work() ? (
        <Workbench app={p.app} back={back} />
      ) : (
        <StudySource app={p.app} history={history} enter={enter} />
      )}
    </View>
  );
}
