type Target = { body: string };
export function inputTracker() {
  let pending: {
    chapter: Target;
    before: string;
    pasted?: string;
  } | undefined;
  function current(chapter: Target) {
    return pending?.chapter === chapter && pending.before === chapter.body
      ? pending
      : undefined;
  }
  function reset() {
    pending = undefined;
  }
  return {
    reset,
    paste(chapter: Target, text: string) {
      if (text) pending = { chapter, before: chapter.body, pasted: text };
    },
    key(chapter: Target, text: string) {
      // AppKit also emits a key event for the text that Paste inserts.
      // Only ignore that echo within the same pending change.
      const paste = current(chapter)?.pasted;
      if (paste) {
        const normalized = paste.replace(/\r\n?/g, "\n");
        if (normalized === text.replace(/\r\n?/g, "\n") ||
            (normalized === "\n" && text === "Enter")) return;
      }
      pending = { chapter, before: chapter.body };
    },
    take(chapter: Target) {
      const event = current(chapter);
      reset();
      return event ? (event.pasted ? "paste" : "key") : undefined;
    },
  };
}
