// NSH's headless secondary windows expose no pointer actions. Simulate an edit
// from the other window after the author's first change in the real form.
import { effect, mount, untracked } from "nsh";
import { Window } from "nsh/desktop";
import { desktop } from "../src/platform/desktop";
import { createSound } from "../src/platform/sound";
import { networkServices } from "../src/services/network";
import { createApplication } from "../src/state/application";
import { Workspace } from "../src/workspace/Workspace";
function Harness() {
  const app = createApplication(desktop, {
    sound: createSound(),
    ...networkServices(),
  });
  void app.session.load();
  let changed = false;
  effect(() => {
    const target = app.timeline.removing();
    if (changed || (!target && !app.timeline.touched())) return;
    changed = true;
    untracked(() => {
      const card = target ?? app.timeline.draft()?.card;
      if (!target && card?.title === "窗口关闭") {
        queueMicrotask(() => app.writingPanels.close());
        return;
      }
      app.session.edit(() => {
        if (card) card.content = "另一窗口编辑";
        else app.session.b().index = 0;
      });
    });
  });
  return <Workspace app={app} />;
}
mount(() => <Window id="main">{Harness}</Window>);
