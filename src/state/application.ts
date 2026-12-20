import {createSparks} from "./sparks";
import {createCopilot} from "./copilot";
import {createPlans} from "./plans";
import {createPalette} from "./palette";
import { createModels } from "./models";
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
import { createAppearance } from "./appearance";
import { createSuggestion } from "./suggestion";
import { createCards } from "./cards";
import { createOrder } from "./order";
import { createManuscript } from "./manuscript";
import type { Services } from "./ports";
import type { Desktop } from "../persistence/ports";
import { createDesk } from "./desk";
import { createCatalog } from "./catalog";
import { createSession } from "./session";
import { createNavigation } from "./navigation";
import { createAssistant } from "./assistant";
import { createCharts } from "./charts";
import { createExchange } from "./exchange";
import { createBackups } from "./backups";
export function createApplication(disk: Desktop, services: Services) {
  const session = createSession(disk);
  const win = disk.window();
  const closing = createClosing(session);
  const navigation = createNavigation(session);
  const exchange = createExchange(session, navigation, disk);
  const backups = createBackups(session, navigation, disk);
  const assistant = createAssistant(session, navigation, services.runLocal);
  const models=createModels(disk,services.models,assistant);
  const cards = createCards(session, navigation, assistant);
  const charts = createCharts(disk, services.qimao);
  const appearance = createAppearance(session, disk, services.sound);
  const palette=createPalette(session);
  const suggestion=createSuggestion(session,navigation,assistant,services.streamLocal);
  const copilot=createCopilot(session,navigation,assistant.model,
    ()=>palette.visible()||closing.composing()||!!closing.warning()||suggestion.running()||suggestion.valid(), services.streamLocal);
  return {
    session,
    palette,copilot,suggestion,
    sparks:createSparks(session,services.runLocal,assistant.model),
    plans:createPlans(session,navigation,services.runLocal,models.scenes.plan.resolve),
    models,
    cover: createCover(session, services.cover),
    closing,
    leave: () => {
      if (closing.canLeave()) win.close();
      else closing.cancel();
    },
    panes: createPanes(disk, session, navigation),
    studio: createStudio(session, disk, services.runLocal, task=>task==="写作对话"?models.scenes.chat.resolve():models.scenes.analysis.resolve(),services.toolChat),
    fonts: createFonts(disk),
    cache: createCache(disk),
    challenge: createChallenge(session, navigation),
    reading: createReading(session, disk, navigation),
    paper: createPaper(session, disk),
    order: createOrder(session),
    catalog: createCatalog(session, disk),
    navigation,
    exchange,
    backups,
    incremental: createIncremental(
      disk,
      session,
      navigation,
      backups.folders.path,
    ),
    assistant,
    queue: createQueue(session, services.runLocal, assistant.model),
    charts,
    cards,
    relations: createRelations(session, cards),
    appearance,
    toggleSound: appearance.toggleSound,
    desk: createDesk(session, navigation),
    manuscript: createManuscript(session, navigation, services.sound.play),
  };
}
export type ApplicationState = ReturnType<typeof createApplication>;
