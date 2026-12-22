import { skins, type Skin } from "../core/skin";
import type { ApplicationState } from "../state/application";
import { pictures } from "../ui/backgrounds";

// Both the cover and the page must use the current local file. The old
// paper field remains a fallback for libraries saved before separate skins.
export const skinImage = (
  app: ApplicationState,
  name: Skin = app.desk.prefs().skin,
) =>
  name === "自定义背景"
    ? app.skin.image() || app.desk.prefs().paper || pictures[0]
    : pictures[skins.indexOf(name)];
