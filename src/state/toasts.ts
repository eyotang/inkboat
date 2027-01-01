import { cleanup, effect, signal } from "nsh";

export type Toast = {
  id: string;
  message: string;
  tone?: "success" | "warning";
};

// One queue per application window. A repeated action restarts its own timer.
export function createToasts() {
  const dialog = signal(0);
  const stack: number[] = [];
  let serial = 0;
  function mountDialog() {
    const id = ++serial;
    stack.push(id);
    dialog.set(id);
    cleanup(() => {
      stack.splice(stack.indexOf(id), 1);
      dialog.set(stack.at(-1) ?? 0);
    });
    return () => dialog() === id;
  }
  const rows = signal<Toast[]>([]);
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  function dismiss(id: string) {
    if (!timers.has(id)) return;
    clearTimeout(timers.get(id));
    timers.delete(id);
    rows.update((list) => list.filter((item) => item.id !== id));
  }
  function show(id: "voiceRelease", message: string, tone?: Toast["tone"]): { dismissIfCurrent(): void } | void;
  function show(id: string, message: string, tone?: Toast["tone"]): void;
  function show(id: string, message: string, tone?: Toast["tone"]) {
    if (!message) return dismiss(id);
    clearTimeout(timers.get(id));
    const row = { id, message, tone };
    // Expiry and an asynchronous stop receipt belong to this write only.
    const dismissIfCurrent = () => {
      if (rows().includes(row)) dismiss(id);
    };
    timers.set(id, setTimeout(dismissIfCurrent, tone === "warning" ? 5000 : 3000));
    rows.update((list) => [row, ...list.filter((item) => item.id !== id)]);
    return id === "voiceRelease" ? { dismissIfCurrent } : undefined;
  }
  function bind(id: string, read: () => string, tone?: Toast["tone"]) {
    effect(() => {
      const value = read();
      if (value) show(id, value, tone);
      return () => dismiss(id);
    });
  }
  cleanup(() => {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
  });
  return { rows, show, dismiss, bind, dialog, mountDialog };
}
