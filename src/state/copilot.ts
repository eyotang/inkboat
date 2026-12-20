import { signal, cleanup, effect, computed } from "nsh";
import { activeFormat, snapshot, write } from "../core/library";
import {
  suffix,
  changed,
  prompt,
  placement,
  type Point,
} from "../core/copilot";
import type { Run } from "../core/writing";
import type { Session } from "./session";
import type { Navigation } from "./navigation";
import type { Services } from "./ports";
export function createCopilot(
  session: Session,
  nav: Navigation,
  model: () => string,
  blocked: () => boolean,
  stream: Services["streamLocal"],
) {
  const { b, c, ready, edit, failed } = session;
  type Binding = {
    owner: ReturnType<typeof b>;
    chapter: ReturnType<typeof c>;
    model: string;
  };
  const binding = signal<Binding | null>(null),
    message = signal("");
  const frame = signal({ width: 0, height: 0 }),
    point = signal<Point | null>(null);
  const proposal = signal<{ body: string; run: Run } | null>(null);
  let timer: number | undefined, request: AbortController | undefined;
  let focused = false,
    pos = -1,
    version = 0,
    last = "",
    next = 0;
  const enabled = computed<boolean>(() => !!binding());
  const plain = () => !c().rich && !activeFormat(c());
  const valid = (scope: Binding) =>
    scope === binding() &&
    ready() &&
    !failed() &&
    scope.owner === b() &&
    scope.chapter === c() &&
    plain() &&
    model() === scope.model &&
    !nav.shelf();
  const eligible = (scope: Binding, body: string) =>
    valid(scope) &&
    !blocked() &&
    !nav.section() &&
    !nav.drawer() &&
    !nav.panel() &&
    !nav.richVisible() &&
    focused &&
    body === c().body &&
    pos === body.length;
  function cancel() {
    ++version;
    clearTimeout(timer);
    request?.abort();
    request = undefined;
    proposal.set(null);
    message.set("");
  }
  function disable() {
    cancel();
    binding.set(null);
    last = "";
    pos = -1;
    point.set(null);
  }
  function toggle() {
    if (binding()) {
      disable();
      return;
    }
    if (
      !ready() ||
      failed() ||
      !model().trim() ||
      model().trim() === "[v1]" ||
      /cloud|[\r\n]/i.test(model())
    ) {
      message.set("请先选择本地模型");
      return;
    }
    if (!plain() || nav.richVisible()) {
      message.set("行内续写仅支持普通正文");
      return;
    }
    nav.enter();
    binding.set({ owner: b(), chapter: c(), model: model() });
  }
  effect(() => {
    const scope = binding();
    if (!scope) return;
    if (!valid(scope)) {
      disable();
      return;
    }
    if (
      blocked() ||
      nav.section() ||
      nav.drawer() ||
      nav.panel() ||
      nav.richVisible()
    )
      cancel();
  });
  cleanup(disable);
  function selection(start: number, end: number) {
    pos = start === end ? start : -1;
    if (binding() && pos !== c().body.length) cancel();
  }
  function schedule() {
    const scope = binding();
    if (!scope) return;
    cancel();
    const body = c().body,
      tail = suffix(body),
      norm = tail.replace(/\s+/g, " ").trim();
    if (!changed(last, norm) || !focused) return;
    const revision = version;
    const current = () => revision === version && eligible(scope, body);
    timer = setTimeout(
      async () => {
        if (!current()) return;
        const control = new AbortController();
        request = control;
        const timeout = setTimeout(() => control.abort(), 30000);
        last = norm;
        next = Date.now() + 8000;
        message.set("正在续写");
        try {
          const run = await stream(
            scope.model,
            prompt(tail),
            () => {},
            control.signal,
          );
          if (!current()) return;
          if (control.signal.aborted) throw Error();
          message.set("");
          proposal.set({ body, run });
        } catch {
          if (current()) message.set("续写未完成");
        } finally {
          clearTimeout(timeout);
          if (request === control) request = undefined;
        }
      },
      Math.max(1350, next - Date.now()),
    );
  }
  const ghost = computed(() => {
    const scope = binding(),
      at = point(),
      result = proposal();
    if (!scope || !result || !at || !eligible(scope, result.body)) return;
    const prefs = session.data().preferences;
    return placement(
      at,
      frame(),
      Math.max(
        prefs.fontSize * (prefs.scale || 1),
        (at.height * prefs.fontSize) / prefs.lineHeight,
      ),
      result.run.output,
      prefs.lineHeight * (prefs.scale || 1),
    );
  });
  function accept() {
    const scope = binding(),
      suggestion = proposal(),
      view = ghost();
    if (!scope || !suggestion || !view || !eligible(scope, suggestion.body))
      return;
    const joined = suggestion.body + view.text;
    cancel();
    edit(() => {
      snapshot(scope.chapter);
      write(scope.chapter, joined, new Date(), true);
      scope.owner.runs.unshift({
        ...suggestion.run,
        output: view.text,
        applied: true,
      });
    });
    return joined.length;
  }
  return {
    frame,
    point,
    selection,
    schedule,
    enabled,
    ghost,
    accept,
    cancel,
    message,
    toggle,
    focus: (value: boolean) => {
      focused = value;
      if (!value) cancel();
    },
  };
}
