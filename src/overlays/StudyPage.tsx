import { StudyText } from "./StudyText";
import { codeOnly } from "../core/modelProfiles";
import { StudyResults } from "./StudyResults";
import { View, Text, signal, cleanup, windowSize, effect } from "nsh";
import { Button, Tooltip } from "nsh/base";
import { StudyControls } from "./StudyIndex";
import { Glyph } from "../ui/Glyph";
import { SidebarToggle } from "../ui/SidebarToggle";
import { chapterDirectory } from "./StudyColumns";
import { themes } from "../core/skin";
import { Action, dark, feedback } from "../ui/Action";
import { studyModelControl } from "./StudyModel";
import { bookLabel } from "../core/identity";
import type { ApplicationState } from "../state/application";
import { StudyDrawer } from "./StudyDrawer";
import { Compare, ReviewBatch, Breakdown } from "./Breakdown";

import { StudyReportDrawer } from "./StudyReportDrawer";
import { ReportResult } from "./StudyReport";
import {
  StudyHistory,
  StudySource,
  ink,
  subtle,
  card,
  heading,
} from "./StudySource";

type Props = { app: ApplicationState };
function PacingDrawer(p: Props) {
  const d = p.app.studio.breakdown;
  const picker = studyModelControl(p.app, true);
  return (
    <StudyDrawer id="studyPacing" title="节奏与对比" close={d.closePacing}>
      <View ref={picker.attach} class="gap-3.5 pt-3">
        <View class="flex-row items-center flex-wrap gap-2">
          {picker.field()}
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
        {picker.menu()}
      </View>
    </StudyDrawer>
  );
}
function Workbench(p: Props & { start: () => void; switchBook: () => void }) {
  const { studio: m, session } = p.app;
  const picker = studyModelControl(p.app);
  const d = m.breakdown,
    results = signal(false),
    indexed = () => d.ownStats().index.summary.indexedChapters,
    history = signal(false),
    limit = signal(6);
  const more = signal(false);
  const directory = chapterDirectory();
  const theme = () => themes[dark() ? "dark" : p.app.desk.prefs().paperTone];
  const saveStatus = () =>
    p.app.palette.fromHome() &&
    !session.failed() &&
    session.status().length <= 6;
  let previousBook = session.b();
  effect(() => {
    if (session.b() === previousBook) return;
    previousBook = session.b();
    directory.closeDrawer();
    more.set(false);
    history.set(false);
    results.set(false);
    limit.set(6);
  });
  const project = () => session.b().studyProject;
  const chapters = () => d.view() === "章节卡";
  const resultsAvailable = () =>
    indexed() || project()?.legacyParser || project()?.repairNote;
  function tool(run: () => void) {
    more.set(false);
    run();
  }
  return (
    <View ref={picker.attach} class="gap-2">
      <View
        testID="studyHeader"
        class="flex-row flex-wrap items-center gap-2 py-1"
      >
        {chapters() ? (
          !directory.wide() ? (
            <Action compact label={directory.visible() ? "关闭章节目录" : "展开拆书目录"} run={directory.toggle} />
          ) : null
        ) : (
          <Action compact label="关闭项目交换" run={() => d.change("章节卡")} />
        )}
        <Button
          class="flex-row items-center gap-2 rounded-md px-2 py-1 hover:bg-[#998e7816]"
          accessibilityLabel="切换拆书项目"
          testID="studySwitch"
          disabled={m.studyLocked()}
          onPress={p.switchBook}
          style={{ maxWidth: Math.min(320, windowSize().width - 160) }}
        >
          <Text class={heading + " line-clamp-1"} testID="studyTitle">
            {bookLabel(session.data(), session.b())}
          </Text>
          <Glyph name="down" size={12} color="#968775" />
        </Button>
        <Button
          accessibilityLabel="新建拆书"
          tooltip={<Tooltip>新建拆书</Tooltip>}
          class={"w-8 h-8 items-center justify-center rounded-md hover:bg-[#90795a12]" + feedback}
          disabled={m.busy() && !d.running()}
          onPress={p.start}
        >
          <Glyph name="plus" size={16} color={theme().secondary} />
        </Button>
        {saveStatus() ? (
          <Text class={subtle} role="status">
            {session.status()}
          </Text>
        ) : null}
        <View class="flex-1" />
        {chapters() ? (
          <>
            {picker.field()}
            {resultsAvailable() ? (
              <Action
                compact
                label="查看拆书结果"
                run={() => results.set(true)}
              />
            ) : null}
            {d.plan().covered.length ? (
              <Action
                compact
                testID="studyOpenReport"
                label={
                  d.plan().workbenchReview ? "查看全书报告" : "生成全书报告"
                }
                disabled={m.busy()}
                run={() =>
                  tool(() =>
                    d.plan().workbenchReview
                      ? d.reportOpen.set(true)
                      : d.prepare("workbench"),
                  )
                }
              />
            ) : null}
            <Action
              compact
              label="更多"
              testID="studyMore"
              selected={more()}
              run={() => more.set(!more())}
            />
            {d.running() &&
            !d.otherWindow() &&
            !d.indexing() &&
            !d.pacingOpen() ? (
              <Action
                compact
                label={d.stopLabel()}
                tone="destructive"
                run={d.cancel}
              />
            ) : d.directory.next().length && !d.preview() ? (
              <Action
                compact
                label="继续拆解"
                tone="primary"
                disabled={m.busy()}
                run={() => tool(d.continueChapter)}
              />
            ) : null}
          </>
        ) : (
          <Text class={heading}>{d.view()}</Text>
        )}
      </View>
      {chapters() && more() ? (
        <View
          class={card + " flex-row flex-wrap items-center gap-2 p-2"}
          testID="studyTools"
        >
          <StudyControls app={p.app} compact />
          <Action compact label="节奏与对比" run={() => tool(d.showPacing)} />
          {m.reports().length ? (
            <Action
              compact
              label="拆解记录"
              run={() => tool(() => history.set(true))}
            />
          ) : null}
          <Action
            compact
            label="导出 Markdown"
            disabled={m.report.saving()}
            run={() => tool(m.report.saveWorkbench)}
          />
          <Action
            compact
            label="项目交换"
            disabled={m.busy()}
            run={() => tool(() => d.change("项目交换"))}
          />
        </View>
      ) : null}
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
      {history() && !p.app.remote.pending() ? (
        <StudyDrawer
          id="studyRecords"
          title={"历史拆解 · " + m.reports().length + " 条"}
          close={() => history.set(false)}
        >
          <View class="gap-3">
            {!m.reports().length ? (
              <Text class={ink}>暂无已保存的章节卡或报告</Text>
            ) : null}
            {m
              .reports()
              .slice(0, limit())
              .map((r) => (
                <View class="gap-2 pt-3 border-t border-[#998e7838]">
                  <Text class={heading}>
                    {r.studyPart ? "章节小结" : r.task} · {codeOnly(r.model)}
                  </Text>
                  <Text class={subtle}>
                    {new Date(r.time).toLocaleString()}
                  </Text>
                  <StudyText text={m.historyText(r)} original={r.output} />
                  {!r.applied ? (
                    <Action label="保存为参考卡" run={() => m.retain(r)} />
                  ) : null}
                </View>
              ))}
            {m.reports().length > limit() ? (
              <Action label="显示更多记录" run={() => limit.set(limit() + 6)} />
            ) : null}
          </View>
        </StudyDrawer>
      ) : null}
      <Breakdown app={p.app} directory={directory} />
      {picker.menu()}
    </View>
  );
}

export function StudyPage(p: Props & { resetSourceScroll: () => void }) {
  const { studio: m, session, palette } = p.app;
  const browsing = signal(
    !palette.fromHome() && palette.text().includes("拆书历史"),
  );
  const query = signal("");
  let last: ReturnType<typeof session.b> | undefined;
  function browse() {
    if (work()) last = session.b();
    browsing.set(true);
  }
  const work = palette.studyWorkbench;
  function enter(owner?: ReturnType<typeof session.b>, select = false) {
    if (m.studyLocked() || session.failed()) return;
    if (work() && owner === session.b()) {
      browsing.set(false);
      return;
    }
    // The source picker and workbench share the outer viewport. Leave history resumes alone.
    if (!work() && !browsing()) p.resetSourceScroll();
    if (browsing()) last = owner;
    browsing.set(false);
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
  function start() {
    if (!m.breakdown.running()) {
      if (m.busy()) return;
      m.breakdown.reset();
      m.cancel();
    }
    m.discardFile();
    work.set(false);
    query.set("");
    last = undefined;
  }
  p.app.toast.bind("studyNotice", m.message);
  p.app.toast.bind("studyWindowNotice", m.breakdown.windows.notice);
  cleanup(m.discardFile);
  cleanup(m.breakdown.windows.watch());
  const collapsed = signal(false);
  const compact = () => windowSize().width < 1100;
  const theme = () => themes[dark() ? "dark" : p.app.desk.prefs().paperTone];
  function closeHistory() {
    browsing.set(false);
    query.set("");
    last = undefined;
  }
  return (
    <View class={compact() ? "gap-2 pb-8" : "flex-row gap-3 pb-8"}>
      <View
        class={compact() ? "flex-row items-center gap-1" : "gap-2 pt-1"}
        style={compact() ? {} : { width: collapsed() ? 36 : 152 }}
      >
        <SidebarToggle
          testID="study-sidebar-toggle"
          label={collapsed() ? "展开拆书侧栏" : "收起拆书侧栏"}
          toggle={() => collapsed.set(!collapsed())}
          color={theme().secondary}
        />
        {!collapsed() ? (
          <View testID="studyNavigation" class={compact() ? "flex-row gap-1" : "gap-1 pr-2"}>
            {["拆书工作台", "拆书历史"].map((name, i) => (
              <Button
                testID={"studyTab" + i}
                selected={browsing() === !!i}
                disabled={i === 1 && m.studyLocked()}
                onPress={() => i ? browse() : browsing() && closeHistory()}
                class={"flex-row items-center gap-1.5 px-2 h-10 rounded-lg " +
                  (browsing() === !!i
                    ? "bg-[#f1e2d8] dark:bg-[#57382e]"
                    : "bg-[#fffefa] dark:bg-[#383631]") + feedback}
              >
                <View testID={"studyMark" + i} class={"w-1 h-4 rounded-full " +
                  (browsing() === !!i ? "bg-[#773228] dark:bg-[#ffd7c8]" : "opacity-0")} />
                <Glyph name={i ? "history" : "featherPointed"} size={15}
                  color={browsing() === !!i ? (dark() ? "#ffd7c8" : "#773228") : (dark() ? "#eee7db" : "#494137")} />
                <Text class={browsing() === !!i
                  ? "text-sm font-bold text-[#773228] dark:text-[#ffd7c8]"
                  : "text-sm text-[#494137] dark:text-[#eee7db]"}>{name}</Text>
              </Button>
            ))}
          </View>
        ) : null}
      </View>
      <View class={compact() ? "gap-3" : "flex-1 gap-3"}>
        {m.pendingImport() && session.status() !== "已保存" ? (
          <Text class={ink}>
            《{m.pendingImport()!.name}》#{m.pendingImport()!.localBookId}
            {session.failed()
              ? " · 项目仍在当前窗口，尚未完成双份保存，请重试保存。"
              : " · 正在保存，请保留当前窗口。"}
          </Text>
        ) : null}
        <View style={{ display: browsing() ? "none" : undefined }}>
          {work() ? (
            <Workbench app={p.app} start={start} switchBook={browse} />
          ) : (
            <StudySource app={p.app} enter={enter} />
          )}
        </View>
        {browsing() && !p.app.remote.pending() ? (
          <StudyHistory app={p.app} enter={enter} query={query} resume={last} close={closeHistory} />
        ) : null}
      </View>
    </View>
  );
}
