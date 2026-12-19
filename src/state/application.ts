import {createRelations} from "./relations";
import {createPaper} from "./paper";
import {createQueue} from "./queue";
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
  const navigation = createNavigation(session);
  const exchange = createExchange(session, navigation, disk);
  const backups = createBackups(session, navigation, disk);
  const assistant = createAssistant(session, navigation, services.runLocal);
  const cards=createCards(session,navigation,assistant);
  const charts = createCharts(disk, services.qimao);
  const appearance = createAppearance(session, disk, services.sound);
  return {
    session,
    paper:createPaper(session,disk),
    order: createOrder(session),
    catalog: createCatalog(session, disk),
    navigation,
    exchange,
    backups,
    assistant,
    queue:createQueue(session,services.runLocal,assistant.model),
    charts,
    suggestion: createSuggestion(
      session,
      navigation,
      assistant,
      services.streamLocal,
    ),
    cards,relations:createRelations(session,cards),
    appearance,
    toggleSound: appearance.toggleSound,
    desk: createDesk(session, navigation),
    manuscript: createManuscript(session, navigation, services.sound.play),
  };
}
export type ApplicationState = ReturnType<typeof createApplication>;
