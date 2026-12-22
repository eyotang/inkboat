import { decodeSkinImage } from "../core/artistImage.ts";
import type { Library } from "../core/library.ts";
import { skins, type Skin } from "../core/skin.ts";

type Preferences = Library["preferences"];
type Settings = Record<string, string>;
type Files = Record<string, Uint8Array>;
type Patch = Partial<Pick<Preferences, "theme" | "paperTone" | "skin">>;
const path = "idb/skin.json",
  key = "customSkinImage";
function table(files: Files): {
  [field: string]: unknown;
  records: { key: unknown; value: unknown }[];
} {
  return files[path]
    ? JSON.parse(new TextDecoder().decode(files[path]))
    : { db: "ew-skin-store", store: "kv", keyPath: null, records: [] };
}
export function readAppearance(settings: Settings, files: Files) {
  const patch: Patch = {};
  const tone = settings["ew-theme"],
    name = settings["ew-skin"];
  if (tone === "dark") patch.theme = "dark";
  if (tone === "green" || tone === "yellow" || tone === "new") {
    patch.theme = "light";
    patch.paperTone = tone;
  }
  if (skins.some((s) => s === name)) patch.skin = name as Skin;
  const raw = table(files).records.find((row) => row.key === key)?.value;
  let image: string | undefined;
  if (typeof raw === "string" && raw) {
    try {
      decodeSkinImage(raw);
      image = raw;
    } catch {}
  }
  if (name === "__custom__") patch.skin = image ? "自定义背景" : skins[0];
  return { patch, image, missing: name === "__custom__" && !image };
}
export function writeAppearance(
  settings: Settings,
  files: Files,
  p: Preferences,
  image: string | null,
  first: boolean,
) {
  const custom = p.skin === "自定义背景";
  if (custom && !image) throw Error("背景图片缺失，请重新选择背景");
  settings["ew-theme"] = p.theme === "dark" ? "dark" : p.paperTone;
  settings["ew-skin"] = custom ? "__custom__" : p.skin;
  delete files["local-storage.json"];
  const store = table(files);
  store.records = store.records.filter((row) => row.key !== key);
  if (custom && image && first) {
    decodeSkinImage(image);
    store.records.push({ key, value: image });
  }
  if (store.records.length)
    files[path] = new TextEncoder().encode(JSON.stringify(store));
  else delete files[path];
}
