import { cleanup } from "nsh";
import type { Session } from "./session";

type Destination = "editor" | "preview" | "standalone";
type Measure = {
  offset: { y: number };
  contentSize: { height: number };
  size: { height: number };
};

// Font sizes and wrapping differ. Share a fraction, never a pixel offset.
// The host can emit several wheel events before it reports an earlier scrollTo.
export function createReadingScroll({ c }: Session) {
  let chapter: ReturnType<typeof c> | undefined,
    ratio = 0;
  const listeners = new Set<{
    kind: Destination;
    follow: () => void;
  }>();
  function connect(kind: Destination, scroll: (y: number) => void) {
    let frame: number | undefined,
      height = 0,
      target = c(),
      client = 0,
      content = 0;
    const pending: number[] = [];
    function cancel() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
    }
    function go(y: number) {
      pending.push(y);
      if (pending.length > 8) pending.shift();
      scroll(y);
    }
    function follow() {
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        if (target === c() && height > 0) go(Math.round(ratio * height));
      });
    }
    const item = { kind, follow };
    // A detached window shares the draft, but has its own reading position.
    if (kind !== "standalone") listeners.add(item);
    cleanup(() => {
      listeners.delete(item);
      cancel();
    });
    function reset() {
      if (chapter !== c()) {
        chapter = c();
        ratio = 0;
      }
      if (target === c()) return;
      target = c();
      cancel();
      pending.length = 0;
      go(0);
    }
    function changed(e: Measure) {
      reset();
      const max = Math.max(0, e.contentSize.height - e.size.height),
        y = Math.max(0, Math.min(max, e.offset.y));
      const resized = max !== height;
      height = max;
      if (kind === "standalone") return max ? y / max : 0;
      // While the phone is closed, still observe the editor. Reopening can
      // keep the very same native document and emit no new scroll event.
      if (kind === "preview" && resized && max > 0 && ratio > 0 && y === 0) {
        follow();
        return ratio;
      }
      const echo = pending.findIndex((n) => Math.abs(n - y) <= 1);
      if (echo >= 0) {
        pending.splice(0, echo + 1);
        return max ? y / max : 0;
      }
      if (!max && kind === "preview") return 0;
      cancel();
      ratio = max ? y / max : 0;
      for (const other of listeners) if (other.kind !== kind) other.follow();
      return ratio;
    }
    function layout() {
      reset();
      const max = Math.max(0, content - client);
      if (client > 0 && max !== height) {
        height = max;
        // Layout changes in the writing pane (typing, search, caret restore)
        // belong to the editor. Only the phone follows those automatically.
        if (kind === "preview" && ratio > 0) follow();
      }
    }
    return {
      reset,
      changed,
      viewport: (value: number) => {
        client = value;
        layout();
      },
      content: (value: number) => {
        content = value;
        layout();
      },
    };
  }
  return { connect };
}
