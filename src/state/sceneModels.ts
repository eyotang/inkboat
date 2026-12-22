import { signal } from "nsh";
import { savePreferences, type ModelEdit } from "./modelPreference";
import type { Desktop } from "../persistence/ports";
import { canonicalModel } from "../core/modelProfiles";

export function sceneModels(
  disk: Desktop,
  current: () => string,
  valid: (s: string) => boolean,
  enabled: (s: string) => boolean,
  manual: () => string,
  retained: (code: string) => boolean,
) {
  function scene(
    name: string,
    fallback = current,
    seed?: { ready: Promise<void>; saved: () => string },
  ) {
    const key = name ? "model.local.scene." + name : "model.local.remembered";
    const saved = signal(""),
      message = signal(""),
      busy = signal(true),
      locked = signal(false);
    let before: string | null = null;
    const ready = disk.storage
      .getItem(key)
      .then(async (value) => {
        before = value ?? null;
        if (value == null && seed) {
          await seed.ready;
          saved.set(seed.saved());
        } else if (value && valid(value)) saved.set(canonicalModel(value));
        else if (value) message.set("模型配置无效");
      })
      .catch(() => {
        locked.set(true);
        message.set("读取失败");
      })
      .finally(() => busy.set(false));
    function prepare(
      clear: boolean,
      model = current(),
      restoring = false,
    ): ModelEdit | undefined {
      if (busy() || locked()) return;
      // An explicit empty planner must not restore the old chat selection on restart.
      const next = clear ? (seed ? "" : null) : canonicalModel(model);
      if (!clear && (!next || !valid(next) || (!restoring && !enabled(next)))) {
        message.set("请先选择本机模型");
        return;
      }
      return {
        key,
        before,
        next,
        busy: (value) => busy.set(value),
        lock: () => locked.set(true),
        commit: () => {
          before = next;
          saved.set(next ?? "");
          message.set(next ? "已记住" : "已清除");
        },
      };
    }
    async function save(clear: boolean, model = current()) {
      const edit = prepare(clear, model);
      if (!edit) return false;
      const error = await savePreferences(disk.storage, [edit]);
      if (error) message.set(error);
      return !error;
    }
    const chosen = () => {
      const code = saved();
      return code && !locked() && retained(code) && enabled(code) ? code : "";
    };
    const resolve = () => (locked() ? "" : chosen() || fallback());
    return {
      ready,
      saved,
      message,
      save,
      prepare,
      busy,
      locked,
      chosen,
      resolve,
    };
  }
  // Previously one choice served both the Agent and the in-editor chat.
  // Seed only the Agent's initial choice, then keep them independent.
  const legacyChat = scene("chat");
  const chat = scene("agent_planner", current, legacyChat);
  return {
    chat,
    legacyChat,
    plan: scene("plan", manual),
    analysis: scene("analysis"),
    intro: scene("intro"),
    writer: scene("writer"),
    text: scene(""),
    weixin: scene("weixin"),
    background: scene("background"),
    agent_writer: scene("agent_writer", chat.resolve),
    agent_critic: scene("agent_critic"),
    agent_indexer: scene("agent_indexer"),
  };
}
