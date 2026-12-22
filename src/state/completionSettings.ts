import { computed, effect, signal } from "nsh";
import type { StoragePort } from "../persistence/ports";
import type { createModels } from "./models";
import type { Session } from "./session";
import type { Navigation } from "./navigation";

// The switch belongs to this device. A choice in the popover lasts for
// one writing session and never overwrites the text_assist default.
export function createCompletionSettings(
  storage: StoragePort,
  models: ReturnType<typeof createModels>,
  session: Session,
  navigation: Navigation,
) {
  const key = "ew_ai_copilot_config";
  const enabled = signal(true),
    loaded = signal(false),
    error = signal("");
  const override = signal("");
  let writes = storage
    .getItem(key)
    .then((raw) => {
      if (!raw) return;
      const value = JSON.parse(raw);
      if (typeof value?.enabled === "boolean") enabled.set(value.enabled);
    })
    .catch(() => error.set("无法读取自动补全设置"))
    .finally(() => loaded.set(true));
  function set(value: boolean) {
    if (!loaded()) return;
    enabled.set(value);
    writes = writes
      .then(() => storage.setItem(key, JSON.stringify({ enabled: value })))
      .then(() => error.set(""))
      .catch(() => error.set("自动补全设置未保存"));
  }
  const base = computed(() => models.slots.resolve("text_assist"));
  const owner = computed(() =>
    session.ready() && !navigation.shelf() ? session.b() : null,
  );
  effect(() => {
    owner();
    override.set("");
  });
  const selected = computed(() => {
    const code = override();
    if (models.profiles.loading() || models.profiles.locked()) return "";
    if (!code) return base();
    return models.profiles.find(code)?.enabled ? code : "";
  });
  return {
    enabled,
    loaded,
    error,
    set,
    base,
    selected,
    override,
    drain: () => writes,
  };
}
