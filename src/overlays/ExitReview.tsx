import { cleanup, keymap, Scroll, signal, Text, View, windowSize, type ScrollRef } from "nsh";
import { Dialog } from "nsh/base";
import type { ApplicationState } from "../state/application";
import { Action } from "../ui/Action";
import { RescueSnapshot } from "./RescueCopy";

// No entry animation. The first focusable control must be non-destructive.
export function ExitReview(p: { app: ApplicationState }) {
  const { closing, exchange, session } = p.app;
  const snapshot = signal("");
  let details: ScrollRef | undefined;
  let revealSnapshot = false;
  const short = () => windowSize().height < 460;
  const inset = () => short() ? 10 : 16;
  function expand() {
    revealSnapshot = !snapshot();
    snapshot.set(JSON.stringify(session.data()));
  }
  // The underlying search page also binds Escape while it stays mounted.
  cleanup(keymap.bind({ escape: closing.cancel }, { when: "always", overFocused: true }));
  const description = () =>
    [closing.warning(), closing.draftWarning()].filter(Boolean).join("。");
  return (
    <Dialog
      testID="exitReview"
      role="alertdialog"
      accessibilityLabel="关闭前请确认"
      accessibilityDescription={description()}
      animation="none"
      closeOnBackdropPress={false}
      onOpenChange={e => { if (!e.open) closing.cancel(); }}
      backdropClass="bg-[#201b1766]"
      class="rounded-xl border border-[#d9b278] bg-[#fffaf0] shadow-lg"
      style={{
        marginHorizontal: "auto", marginTop: inset(), marginBottom: "auto",
        width: Math.min(520, windowSize().width - 24),
        maxHeight: windowSize().height - 2 * inset(),
        padding: short() ? 14 : 20,
        gap: short() ? 8 : 12,
      }}
    >
      {/* Only the explanation and optional snapshot may scroll. Keep the
          safe and destructive actions on separate, full-width rows. */}
      <Scroll class="shrink" testID="exitDetails" ref={r => { details = r; }}>
        <View
          class={short() ? "gap-2" : "gap-3"}
          onLayout={e => {
            if (!revealSnapshot) return;
            revealSnapshot = false;
            details?.scrollTo({ y: e.bounds.size.height, animated: false });
          }}
        >
          <Text class="text-lg font-bold text-[#502f17]">关闭前请确认</Text>
          <Text testID="exitRisk" class="text-[#854216]">{closing.warning()}</Text>
          {closing.draftWarning() ? (
            <Text testID="exitDraft" class="text-[#502f17]">{closing.draftWarning()}</Text>
          ) : null}
          {session.hasFiles && exchange.rescueStatus() ? (
            <Text class="text-[#854216]">{exchange.rescueStatus()}</Text>
          ) : null}
          {snapshot() ? <RescueSnapshot value={snapshot()} /> : null}
        </View>
      </Scroll>
      <Action label="继续编辑" tone="primary" run={closing.cancel} />
      <View class={short() ? "flex-row gap-2" : "gap-3"}>
        {session.hasFiles ? (
          <View class={short() ? "flex-1" : ""}>
            <Action label="另存应急备份" run={exchange.rescue} />
          </View>
        ) : null}
        <View class={short() ? "flex-1" : ""}>
          <Action label="展开当前全库 JSON" run={expand} />
        </View>
      </View>
      {closing.canLeave() ? (
        <Action label={closing.discardLabel()} tone="danger" run={p.app.leave} />
      ) : null}
    </Dialog>
  );
}
