import { createBookSearch } from "./bookSearch";
import { createMemoryReview } from "./memoryReview";
import { createUpdates } from "./updates";
import { createToasts } from "./toasts";
import { createChapterSnapshots } from "./chapterSnapshots";
import { createQuickNote } from "./quickNote";
import { createWritingScreen } from "./writingScreen";
import { createCompletionSettings } from "./completionSettings";
import { createContinuation } from "./continuation";
import { createCustomSkin } from "./customSkin";
import { createNaming } from "./naming";
import { createImageModels } from "./imageModels";
import { createArtist } from "./artist";
import { createEntityHighlights } from "./entityHighlights";
import { createFindReplace } from "./findReplace";
import { createMiaobi } from "./miaobi";
import { createInspirationPanel } from "./inspirationPanel";
import { createTimeline } from "./timeline";
import { createWeixinSession } from "./weixinSession";
import { createRemote } from "./remote";
import { createRecords } from "./records";
import { createPromptFiles } from "./promptFiles";
import { createSparks } from "./sparks";
import { createCopilot } from "./copilot";
import { createPlans } from "./plans";
import { createPalette } from "./palette";
import { createModels } from "./models";
import { createModelProfiles } from "./modelProfiles";
import { createIncremental } from "./incremental";
import { createCover } from "./cover";
import { createClosing } from "./closing";
import { createPanes } from "./panes";
import { createStudio } from "./studio";
import { createFonts } from "./fonts";
import { createChallenge } from "./challenge";
import { createCache } from "./cache";
import { createReading } from "./reading";
import { createRelations } from "./relations";
import { createPaper } from "./paper";
import { createQueue } from "./queue";
import { createWorkflow } from "./workflow";
import { createAppearance } from "./appearance";
import { createSuggestion } from "./suggestion";
import { createCards } from "./cards";
import { createWritingLore } from "./writingLore";
import { createWordLibrary } from "./wordLibrary";
import { createReferenceTrees } from "./referenceTree";
import { createWritingPanels } from "./writingPanels";
import { createOrder } from "./order";
import { createManuscript } from "./manuscript";
import type { Services } from "./ports";
import type { Desktop } from "../persistence/ports";
import { createDesk } from "./desk";
import { createCatalog } from "./catalog";
import { createBookTransfer } from "./bookTransfer";
import { createSession } from "./session";
import { createStoryLedger } from "./storyLedger";
import { createNavigation } from "./navigation";
import { createRewriteReview, type BeginRewrite } from "./rewriteReview";
import { createInlineRewrite } from "./inlineRewrite";
import { createAssistant } from "./assistant";
import { createRankingTools } from "./rankingTools";
import { createRankReport } from "./rankReport";
import { createCharts } from "./charts";
import { createExchange } from "./exchange";
import { createWritingPlan } from "./writingPlan";
import { backupDisk } from "../persistence/backupDisk";
import { createBackups } from "./backups";
export function createApplication(
  disk: Desktop,
  ports: Services,
  layout: "portable" | "desktop" = "portable",
) {
  const toast = createToasts();
  disk = { ...disk, audioWarning: text => toast.show("voiceRelease", text, "warning") };
  const { diagnostic, restore, ...remote } = createRemote(disk.credentials,
    message => toast.show("modelCredentials", message, "warning"));
  const session = createSession(disk, restore);
  const promptFiles = createPromptFiles(session, disk);
  session.bindPromptFiles(promptFiles);
  const records = createRecords(disk, session, ports);
  const profiles = createModelProfiles(
    disk,
    records.services,
    remote.authorize,
    diagnostic,
    remote.catalog,
  );
  const services = profiles.services;
  const win = disk.window();
  const navigation = createNavigation(session);
  const archives = backupDisk(disk);
  const snapshots = createChapterSnapshots(session, archives);
  const backups = createBackups(session, navigation, archives, snapshots);
  const assistant = createAssistant(session, navigation, services.runLocal);
  const imageModels = createImageModels(disk, services, remote.catalog);
  remote.catalog.bind((source) =>
    remote.remembered().includes(source) &&
    (profiles.list().some((r) => r.code === source && r.enabled) ||
      imageModels.list().some((r) => r.code === source && r.enabled)),
  );
  const models = createModels(
    disk,
    services.models,
    assistant,
    profiles,
    imageModels,
  );
  const queue = createQueue(
    session,
    services.runLocal,
    models.scenes.writer.resolve,
  );
  const workflow = createWorkflow(
    session,
    services,
    () =>
      models.scenes.plan.chosen() ||
      models.scenes.writer.chosen() ||
      models.slots.manual(),
    profiles.enabled,
    () => queue.busy() || queue.planning(),
    models.scenes.background.resolve,
    models.scenes.agent_critic.chosen,
  );
  session.bindWritingAccess(workflow);
  const cards = createCards(session, navigation, assistant);
  const charts = createCharts(
    disk,
    services.qimao,
    services.fanqie,
    services.qidian,
  );
  const studio = createStudio(
    session,
    disk,
    services.runLocal,
    (task, index) =>
      index ? models.scenes.agent_indexer.resolve() : task === "写作对话"
        ? models.scenes.chat.resolve()
        : models.scenes.analysis.resolve(),
    services.toolChat,
    createRankingTools(disk, services, charts),
    services.cover,
    models.scenes.agent_writer.resolve,
  );
  studio.breakdown.resumeOnLoad(models.slots.ready);
  const miaobi = createMiaobi(
    session,
    assistant.selection,
    services.streamLocal,
    () => models.slots.resolve("text_assist"),
    (code) =>
      profiles.enabled(code) &&
      (code === models.slots.resolve("text_assist") || !!profiles.find(code)),
  );
  const skin = createCustomSkin(session, disk);
  const paper = createPaper(session, disk, navigation, skin.image);
  const fonts = createFonts(disk);
  const reading = createReading(session, disk, navigation, services.synthesize);
  const exchange = createExchange(session, navigation, disk, paper.position, fonts, promptFiles, skin, reading, models.slots, remote.clear, records, charts.transfer);
  const completion = createCompletionSettings(
    disk.storage,
    models,
    session,
    navigation,
  );
  const sparks = createSparks(session, disk, services.runLocal, assistant.model,
    (): boolean => closing.busy() || !!closing.warning());
  const closing = createClosing(
    session,
    () => {
      continuation.stop();
      miaobi.stop();
      workflow.interrupt();
      studio.tasks.interrupt();
      studio.breakdown.interrupt();
      studio.agent.release();
    },
    async () => {
      await studio.breakdown.drainQueue();
      await completion.drain();
      await paper.position.drain();
      await reading.drain();
      await promptFiles.drain();
      await sparks.drain();
    },
    snapshots.supported ? snapshots.exit : undefined,
    disk.restart,
    studio.breakdown.resumeAfterCancelledClose,
    sparks.media.recording.prepareExit,
    sparks.exitDraft,
  );
  const desk = createDesk(session, navigation);
  const appearance = createAppearance(session, disk, services.sound);
  const palette = createPalette(session,layout);
  const suggestion = createSuggestion(
    session,
    navigation,
    assistant,
    services.streamLocal,
  );
  const wordLibrary = createWordLibrary(session, assistant.selection);
  const completionBlocked = () =>
    !session.ready() ||
    navigation.shelf() ||
    navigation.panel() ||
    navigation.richVisible() ||
    !!navigation.section() ||
    navigation.drawer() ||
    palette.visible() ||
    closing.composing() ||
    workflow.actionLocked() ||
    workflow.inWorkflow() ||
    wordLibrary.visible() ||
    closing.busy() ||
    !!closing.warning() ||
    suggestion.running() ||
    suggestion.valid() ||
    !!rewriteReview.active();
  const continuation = createContinuation(
    session,
    assistant.selection,
    services.streamLocal,
    () => copilot.chapterModel() || completion.selected(),
    completionBlocked,
    () => copilot.cancel(),
  );
  const copilot = createCopilot(
    session,
    navigation,
    assistant.model,
    () => completionBlocked() || continuation.busy() || !!remote.pending(),
    services.streamLocal,
    completion,
    continuation.accept,
    profiles.enabled,
  );
  const relations = createRelations(
    session,
    cards,
    services.runLocal,
    models.scenes.analysis.resolve,
  );
  const writingPanels = createWritingPanels(
    disk,
    session,
    navigation,
    relations.stories,
    closing.flush,
    () => !!remote.pending(),
  );
  const writingPlan = createWritingPlan(
    session,
    navigation,
    disk.storage,
    backups,
  );
  const manuscript = createManuscript(
    session,
    navigation,
    () => {
      if (!reading.playing()) services.sound.play();
    },
    closing,
    writingPlan.typed,
  );
  const artist = createArtist(
    session,
    disk,
    services,
    imageModels,
    remote.authorize,
  );
  const rewriteReview = createRewriteReview(
    session,
    navigation,
    assistant.selection,
  );
  const catalog = createCatalog(session, disk, services);
  return {
    toast,
    updates: createUpdates(
      disk, session, closing, toast,
      () => !!remote.pending() || studio.busy() || !!studio.breakdown.active().length ||
        workflow.busy() || queue.busy() || !!studio.question().trim() || catalog.form.active(),
      services.release,
    ),
    layout,
    session,
    naming: createNaming(
      session,
      navigation,
      closing,
      manuscript,
      models,
      services.runLocal,
      assistant.model,
    ),
    imageModels,
    artist,
    upstreamRelease: services.release,
    weixin: createWeixinSession(
      session,
      services.weixin,
      services.runLocal,
      () => models.slots.resolve("weixin"),
    ),
    promptFiles,
    records,
    storyLedger: createStoryLedger(
      session,
      services.runLocal,
      models.scenes.agent_indexer.resolve,
    ),
    remote,
    palette,
    copilot,
    completion,
    continuation,
    suggestion,
    rewriteReview,
    inlineRewrite: (begin: BeginRewrite) =>
      createInlineRewrite(
        session,
        assistant,
        services.streamLocal,
        models.scenes.text.resolve,
        rewriteReview.show,
        begin,
      ),
    bookSearch: createBookSearch(session,disk,ports.searchBooks),
    memoryReview: createMemoryReview(session, () => studio.busy() || !!studio.preview() ||
      !!studio.agent.preview() || workflow.busy() || queue.busy() || !!remote.pending() || closing.busy()),
    sparks,
    workflow,
    plans: createPlans(
      session,
      navigation,
      services.runLocal,
      models.scenes.plan.resolve,
      workflow,
    ),
    models,
    cover: createCover(
      session,
      disk,
      services,
      assistant.model,
      imageModels,
      artist.rememberCover,
    ),
    closing,
    leave: async () => {
      const allowed = closing.confirmLeave();
      if (!allowed) return;
      // A failed ownership check keeps the file. Never block an explicit exit.
      await sparks.abandon(allowed).catch(() => {});
      if (allowed()) win.close();
    },
    panes: createPanes(disk, session, navigation),
    studio,
    fonts,
    cache: createCache(disk),
    challenge: createChallenge(session, navigation, services.sound.challenge),
    reading,
    entities: createEntityHighlights(session),
    paper,
    skin,
    order: createOrder(
      session,
      closing.composing,
      disk.storage,
      services.runLocal,
    ),
    catalog,
    bookTransfer: createBookTransfer(session, disk),
    navigation,
    exchange,
    backups,
    writingPlan,
    incremental: createIncremental(
      archives,
      session,
      navigation,
      backups.folders.path,
      snapshots,
    ),
    assistant,
    queue,
    charts,
    openRankReport: () =>
      createRankReport(charts, session, models.slots, services.runLocal),
    cards,
    writingLore: createWritingLore(
      session,
      services.runLocal,
      models.scenes.legacyChat.resolve,
    ),
    wordLibrary,
    inspirationPanel: createInspirationPanel(
      session,
      navigation,
      assistant,
      services.runLocal,
      models.scenes.writer.resolve,
    ),
    miaobi,
    timeline: createTimeline(
      session,
      assistant.selection,
      services.runLocal,
      models.scenes.analysis.resolve,
    ),
    referenceTrees: createReferenceTrees(
      session,
      services.runLocal,
      models.scenes.writer.resolve,
      disk,
    ),
    relations,
    writingPanels,
    appearance,
    toggleSound: appearance.toggleSound,
    desk,
    quickNote: createQuickNote(session),
    contentWidth: () => win.contentWidth?.(),
    screen: createWritingScreen(win, navigation.shelf, desk.focus),
    manuscript,
    find: createFindReplace(
      session,
      navigation,
      manuscript,
      closing,
      assistant.selection,
      () => suggestion.running() || !!remote.pending(),
    ),
  };
}
export type ApplicationState = ReturnType<typeof createApplication>;
