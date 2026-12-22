import { menuIds } from "../core/home.ts";
import type { Library } from "../core/library.ts";
import type { Feature } from "../core/palette.ts";

type Preferences = Library["preferences"];
type Settings = Record<string, string>;
type Row = Record<string, unknown>;
const key = "ew-ui-preferences";
const entries = Object.entries(menuIds) as [Feature, string][];
const byId = new Map(entries.map(([name, id]) => [id, name]));
const size = (v: number) => Math.max(12, Math.min(20, Math.round(v)));
function read(settings: Settings): Row | undefined {
  try {
    const row = JSON.parse(settings[key] ?? "{}");
    if (row && typeof row === "object" && !Array.isArray(row)) return row;
  } catch {}
}
export function interfacePreferences(settings: Settings) {
  const row = read(settings);
  if (!row) return;
  const font =
    typeof row.uiFontSize === "number" && Number.isFinite(row.uiFontSize)
      ? size(row.uiFontSize)
      : undefined;
  const hidden = Array.isArray(row.hiddenMenus)
    ? [
        ...new Set(
          row.hiddenMenus.flatMap((id) => {
            const name = byId.get(id);
            return name ? [name] : [];
          }),
        ),
      ]
    : undefined;
  if (font !== undefined || hidden !== undefined) return { font, hidden };
}
export function applyInterfacePreferences(
  p: Preferences,
  patch: ReturnType<typeof interfacePreferences>,
) {
  if (patch?.font !== undefined) p.scale = patch.font / 14;
  if (patch?.hidden)
    p.hiddenHome = [
      ...patch.hidden,
      ...p.hiddenHome.filter((name) => !Object.hasOwn(menuIds, name)),
    ];
}

// Run after statistics and position writers so that all four preferences
// share the same JSON object. Preserve opaque IDs from other client versions.
export function saveInterfacePreferences(
  settings: Settings,
  p: Preferences,
  complete: boolean,
) {
  const row = read(settings);
  if (!row) return false;
  const before = interfacePreferences(settings);
  const font = size((p.scale || 1) * 14);
  let changed = false;
  if (
    (before?.font !== undefined || !Object.hasOwn(row, "uiFontSize")) &&
    (font !== (before?.font ?? 14) || (complete && before?.font === undefined))
  ) {
    row.uiFontSize = font;
    changed = true;
  }
  const hidden = [...new Set(p.hiddenHome)].filter((name) =>
    Object.hasOwn(menuIds, name),
  );
  const prev = before?.hidden ?? [];
  if (
    (Array.isArray(row.hiddenMenus) || !Object.hasOwn(row, "hiddenMenus")) &&
    ((complete && !Array.isArray(row.hiddenMenus)) ||
      prev.length !== hidden.length ||
      hidden.some((n) => !prev.includes(n)))
  ) {
    const unknown = Array.isArray(row.hiddenMenus)
      ? row.hiddenMenus.filter((id) => !byId.has(id))
      : [];
    row.hiddenMenus = [
      ...hidden.map((n) => menuIds[n as keyof typeof menuIds]),
      ...unknown,
    ];
    changed = true;
  }
  if (changed) settings[key] = JSON.stringify(row);
  return changed;
}

// Preserve menu IDs known only to a newer client. Conflicting choices for
// controls understood by this client must still stop a combined export.
export function reconcileMenus(left: string, right: string): [string, string] {
  if (left === right) return [left, right];
  const a = read({ [key]: left }),
    b = read({ [key]: right });
  const x = a?.hiddenMenus,
    y = b?.hiddenMenus;
  if (
    !a ||
    !b ||
    !Array.isArray(x) ||
    !Array.isArray(y) ||
    ![...x, ...y].every((id) => typeof id === "string")
  )
    return [left, right];
  const known = (ids: string[]) => new Set(ids.filter((id) => byId.has(id)));
  const first = known(x),
    second = known(y);
  if (first.size !== second.size || [...first].some((id) => !second.has(id)))
    return [left, right];
  a.hiddenMenus = b.hiddenMenus = [...new Set([...x, ...y])];
  return [JSON.stringify(a), JSON.stringify(b)];
}
