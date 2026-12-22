import { cleanup, signal, type ImageAsset } from "nsh";
import {
  idle,
  petDefaults,
  readPetPreferences,
  readMilestones,
  type PetMilestones,
  windowDimensions,
  type Character,
  type PetNotice,
  type PetPreferences,
} from "../core/pets";
import type { Desktop } from "../persistence/ports";

type Assets = Record<Character, { portrait: ImageAsset; sheet: ImageAsset }>;
const key = "desktop-pet.v1";

// The pet is device-local. Neither opening a window nor changing the pet
// should create a manuscript revision or make an empty shelf dirty.
export function createPet(disk: Desktop) {
  const assets = signal<Assets | null>(null);
  const prefs = signal({ ...petDefaults });
  const notice = signal<PetNotice>(idle);
  const settings = signal<"" | "桌宠" | "AI 调用记录">("");
  const error = signal("");
  const ready = signal(false);
  let handle: ReturnType<Desktop["pane"]> | undefined;
  let render: (() => unknown) | undefined;
  let pending = Promise.resolve();
  let milestones: PetMilestones | undefined;

  function save(value: PetPreferences) {
    const raw = JSON.stringify({ ...value, milestones });
    pending = pending
      .then(() => disk.storage.setItem(key, raw))
      .catch(() => {
        error.set("桌宠设置未保存，请检查设备空间。");
      });
  }
  function apply(next: PetPreferences) {
    const size = windowDimensions(next.size);
    const last = prefs();
    prefs.set(next);
    try {
      if (!next.enabled) {
        const existing = handle;
        handle = undefined;
        existing?.close();
      } else if (render) {
        if (!handle) {
          handle = disk.pane("pet", render, {
            ...size,
            onHide() {
              if (!handle) return;
              handle = undefined;
              change({ enabled: false });
            },
          });
        }
        if (!last.enabled || last.size !== next.size)
          handle.resize(size.width, size.height);
      }
      return true;
    } catch {
      if (!last.enabled) {
        handle?.close();
        handle = undefined;
      }
      prefs.set(last);
      error.set("当前宿主无法更新桌宠窗口，请重试。");
      return false;
    }
  }
  function change(patch: Partial<PetPreferences>) {
    if (!ready()) return;
    error.set("");
    const next = { ...prefs(), ...patch };
    if (apply(next)) save(next);
  }
  function install(images: Assets, draw: () => unknown) {
    render = draw;
    assets.set(images);
    let disposed = false;
    disk.storage
      .getItem(key)
      .then((raw) => {
        if (disposed) return;
        milestones = readMilestones(raw);
        apply(readPetPreferences(raw));
        ready.set(true);
      })
      .catch(() => {
        if (!disposed) error.set("桌宠设置读取失败，已保留原设置并暂停桌宠。");
      });
    cleanup(() => {
      disposed = true;
      ready.set(false);
      const current = handle;
      handle = undefined;
      current?.close();
    });
  }
  return {
    prefs,
    assets,
    settings,
    error,
    ready,
    notice,
    install,
    change,
    previousMilestones: () => milestones,
    recordMilestones(value: PetMilestones) {
      milestones = value;
      save(prefs());
    },
    activateMain: () => handle?.activateMain?.(),
    resetPosition() {
      try {
        handle?.resetPosition?.();
      } catch {
        error.set("重置桌宠位置失败，请重试。");
      }
    },
  };
}
