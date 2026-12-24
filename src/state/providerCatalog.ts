import { computed, signal } from "nsh";
import { remoteCode, remoteTarget } from "../core/providers";
import type { StoragePort } from "../persistence/ports";
import type { ModelEdit } from "./modelPreference";

// Only the local connection owns this index. Books and imported model profiles
// cannot add entries or grant a model access to a saved credential.
export function createProviderCatalog(store?: StoragePort) {
  const key = "provider.models.v1";
  const entries = signal(new Map<string, string[]>());
  let before: string | null = null;
  let active = (_source: string) => false;
  const sources = computed(() => {
    const map = new Map<string, string>();
    for (const [source, ids] of entries()) {
      const provider = remoteTarget(source)?.provider;
      if (!provider || !active(source)) continue;
      for (const id of ids) {
        const code = remoteCode(provider, id);
        if (!map.has(code)) map.set(code, source);
      }
    }
    return map;
  });
  function clean(source: string, ids: unknown) {
    const provider = remoteTarget(source)?.provider;
    if (!provider || !Array.isArray(ids) || ids.length > 20000) return [];
    return [...new Set(ids.filter((id): id is string =>
      typeof id === "string" && !!remoteTarget(remoteCode(provider, id)),
    ))];
  }
  async function load() {
    const raw = (await store?.getItem(key)) ?? null;
    const rows = new Map<string, string[]>();
    for (const [source, ids] of Object.entries(JSON.parse(raw ?? "{}")))
      rows.set(source, clean(source, ids));
    before = raw;
    entries.set(rows);
  }
  function edit(source: string, ids: string[], old?: string): ModelEdit {
    const rows = new Map(entries());
    if (old) rows.delete(old);
    if (ids.length) rows.set(source, clean(source, ids));
    else rows.delete(source);
    const next = rows.size ? JSON.stringify(Object.fromEntries(rows)) : null;
    return {
      key, store: store ?? null, before, next,
      busy() {},
      lock() { entries.set(new Map()); },
      commit() {
        before = next;
        entries.set(rows);
      },
    };
  }
  async function remove(source?: string) {
    if (source && !entries().has(source)) return;
    if (!source) {
      await store?.removeItem(key);
      before = null;
      entries.set(new Map());
      return;
    }
    const change = edit(source, []);
    if (change.next) await store?.setItem(key, change.next);
    else await store?.removeItem(key);
    change.commit();
  }
  return {
    bind(check: typeof active) { active = check; },
    load, edit, remove, sources,
    ids: (source: string) => entries().get(source) ?? [],
  };
}
export type ProviderCatalog = ReturnType<typeof createProviderCatalog>;
