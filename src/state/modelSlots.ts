import { cliTarget } from "../core/cliModels";
import {
  mergeModels,
  validateBank,
  privateGroups,
  type ModelBank,
} from "../core/modelBank";
import { signal, effect } from "nsh";
import type { Desktop } from "../persistence/ports";
import {
  savePreferences,
  uncertain,
  type ModelEdit,
  type ReferenceChange,
} from "./modelPreference";
import { canonicalModel, validModel } from "../core/modelProfiles";
import type { createModelProfiles } from "./modelProfiles";
import type { createImageModels } from "./imageModels";
import type { createAssistant } from "./assistant";
import type { sceneModels } from "./sceneModels";

type Scene = ReturnType<typeof sceneModels>["text"];
type Models = ReturnType<typeof createModelProfiles>;
type Images = ReturnType<typeof createImageModels>;
type Kind = "text" | "image";

export function modelSlots(
  disk: Desktop,
  scenes: ReturnType<typeof sceneModels>,
  profiles: Models,
  images: Images,
  current: ReturnType<typeof createAssistant>["model"],
) {
  const groups = new Map<string, Scene>([
    ["text_assist", scenes.text],
    ["workflow_book", scenes.plan],
    ["agent_planner", scenes.chat],
    ["agent_writer", scenes.agent_writer],
    ["agent_critic", scenes.agent_critic],
    ["agent_indexer", scenes.agent_indexer],
    ["weixin", scenes.weixin],
    ["background", scenes.background],
  ]);
  const pending = signal(true),
    message = signal("");
  const all = Object.values(scenes);
  const busy = () =>
    pending() ||
    profiles.saving() ||
    all.some((s) => s.busy()) ||
    images.saving();
  const saved = (group: string) =>
    group === "image_generation"
      ? images.selected()
      : (groups.get(group)?.saved() ?? "");
  const first = () => profiles.list().find((p) => p.enabled)?.code ?? "";
  function resolve(group: string): string {
    if (group === "image_generation") return images.resolve();
    const scene = groups.get(group);
    if (!scene || scene.locked() || profiles.locked()) return "";
    const code = scene.chosen();
    if (code) return code;
    if (group === "workflow_book") return "";
    if (group === "text_assist") return first();
    return resolve(group === "agent_writer" ? "agent_planner" : "text_assist");
  }
  // Keep an explicitly typed session model intact when the list changes.
  // The automatic choice is intentionally not written back as a preference.
  let automatic = "";
  function sync(force = false) {
    const code = resolve("text_assist");
    if (force || current() === automatic) {
      automatic = code;
      if (current() !== code) current.set(code);
    }
  }
  const ready = Promise.all([
    profiles.ready,
    images.ready,
    ...all.map((s) => s.ready),
  ]).then(() => {
    sync();
    pending.set(false);
    if (profiles.cliAvailable && all.some((scene) => cliTarget(scene.saved())))
      void profiles.refreshCli().catch(() => message.set("请重新发现 CLI 模型"));
  });
  effect(() => {
    if (!pending()) sync();
  });

  async function change(work: () => Promise<boolean>) {
    if (busy()) return false;
    pending.set(true);
    message.set("");
    try {
      const ok = await work();
      message.set(ok ? "默认模型已更新" : message() || uncertain);
      return ok;
    } finally {
      pending.set(false);
    }
  }
  function set(group: string, code: string) {
    const value = canonicalModel(code);
    return change(async () => {
      if (group === "image_generation") {
        const ok = await images.choose(code);
        if (!ok) message.set(images.message());
        return ok;
      }
      const scene = groups.get(group);
      if (
        !scene ||
        (code && (!validModel(value) || !profiles.enabled(value)))
      ) {
        message.set("请先选择一个已启用的模型");
        return false;
      }
      const ok = await scene.save(!code, value);
      if (!ok) message.set(scene.message());
      if (ok && scene === scenes.text) sync(true);
      return ok;
    });
  }
  // Only device preferences follow a renamed model. Existing book plans,
  // chapter jobs and open approval previews keep their original identities.
  async function replace(kind: Kind, code: string, previous?: string) {
    if (kind === "image") {
      if (previous && images.selected() === previous && previous !== code)
        return images.choose(code);
      return true;
    }
    if (kind !== "text") return false;
    const next = code && profiles.enabled(code) ? code : "";
    const old = previous || code;
    const references = prepareReferences(old, next);
    if (!references) return false;
    const error = await savePreferences(disk.storage, references.edits);
    if (error) {
      message.set(error);
      return false;
    }
    references.commit();
    return true;
  }
  function prepareReferences(
    old: string,
    next: string,
  ): ReferenceChange | undefined {
    const edits: ModelEdit[] = [];
    if (old && next !== old) {
      for (const scene of all) {
        if (scene.locked()) return;
        if (scene.saved() !== old) continue;
        const edit = scene.prepare(!next, next);
        if (!edit) return;
        edits.push(edit);
      }
    }
    return {
      edits,
      commit() {
        if (!old || next === old || current() !== old) return;
        const manual = current() !== automatic;
        const replacement = next || firstExcluding(old);
        if (!manual || !next) automatic = replacement;
        current.set(replacement);
      },
    };
  }
  profiles.bindSlots((old, next) =>
    busy() ? undefined : prepareReferences(old, next),
  );
  const firstExcluding = (code: string) =>
    profiles.list().find((p) => p.enabled && p.code !== code)?.code ?? "";
  async function snapshot(): Promise<ModelBank> {
    await ready;
    if (
      busy() ||
      profiles.loading() ||
      profiles.locked() ||
      profiles.testing() ||
      images.busy() ||
      all.some((scene) => scene.locked())
    )
      throw Error("模型设置未就绪");
    const choices: Record<string, string> = {};
    for (const [name, scene] of groups)
      if (scene.saved()) choices[name] = scene.saved();
    for (const name of privateGroups)
      if (scenes[name].saved()) choices[name] = scenes[name].saved();
    return validateBank({
      text: profiles.list(),
      images: images.snapshot(),
      choices,
    });
  }
  const rollbackKey = (path: string) =>
    "models.before." + disk.fingerprint(path);
  async function remember(path: string) {
    const raw = JSON.stringify(await snapshot());
    await disk.storage.setItem(rollbackKey(path), raw);
    if ((await disk.storage.getItem(rollbackKey(path))) !== raw)
      throw Error("模型快照校验失败");
  }
  async function previous(path: string) {
    const raw = await disk.storage.getItem(rollbackKey(path));
    return raw ? validateBank(JSON.parse(raw)) : undefined;
  }
  async function restore(incoming: ModelBank, replaceAll: boolean) {
    const local = await snapshot();
    const { bank, kept } = replaceAll
      ? { bank: validateBank(incoming), kept: 0 }
      : mergeModels(local, incoming);
    const edits = [
      profiles.prepareRestore(bank.text),
      images.prepareRestore(bank.images),
    ];
    function add(name: string, scene: Scene) {
      const code = bank.choices[name] ?? "";
      if (scene.saved() === code) return;
      const edit = scene.prepare(!code, code, true);
      if (!edit) throw Error("默认模型无法恢复");
      edits.push(edit);
    }
    for (const [name, scene] of groups) add(name, scene);
    for (const name of privateGroups) add(name, scenes[name]);
    pending.set(true);
    try {
      const error = await savePreferences(
        disk.storage,
        edits.filter((edit) => edit.before !== edit.next),
      );
      if (error) throw Error(error);
      sync(true);
      return kept;
    } finally {
      pending.set(false);
    }
  }
  return {
    snapshot,
    remember,
    previous,
    restore,
    ready,
    busy,
    message,
    saved,
    resolve,
    set,
    edited: (kind: Kind, code: string, previous?: string) =>
      change(() => replace(kind, code, previous)),
    remove: (kind: Kind, code: string) => change(() => replace(kind, "", code)),
    manual: () => (current() !== automatic ? current() : ""),
  };
}
