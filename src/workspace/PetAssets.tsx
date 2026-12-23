// the reference implementation 2.1.3 public/desktop-pets, original PNGs and animation sheets.
import type { ApplicationState } from "../state/application";
import { observePet } from "../state/petFeedback";
import { Companion } from "../overlays/Pet";
import cat from "../../assets/desk/pets/cat-original.png";
import catSheet from "../../assets/desk/pets/cat-sheet.png";
import fox from "../../assets/desk/pets/fox-original.png";
import foxSheet from "../../assets/desk/pets/fox-sheet.png";
import girl from "../../assets/desk/pets/girl-original.png";
import girlSheet from "../../assets/desk/pets/girl-sheet.png";
import dragon from "../../assets/desk/pets/dragon-original.png";
import dragonSheet from "../../assets/desk/pets/dragon-sheet.png";
import capybara from "../../assets/desk/pets/capybara-original.png";
import capybaraSheet from "../../assets/desk/pets/capybara-sheet.png";
import robot from "../../assets/desk/pets/robot-original.png";
import robotSheet from "../../assets/desk/pets/robot-sheet.png";
import mushroom from "../../assets/desk/pets/mushroom-original.png";
import mushroomSheet from "../../assets/desk/pets/mushroom-sheet.png";
import booksmith from "../../assets/desk/pets/booksmith-original.png";
import booksmithSheet from "../../assets/desk/pets/booksmith-sheet.png";
export function installPet(app: ApplicationState) {
  app.panes.pet.install(
    {
      cat: { portrait: cat, sheet: catSheet },
      fox: { portrait: fox, sheet: foxSheet },
      girl: { portrait: girl, sheet: girlSheet },
      dragon: { portrait: dragon, sheet: dragonSheet },
      capybara: { portrait: capybara, sheet: capybaraSheet },
      robot: { portrait: robot, sheet: robotSheet },
      mushroom: { portrait: mushroom, sheet: mushroomSheet },
      booksmith: { portrait: booksmith, sheet: booksmithSheet },
    },
    () => <Companion app={app} />,
  );
  observePet(app);
}
