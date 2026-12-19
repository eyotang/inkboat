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
  const charts = createCharts(disk, services.qimao);
  async function toggleSound() {
    try {
      navigation.message.set(
        (await services.sound.toggle()) ? "音效开启" : "音效关闭",
      );
    } catch {
      navigation.message.set("无法加载音效");
    }
  }
  return {
    session,
    catalog: createCatalog(session, disk),
    navigation,
    exchange,
    backups,
    assistant,
    charts,
    toggleSound,
    desk: createDesk(session, navigation),
    manuscript: createManuscript(session, navigation, services.sound.play),
  };
}
export type ApplicationState = ReturnType<typeof createApplication>;
