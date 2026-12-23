import { MiaobiConfirm } from "../overlays/MiaobiHistory";
import { ChallengeStage } from "./ChallengeLayer";
import { DeskNotice } from "./DeskNotice";
import { WritingPlan } from "./WritingPlan";
import { SettingsCenter } from "../overlays/SettingsCenter";
import { ImageModels } from "../overlays/ImageModels";
import { Artist } from "../overlays/Artist";
import { Naming } from "../overlays/Naming";
import { EntityHover } from "../overlays/EntityHover";
import { FindReplace } from "../overlays/FindReplace";
import { History } from "./History";
import { WordLibraryPicker } from "../overlays/WordLibraryPicker";
import { RequestReview } from "../overlays/RequestReview";
import { SpeechReview } from "../overlays/SpeechReview";
import wenkai from "../../assets/desk/LXGWWenKai-Regular.ttf";
import { RescueCopy } from "../overlays/RescueCopy";
import { installPet } from "./PetAssets";
import { bindShortcuts } from "../state/commands";
import { Palette, SearchLayer } from "../overlays/Palette";
import { Recovery } from "../overlays/Recovery";
import type { ApplicationState } from "../state/application";
import { View, Text, windowSize, signal, computed, effect } from "nsh";
import { Action } from "../ui/Action";
import { chapterWords as displayed } from "../core/wordCount";
import {
  EditingToolbar,
  Toolbar,
  expandedDesk,
  type WritingMenu,
} from "./Toolbar";
import { WritingMenuPanel } from "./WritingMenu";
import { WritingPanel } from "../overlays/WritingPanel";
import { WritingRail } from "./WritingRail";
import { createWorkflowRail } from "../overlays/WorkflowView";
import {
  WorkflowDrawer,
  WorkflowRibbon,
  WorkflowSideRail,
  WorkflowStatus,
} from "../overlays/WorkflowRail";
import { StatusBar } from "./StatusBar";
import { Backdrop, colors } from "./Skin";
import { Shelf, homeDetail } from "./Shelf";
import { FeaturePage } from "../overlays/FeaturePage";
import { Directory, directoryWidth } from "./Directory";
import { Editor } from "./Editor";
import { Typeset } from "./Typeset";
import { createFormatSelection } from "./SelectionTools";
import { Tools } from "../overlays/Tools";
export function Workspace(p: { app: ApplicationState }) {
  const session = p.app.session;
  p.app.fonts.builtin.set(wenkai);
  // Never mount editor shortcuts against a provisional book. A folder
  // append locks an already loaded library behind its modal during commit.
  // Keep its preview, selections and settings draft mounted across that lock.
  const loaded = computed(
    () =>
      session.ready() ||
      p.app.exchange.folderRestore.restoring() ||
      p.app.exchange.restoringArchive(),
  );
  return (
    <View class="flex-1 bg-[#fcfbf7] dark:bg-[#122526]">
      {loaded() ? <Unlocked app={p.app} /> : <Recovery app={p.app} />}
    </View>
  );
}
function Unlocked(p: { app: ApplicationState }) {
  const { focus } = p.app.desk;
  const words = (item: ReturnType<typeof p.app.session.c>) =>
    displayed(item, p.app.desk.prefs());
  const nav = p.app.navigation;
  const formatting = createFormatSelection(p.app);
  const menu = signal<WritingMenu>("");
  const planNotice = signal(false);
  effect(() => {
    if (!p.app.quickNote.message()) return;
    const timer = setTimeout(() => p.app.quickNote.message.set(""), 2400);
    return () => clearTimeout(timer);
  });
  bindShortcuts(p.app);
  installPet(p.app);
  const { ready, failed, status, b, c, edit, hasFiles } = p.app.session;
  const { richVisible, panel, shelf, wide, visible } = p.app.navigation;
  const chapterWords = computed(() => words(c()));
  const totalWords = computed(() =>
    b().chapters.reduce((n, x) => n + words(x), 0),
  );
  const wordLabel = computed(
    () => "本章 " + chapterWords() + " 字 · 全书 " + totalWords() + " 字",
  );
  // Keep the active tool mounted when a resize leaves the rail visible.
  const rail = computed(
    () =>
      expandedDesk() &&
      !focus() &&
      !richVisible() &&
      !panel() &&
      (wide() || !visible()),
  );
  const centeredDraft = () =>
    expandedDesk() &&
    (!nav.section() || nav.section() === "历史") &&
    !richVisible() &&
    !panel();
  const editorWidth = () =>
    windowSize().width - (!focus() && visible() ? directoryWidth(p.app) : 0);
  const flow = createWorkflowRail(p.app, rail, editorWidth);
  const challenge = p.app.challenge;
  challenge.mount(
    () =>
      flow.mode() ||
      p.app.workflow.busy() ||
      p.app.queue.busy() ||
      p.app.closing.busy() ||
      !!p.app.closing.warning() ||
      !!p.app.remote.pending() ||
      !!p.app.reading.cloud.pending(),
  );
  effect(() => {
    if (flow.mode() && p.app.naming.visible()) p.app.naming.close();
  });
  const sideWidth = computed(() =>
    rail() && !flow.mode() && p.app.writingPanels.active()
      ? Math.min(
          p.app.writingPanels.width(),
          Math.max(360, editorWidth() - 48 - 342),
        )
      : 0,
  );
  const hasSidePanel = computed(() => sideWidth() > 0);
  const pageWidth = () => {
    const available =
      editorWidth() - sideWidth() - flow.dockWidth() - (rail() ? 48 : 0);
    // The source uses 80 px margins, a 12 px scrollbar gutter and a
    // percentage of the remaining box. Leave utility panels their full width.
    if (centeredDraft()) {
      const margin = windowSize().width <= 900 || flow.docked() ? 64 : 160;
      return Math.max(
        220,
        Math.round(
          ((available - margin - 12) * p.app.desk.prefs().contentWidth) / 100,
        ),
      );
    }
    return Math.min(
      ["参考", "历史", "手机预览", "模型草稿"].includes(nav.section()) && wide()
        ? 1120
        : 750,
      available - 48,
    );
  };
  effect(() => {
    if (
      !rail() ||
      shelf() ||
      p.app.palette.visible() ||
      p.app.closing.warning()
    )
      menu.set("");
  });
  return (
    <ChallengeStage app={p.app}>
      {!shelf() ? <Backdrop app={p.app} /> : null}
      {p.app.closing.warning() ? (
        <View class="gap-2 bg-[#fff2cc] p-2">
          <Text class="text-[#854216]">{p.app.closing.warning()}</Text>
          {hasFiles ? (
            <View>
              <Action label="另存应急备份" run={p.app.exchange.rescue} />
              <Text class="text-[#854216]">
                {p.app.exchange.rescueStatus()}
              </Text>
            </View>
          ) : null}
          <RescueCopy
            label="展开当前全库 JSON"
            raw={() => JSON.stringify(p.app.session.data())}
          />
          <View class="flex-row gap-2">
            <Action label="继续编辑" run={p.app.closing.cancel} />
            {p.app.closing.canLeave() ? (
              <Action label="确认仍要关闭" run={p.app.leave} />
            ) : null}
          </View>
        </View>
      ) : null}
      {shelf() ? null : focus() ? (
        <Action
          label="退出专注"
          run={() => {
            focus.set(false);
          }}
        />
      ) : (
        <Toolbar
          app={p.app}
          flow={flow}
          menu={menu}
          words={wordLabel()}
          chapterWords={chapterWords()}
          totalWords={totalWords()}
        />
      )}
      {flow.eligible() && !focus() && !expandedDesk() ? (
        <WorkflowRibbon flow={flow} />
      ) : null}
      {shelf() && !failed() && status().length > 6 ? (
        <Text class="px-4 py-1 text-xs text-[#756e62] dark:text-[#c8d6d3]">
          {status()}
        </Text>
      ) : null}
      {!hasFiles && failed() && ready() ? (
        <Text class="bg-[#a42f23] p-2 text-white">
          无文件目录，主库和副本共用 5 MB。请通过工具导出
          JSON，退出前复制到安全位置。
        </Text>
      ) : null}
      {failed() ? (
        <View class="flex-row">
          <Text class="bg-[#a42f23] p-2 text-white font-bold">{status()}</Text>
          {ready() ? (
            <Action
              label="重试保存"
              run={() => {
                p.app.closing.cancel();
                if (!p.app.session.repo.retrySingle()) edit(() => {});
              }}
            />
          ) : null}
        </View>
      ) : null}
      {shelf() ? (
        <Shelf app={p.app} />
      ) : (
        <View class="flex-1 flex-row">
          {!focus() ? (
            <Directory app={p.app} workflowMode={flow.mode()} />
          ) : null}
          <View class={!focus() && visible() && !wide() ? "hidden" : "flex-1"}>
            {!focus() && expandedDesk() ? (
              <EditingToolbar
                app={p.app}
                menu={menu}
                flow={flow}
                sideWidth={sideWidth}
              />
            ) : null}
            <View
              class="flex-1"
              testID="manuscriptSheet"
              style={{
                backgroundColor: panel() ? "transparent" : colors(p.app).editor,
                backdropFilter:
                  !panel() && colors(p.app).editor !== "transparent"
                    ? "blur(10px)"
                    : undefined,
              }}
            >
              <View
                class="flex-1"
                style={{
                  paddingVertical: centeredDraft() ? 0 : 16,
                  width: centeredDraft() ? "100%" : pageWidth(),
                  alignSelf: "center",
                }}
              >
                {richVisible() ? (
                  <Typeset app={p.app} formatting={formatting} />
                ) : panel() ? (
                  nav.section() ? (
                    <FeaturePage app={p.app} />
                  ) : (
                    <Tools app={p.app} />
                  )
                ) : (
                  <Editor
                    pageWidth={pageWidth}
                    app={p.app}
                    formatting={formatting}
                    ordinary={() => rail() && !flow.mode() && !nav.section()}
                  />
                )}
              </View>
            </View>
            {flow.mode() && centeredDraft() && !focus() ? (
              <WorkflowStatus flow={flow} words={chapterWords()} />
            ) : (
              <StatusBar
                sideWidth={sideWidth}
                app={p.app}
                menu={menu}
                words={wordLabel()}
                chapterWords={chapterWords()}
              />
            )}
          </View>
          {rail() ? (
            flow.mode() ? (
              flow.visible() && !flow.docked() ? (
                <View class="w-12" />
              ) : (
                <WorkflowSideRail flow={flow} />
              )
            ) : (
              <View class="flex-row">
                {hasSidePanel() ? (
                  <WritingPanel app={p.app} width={sideWidth()} />
                ) : null}
                <WritingRail app={p.app} />
              </View>
            )
          ) : null}
        </View>
      )}
      {!shelf() &&
      !flow.mode() &&
      !richVisible() &&
      !panel() &&
      expandedDesk() &&
      (wide() || !visible()) &&
      p.app.writingPlan.visible() ? (
        <WritingPlan app={p.app} onNotice={planNotice.set} />
      ) : null}
      {p.app.entities.hover() &&
      !menu() &&
      !nav.section() &&
      !panel() &&
      !shelf() &&
      !p.app.remote.pending() ? (
        <EntityHover app={p.app} />
      ) : null}
      {p.app.find.visible() ? <FindReplace app={p.app} /> : null}
      {sideWidth() && p.app.miaobi.removal() ? (
        <MiaobiConfirm app={p.app} />
      ) : null}
      {menu() ? <WritingMenuPanel app={p.app} menu={menu} /> : null}
      {flow.visible() && !flow.docked() ? <WorkflowDrawer flow={flow} /> : null}
      {!shelf() && !nav.panel() && !nav.richVisible() ? (
        <WordLibraryPicker app={p.app} />
      ) : null}
      {nav.section() === "历史" && !shelf() && !panel() ? (
        <History app={p.app} />
      ) : null}
      {p.app.palette.stacked() ? <SearchLayer app={p.app} /> : null}
      {p.app.palette.visible() && !homeDetail(p.app) ? (
        <Palette app={p.app} />
      ) : null}
      {p.app.naming.visible() ? <Naming app={p.app} /> : null}
      {p.app.artist.visible() ? <Artist app={p.app} /> : null}
      {nav.settingsOpen() ? <SettingsCenter app={p.app} /> : null}
      {p.app.imageModels.visible() ? <ImageModels app={p.app} /> : null}
      {p.app.remote.pending() ? (
        <RequestReview review={p.app.remote.pending()!} />
      ) : null}
      {!nav.settingsOpen() && p.app.reading.cloud.pending() ? (
        <SpeechReview review={p.app.reading.cloud.pending()!} />
      ) : null}
      <View
        class="absolute top-4 left-3 right-3 items-center gap-2"
        style={{ pointerEvents: "none" }}
      >
        {!shelf() && !p.app.skin.applied() && p.app.paper.position.hint() ? (
          <DeskNotice
            app={p.app}
            testID="writingPositionHint"
            message="已回到上次编辑位置"
          />
        ) : null}
        {p.app.fonts.notice() && !shelf() ? (
          <DeskNotice
            app={p.app}
            testID="fontImportNotice"
            message={p.app.fonts.notice()}
            success
          />
        ) : null}
        {p.app.skin.applied() ? (
          <DeskNotice
            app={p.app}
            testID="customSkinNotice"
            message="自定义背景已应用"
            success
          />
        ) : null}
        {formatting.notice() && !shelf() ? (
          <DeskNotice
            app={p.app}
            testID="selectionNotice"
            message={formatting.notice()}
            warning
          />
        ) : null}
        {!shelf() && p.app.screen.warning() ? (
          <DeskNotice
            app={p.app}
            testID="screenWarning"
            message={p.app.screen.warning()}
            warning
          />
        ) : null}
        {!shelf() &&
        !nav.section() &&
        !failed() &&
        p.app.manuscript.restored() === p.app.session.c() ? (
          <DeskNotice
            app={p.app}
            testID="historyRestored"
            message="历史版本已恢复"
            success
          />
        ) : null}
        {!shelf() && p.app.miaobi.feedback() ? (
          <DeskNotice
            app={p.app}
            testID="miaobiFeedback"
            message={p.app.miaobi.feedback()}
            success={!p.app.miaobi.warning()}
            warning={p.app.miaobi.warning()}
          />
        ) : null}
        {p.app.continuation.notice() ? (
          <DeskNotice
            app={p.app}
            testID="completionNotice"
            warning
            message={p.app.continuation.notice()}
          />
        ) : null}
        {planNotice() ? (
          <DeskNotice
            app={p.app}
            testID="planUpdated"
            message="已更新写作计划"
            success
          />
        ) : null}
        {p.app.quickNote.message() ? (
          <DeskNotice
            app={p.app}
            testID="quickNoteNotice"
            message={p.app.quickNote.message()}
          />
        ) : null}
        {!shelf() && p.app.entities.notice() ? (
          <DeskNotice
            app={p.app}
            testID="entityNotice"
            message={p.app.entities.notice()}
            success
          />
        ) : null}
      </View>
    </ChallengeStage>
  );
}
