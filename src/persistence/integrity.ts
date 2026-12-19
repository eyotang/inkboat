import { decode } from "../core/library.ts";
import type { Disk } from "./ports.ts";

const intent = "library.v1.intent";
export function createIntegrity(disk: Disk) {
  let copy: string | null = null;
  const hash = (raw: string) => disk.fingerprint(raw);
  function remember(raw: string | null) {
    copy = raw == null ? null : hash(raw);
  }
  // Write ahead of the main rename. The prior copy may lag several revisions.
  async function prepare(raw: string) {
    await disk.storage.setItem(
      intent,
      JSON.stringify({ next: hash(raw), copy }),
    );
  }
  async function inspect(main: string, backup: string | null) {
    remember(backup);
    if (main === backup) return "equal";
    if (backup == null) return "repair";
    try {
      decode(backup);
    } catch {
      return "repair";
    }
    const meta = await disk.storage.getItem(intent);
    if (meta)
      try {
        const expected = JSON.parse(meta);
        if (expected.next === hash(main) && expected.copy === copy)
          return "repair";
      } catch {}
    return "conflict";
  }
  return { prepare, inspect, remember };
}
