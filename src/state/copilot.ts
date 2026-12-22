import { layoutLineHeight } from "../core/paperLayout";
import { isRemote } from "../core/providers";
import { validModel } from "../core/modelProfiles";
import { signal, cleanup, effect, computed, pixelRatio } from "nsh";
import { activeFormat } from "../core/library";
import {
  suffix,
  completionSite,
  throttled,
  changed,
  prompt,
  completionLayout,
  placement,
  type Point,
} from "../core/copilot";
import { completionCharacters } from "../core/prompts/completionCharacters";
import type { createCompletionSettings } from "./completionSettings";
import { completionPrompt, editorPrompt } from "../core/prompts/writing";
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
  settings: ReturnType<typeof createCompletionSettings>,
  commit: (at: number, run: Run) => number | undefined,
  isAvailable: (code: string) => boolean = () => true,
) {
  const { b, c, ready, failed } = session;
  type Binding = {
    owner: ReturnType<typeof b>;
    chapter: ReturnType<typeof c>;
    model: string;
    automatic?: boolean;
  };
  const binding = signal<Binding | null>(null),
    automatic = computed<Binding | null>((prev) => {
      if (!settings.loaded() || !settings.enabled() || !ready() || nav.shelf())
        return null;
      const code = settings.selected();
      if (!code || isRemote(code)) return null;
      if (
        prev &&
        prev.owner === b() &&
        prev.chapter === c() &&
        prev.model === code
      )
        return prev;
      return { owner: b(), chapter: c(), model: code, automatic: true };
    }),
    active = computed(() => binding() ?? automatic()),
    message = signal(""),
    activationError = signal("");
  // Cancelling a pending completion (e.g. on a late editor blur) must
  // leave validation feedback in the model form until its input changes.
  effect(() => {
    model();
    nav.shelf();
    nav.section();
    nav.panel();
    activationError.set("");
  });
  const frame = signal({ width: 0, height: 0 }),
    point = signal<Point | null>(null);
  const proposal = signal<{ body: string; at: number; run: Run } | null>(null);
  let timer: number | undefined, request: AbortController | undefined;
  let focused = false,
    pos = -1,
    version = 0,
    last = "",
    next = 0,
    cooldown = 0;
  const enabled = computed<boolean>(() => !!binding());
  const supported = () => !c().rich || !!activeFormat(c());
  const valid = (scope: Binding) =>
    scope === active() &&
    ready() &&
    !failed() &&
    scope.owner === b() &&
    scope.chapter === c() &&
    supported() &&
    isAvailable(scope.model) &&
    (scope.automatic || model() === scope.model) &&
    !nav.shelf();
  const eligible = (scope: Binding, body: string, at: number) =>
    valid(scope) &&
    !blocked() &&
    !nav.section() &&
    !nav.drawer() &&
    !nav.panel() &&
    !nav.richVisible() &&
    focused &&
    body === c().body &&
    pos === at &&
    completionSite(body, at);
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
  function begin(code: string) {
    if (session.access.actionLocked()) return;
    if (!ready() || failed() || !validModel(code) || isRemote(code)) {
      activationError.set("请先选择本地模型");
      return;
    }
    if (!isAvailable(code)) {
      activationError.set("模型已禁用或配置不可用");
      return;
    }
    if (!supported() || nav.richVisible()) {
      activationError.set("请返回可编辑的正文后再开启行内续写");
      return;
    }
    activationError.set("");
    cancel();
    nav.enter();
    const scope = { owner: b(), chapter: c(), model: code };
    binding.set(scope);
  }
  function toggle() {
    if (binding()) disable();
    else begin(model());
  }
  effect(() => {
    active();
    last = "";
    next = 0;
    cancel();
  });
  effect(() => {
    const scope = active();
    if (!scope) return;
    if (!valid(scope)) {
      if (scope.automatic) cancel();
      else disable();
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
    const previous = pos;
    pos = start === end ? start : -1;
    if (
      active() &&
      (!completionSite(c().body, pos) ||
        ((request || proposal()) && pos !== previous))
    )
      cancel();
  }
  function schedule(measure?: () => void) {
    const scope = active();
    if (!scope) return;
    cancel();
    if (!focused || Date.now() < cooldown) return;
    const body = c().body,
      revision = version;
    timer = setTimeout(
      async () => {
        // NSH can deliver the caret event after the input event.
        const at = pos;
        const current = () => revision === version && eligible(scope, body, at);
        if (!current() || Date.now() < cooldown) return;
        const tail = suffix(body.slice(0, at)),
          norm = tail.replace(/\s+/g, " ").trim();
        if (!changed(last, norm)) return;
        const control = new AbortController();
        request = control;
        const timeout = setTimeout(() => control.abort(), 30000);
        last = norm;
        next = Date.now() + 8000;
        message.set("正在续写");
        try {
          const chapter = scope.chapter;
          const custom = scope.automatic
            ? editorPrompt(
                session.data().promptEdits,
                tail,
                chapter,
                false,
                completionCharacters(
                  scope.owner.cards,
                  [tail, chapter.title, chapter.prosePlan?.summary].join("\n"),
                ),
              )
            : completionPrompt(session.data().promptEdits, tail);
          const run = await stream(
            scope.model,
            custom?.input ?? prompt(tail),
            () => {},
            control.signal,
            custom?.options,
          );
          if (custom) run.task = "续写";
          if (!current()) return;
          if (control.signal.aborted) throw Error();
          message.set("");
          // A native transaction can report the pre-layout caret. Read
          // the final glyph position before exposing the Tab binding.
          measure?.();
          proposal.set({ body, at, run });
        } catch (error) {
          if (current()) {
            if (throttled(error)) {
              cooldown = Date.now() + 60000;
              message.set("请求频繁，自动补全暂停一分钟");
            } else message.set("续写未完成");
          }
        } finally {
          clearTimeout(timeout);
          if (request === control) request = undefined;
        }
      },
      Math.max(1200 + Math.random() * 600, next - Date.now()),
    );
  }
  const ghost = computed(() => {
    const scope = active(),
      at = point(),
      result = proposal();
    if (!scope || !result || !at || !eligible(scope, result.body, result.at))
      return;
    const prefs = session.data().preferences;
    const leading = layoutLineHeight(prefs, pixelRatio());
    return (scope.automatic ? completionLayout : placement)(
      at,
      frame(),
      Math.max(prefs.fontSize, (at.height * prefs.fontSize) / leading),
      result.run.output,
      leading,
    );
  });
  function accept() {
    const scope = active(),
      suggestion = proposal(),
      view = ghost();
    if (
      !scope ||
      !suggestion ||
      !view ||
      !eligible(scope, suggestion.body, suggestion.at)
    )
      return;
    cancel();
    return commit(suggestion.at, {
      ...suggestion.run,
      output: view.text,
    });
  }
  return {
    frame,
    point,
    selection,
    schedule,
    enabled,
    chapterModel: () => binding()?.model,
    available: () => !!active(),
    focused: () => focused,
    ghost,
    accept,
    cancel,
    message,
    modelMessage: () => activationError() || message(),
    toggle,
    focus: (value: boolean) => {
      focused = value;
      if (!value) cancel();
    },
  };
}
