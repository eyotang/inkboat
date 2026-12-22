import { Text, View, signal, windowSize } from "nsh";
import { Dialog } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { WritingLore } from "./WritingLore";
import { heading } from "./WorkflowView";

// The compact toolbar opens the reference cards directly, without a rail.
export function CharacterCanvasDialog(p: { app: ApplicationState }) {
  const open = signal(false);
  const { app } = p;
  function show() {
    if (!app.closing.flush()) return;
    const s = app.writingLore.editor("角色", false),
      c = app.cards.active();
    if (c) s.pick(c);
    s.graph.set(true);
    open.set(true);
  }
  function close() {
    if (app.closing.flush()) open.set(false);
  }
  return (
    <>
      <Action
        compact
        testID="legacyActorCanvas"
        label="打开自由画布"
        run={show}
      />
      {open() ? (
        <Dialog
          open
          onOpenChange={(e) => {
            if (!e.open) close();
          }}
          class="m-auto rounded-lg bg-[#faf8f3] dark:bg-[#282722]"
          backdropClass="bg-[#15110e55]"
          style={{
            width: windowSize().width - 28,
            height: windowSize().height - 28,
          }}
        >
          <View class="flex-row items-center p-2 gap-2">
            <Text class={heading + " flex-1"}>角色</Text>
            <Action
              compact
              testID="actor-return"
              label="返回角色卡"
              run={close}
            />
          </View>
          <WritingLore app={app} mode="side" kind="角色" />
        </Dialog>
      ) : null}
    </>
  );
}
