import type { ProviderCatalog } from "./providerCatalog";
import { codeOnly } from "../core/modelProfiles";
import { computed, signal } from "nsh";
import { savePreferences, type ModelEdit } from "./modelPreference";
import {
  initialImages,
  imageTarget,
  readImageSettings,
  sdCode,
  type ImageProfile,
  type ImageSettings,
} from "../core/imageModels";
import type { Disk } from "../persistence/ports";
import type { Services } from "./ports";

export function createImageModels(disk: Disk, services: Services, catalog?: ProviderCatalog) {
  const key = "model.image.profiles.v1";
  const state = signal(initialImages()),
    visible = signal(false),
    message = signal(""),
    locked = signal(false),
    loading = signal(true),
    saving = signal(false);
  let before: string | null = null;
  async function load(refresh = false) {
    if (refresh && (loading() || saving())) return false;
    if (refresh) loading.set(true);
    try {
      const raw = await disk.storage.getItem(key);
      if (refresh && raw == null && before != null) throw Error();
      const value = readImageSettings(raw, true);
      before = raw ?? null;
      state.set(value);
      message.set("");
      locked.set(false);
      return true;
    } catch {
      locked.set(true);
      message.set("图片模型配置读取失败，已保留原记录。请重新打开核对。");
      return false;
    } finally {
      loading.set(false);
    }
  }
  const ready = load().then(() => {});
  const reload = () => load(true);
  const list = () => state().profiles;
  const options = computed(() => {
    const rows = new Map(list().map((row) => [row.code, row]));
    for (const code of catalog?.sources().keys() ?? []) {
      if (!rows.has(code) && imageTarget(code))
        rows.set(code, { code, name: codeOnly(code), enabled: true });
    }
    return [...rows.values()];
  });
  const find = (code: string) => options().find((p) => p.code === code);
  const selected = () => state().selected;
  // V1 always carried a WebUI row for manual use, even on a new device.
  const storedSD = () =>
    state().sdConfigured ??
    (selected() === sdCode ||
      !find(sdCode)?.enabled ||
      find(sdCode)?.name !== initialImages().profiles[0].name);
  const configured = () =>
    list().filter((p) => p.code !== sdCode || storedSD());
  const resolve = (override?: string) => {
    const code =
      override || selected() || configured().find((p) => p.enabled)?.code || "";
    return !locked() && !loading() && find(code)?.enabled ? code : "";
  };
  const busy = () => locked() || loading() || saving();
  async function save(next: ImageSettings, edits: ModelEdit[] = []) {
    if (busy()) return false;
    const raw = JSON.stringify(next);
    try {
      readImageSettings(raw, true);
    } catch (e) {
      message.set(e instanceof Error ? e.message : "请核对图片模型配置");
      return false;
    }
    const error = await savePreferences(disk.storage, [
      ...edits,
      {
        key,
        before,
        next: raw,
        busy: (value) => saving.set(value),
        lock: () => locked.set(true),
        commit: () => {
          before = raw;
          state.set(next);
        },
      },
    ]);
    message.set(error || "图片模型已保存");
    return !error;
  }
  function update(
    profile: ImageProfile | null,
    original?: ImageProfile,
    chooseFirst = true,
    edits: ModelEdit[] = [],
  ) {
    if (original && !list().includes(original)) return Promise.resolve(false);
    if (profile && original?.ewId)
      profile = { ...profile, ewId: original.ewId, ewCreated: original.ewCreated };
    const next = configured();
    const index = original ? next.indexOf(original) : -1;
    let choice = selected();
    if (index >= 0 && original) {
      next.splice(index, 1, ...(profile ? [profile] : []));
      if (choice === original.code)
        choice = profile?.enabled ? profile.code : "";
    } else if (profile && (!original || original.code === sdCode)) {
      if (
        chooseFirst &&
        !choice &&
        profile.enabled &&
        !next.some((p) => p.enabled)
      )
        choice = profile.code;
      next.push(profile);
    } else return Promise.resolve(false);
    const sdConfigured = next.some((p) => p.code === sdCode);
    if (!sdConfigured) next.unshift(initialImages().profiles[0]);
    return save({ profiles: next, selected: choice, sdConfigured }, edits);
  }
  function choose(code: string) {
    if (code && !find(code)?.enabled) return Promise.resolve(false);
    if (code === sdCode && !storedSD())
      return save({
        profiles: [...configured(), find(sdCode)!],
        selected: code,
        sdConfigured: true,
      });
    return save({ ...state(), selected: code, sdConfigured: storedSD() });
  }
  function prepareRestore(value: ImageSettings): ModelEdit {
    if (busy()) throw Error("图片模型暂不可用");
    const next = JSON.stringify(value);
    const copy = readImageSettings(next);
    return {
      key,
      before,
      next,
      busy: saving.set,
      lock: () => locked.set(true),
      commit() {
        before = next;
        state.set(copy);
        message.set("");
      },
    };
  }
  return {
    snapshot() {
      const value = state();
      if (!value.selected || list().some((r) => r.code === value.selected)) return value;
      const chosen = find(value.selected);
      return chosen && list().length < 100
        ? { ...value, profiles: [...list(), { ...chosen, name: chosen.name.slice(0, 80) }] }
        : { ...value, selected: "" };
    },
    prepareRestore,
    ready,
    reload,
    visible,
    list,
    options,
    configured,
    selected,
    resolve,
    find,
    update,
    locked,
    busy,
    loading,
    saving,
    message,
    retrieve: services.imageList
      ? (code: string, signal: AbortSignal, key?: string) =>
          services.imageList!(code, signal, undefined, key)
      : undefined,
    choose,
    open() {
      if (!locked()) message.set("");
      visible.set(true);
    },
    close() {
      if (!saving()) visible.set(false);
    },
  };
}
