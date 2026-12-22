// Only canonical Easy Writing face IDs are eligible for local registration.
// Historical records with other IDs still round-trip in their source batch.
type Row = Record<string, any>;
type Files = Record<string, Uint8Array>;
export type Face = { id: string; label: string; createdAt?: number };
export type FontChoices = { rows: Face[]; selected: string };
export type FontTransfer = {
  rows: Face[];
  selected?: string;
  bytes: Files;
  skipped: number;
};
const prefix = "ew-imported-font-";
const editor = "ew-writing-editor";
const system =
  "system-ui, -apple-system, Segoe UI, Roboto, Noto Sans, Arial, PingFang SC, Microsoft YaHei";
const families: Record<string, string> = {
  "": system,
  "@wenkai": '"LXGW WenKai", ' + system,
  "@kai": "KaiTi, STKaiti, KaiTi_GB2312, serif",
  "@song": "SimSun, Songti SC, serif",
  "@fang": 'FangSong, STFangsong, "Noto Serif SC", serif',
  "@hei": "SimHei, Source Han Sans SC, Microsoft YaHei, sans-serif",
  "@arial": "Arial, Helvetica, sans-serif",
  "@times": "Times New Roman, Times, serif",
};
export function fontFamily(id: string) {
  if (Object.hasOwn(families, id)) return families[id];
  if (/^[a-f0-9]{64}$/.test(id))
    return '"' + prefix + id + '", system-ui, sans-serif';
  throw Error("字体编号异常");
}
export function selection(family: unknown) {
  if (typeof family !== "string") return;
  if (family === '"Noto Serif SC", "Songti SC", SimSun, serif') return "@song";
  return (
    Object.keys(families).find((id) => families[id] === family) ??
    family.match(/^"ew-imported-font-([a-f0-9]{64})"/)?.[1]
  );
}
export function validFont(bytes: Uint8Array) {
  return (
    bytes.length >= 12 &&
    bytes.length <= 50 * 1024 * 1024 &&
    [0x00010000, 0x4f54544f, 0x74727565].includes(
      new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(
        0,
      ),
    )
  );
}
export function readFonts(
  fonts: Row[],
  files: Files,
  settings: Row,
  digest: (bytes: Uint8Array) => string,
): FontTransfer {
  let selected: string | undefined;
  try {
    selected = selection(JSON.parse(settings[editor])?.fontFamily);
  } catch {}
  const rows: Face[] = [],
    bytes: Files = {};
  for (const f of fonts) {
    if (!/^ew-imported-font-[0-9a-f]{64}$/.test(f.id)) continue;
    const id = f.id.slice(prefix.length),
      body = files["fonts/" + f.id];
    if (!body || !validFont(body) || digest(body) !== id || !f.name.trim())
      throw Error("字体文件与编号不符或格式无效");
    rows.push({
      id,
      label: f.name,
      createdAt: Number.isSafeInteger(f.createdAt) ? f.createdAt : 0,
    });
    bytes[id] = body;
  }
  rows.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
  return { rows, bytes, selected, skipped: fonts.length - rows.length };
}
export function mergeFonts(
  current: FontChoices,
  incoming: FontTransfer,
  replace: boolean,
): FontChoices {
  const rows = replace ? [] : current.rows.slice();
  for (const f of incoming.rows)
    if (!rows.some((old) => old.id === f.id)) rows.push(f);
  const id = incoming.selected ?? (replace ? "" : current.selected);
  return {
    rows,
    selected:
      Object.hasOwn(families, id) || rows.some((f) => f.id === id) ? id : "",
  };
}
export function writeFonts(
  fonts: Row[],
  files: Files,
  settings: Row,
  transfer: FontTransfer,
  includeAll: boolean,
) {
  for (const f of transfer.rows) {
    const id = prefix + f.id,
      name = "fonts/" + id,
      old = fonts.find((r) => r.id === id);
    if (!includeAll && !old) continue;
    const body = transfer.bytes[f.id];
    if (!body) continue;
    const metadata = { id, name: f.label, createdAt: f.createdAt ?? 0 };
    if (old) Object.assign(old, metadata);
    else fonts.push(metadata);
    files[name] = body;
    delete files["fonts.json"];
  }
  if (transfer.selected === undefined) return;
  const prefs = JSON.parse(settings[editor] ?? "{}");
  if (!prefs || typeof prefs !== "object" || Array.isArray(prefs))
    throw Error("原包编辑器偏好异常，已取消写回");
  const family = fontFamily(transfer.selected);
  if (prefs.fontFamily !== family) {
    settings[editor] = JSON.stringify({ ...prefs, fontFamily: family });
    delete files["local-storage.json"];
  }
}
