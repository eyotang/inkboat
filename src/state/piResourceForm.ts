import { signal } from "nsh";
import {
  emptyResource,
  emptyEvaluation,
  normalizeResourceInput,
  type WritingResourceRecord,
  type WritingResourceInput,
  type ResourceAction,
} from "../core/piResources";
import type { createPiResources } from "./piResources";
export function createResourceForm(m: ReturnType<typeof createPiResources>) {
  const selected = signal<WritingResourceRecord | null>(null),
    open = signal(false);
  const value = signal(emptyResource()),
    evaluation = signal(emptyEvaluation()),
    reviewer = signal(""),
    notes = signal("");
  const expanded = signal(false),
    history = signal(false);
  const owner = m.owner(), bookId = owner.localBookId;
  const active = () => owner === m.owner() && owner.localBookId === bookId;
  // A reload replaces row objects. Rebind only an unchanged version, never
  // a different revision with the same title or ID.
  function current() {
    const prior = selected();
    if (!prior || m.sorted().includes(prior)) return prior;
    return m.sorted().find(row => row.id === prior.id &&
      JSON.stringify(row) === JSON.stringify(prior)) ?? prior;
  }
  const discard = signal<{ next: WritingResourceRecord | null | undefined } | null>(null);
  function modified() {
    return open() && (JSON.stringify(value()) !== JSON.stringify(
      selected() ? normalizeResourceInput(selected()!.current) : emptyResource()
    ) || reviewer() !== "" || notes() !== "" ||
      JSON.stringify(evaluation()) !== JSON.stringify(emptyEvaluation()));
  }
  function start(row: WritingResourceRecord | null) {
    if (!active() || (row && !m.sorted().includes(row))) return;
    discard.set(null);
    selected.set(row);
    value.set(row ? normalizeResourceInput(row.current) : emptyResource());
    reviewer.set("");
    notes.set("");
    evaluation.set(emptyEvaluation());
    expanded.set(false);
    history.set(false);
    open.set(true);
  }
  const clean = (arr: string[]) => arr.map((s) => s.trim()).filter(Boolean);
  function input() {
    const r = value();
    return {
      ...r,
      conditions: clean(r.conditions),
      exclusions: clean(r.exclusions),
      tags: clean(r.tags),
      aliases: clean(r.aliases),
    };
  }
  const dirty = () => {
    if (!selected()) return false;
    try {
      return (
        JSON.stringify(normalizeResourceInput(input())) !==
        JSON.stringify(normalizeResourceInput(selected()!.current))
      );
    } catch {
      return true;
    }
  };
  function change(edit: Partial<WritingResourceInput>) {
    if (active() && open() && !discard() && !m.busy()) value.set({ ...value(), ...edit });
  }
  function source(edit: Partial<WritingResourceInput["source"]>) {
    change({ source: { ...value().source, ...edit } });
  }
  async function save() {
    if (!active() || !open() || discard() || !m.writable()) return;
    const snapshot = value();
    const row = await m.save(input(), current());
    if (!row || !open() || snapshot !== value()) return;
    // A completed save may settle while its owner is off screen. Remember
    // the saved identity so returning cannot accidentally create a duplicate.
    if (active()) start(row);
    else selected.set(row);
  }
  async function apply(op: ResourceAction) {
    if (!active() || !open() || discard() || !selected() || dirty() || !m.writable()) return;
    const row = await m.change(current()!, op);
    if (row && open()) {
      if (active()) start(row);
      else selected.set(row);
    }
  }
  function transition(next?: WritingResourceRecord | null, confirmed = false) {
    if (!active() || m.busy()) return;
    if (!confirmed && modified()) {
      discard.set({ next });
      return;
    }
    discard.set(null);
    m.clear();
    if (next !== undefined) return start(next);
    value.set(emptyResource());
    evaluation.set(emptyEvaluation());
    reviewer.set("");
    notes.set("");
    selected.set(null);
    open.set(false);
  }
  return {
    discard,
    keep: () => discard.set(null),
    abandon() {
      const pending = discard();
      if (pending) transition(pending.next, true);
    },
    selected,
    value,
    open,
    history,
    evaluation,
    reviewer,
    notes,
    expanded,
    dirty,
    change,
    source,
    save,
    apply,
    select: (row: WritingResourceRecord | null) => transition(row),
    close: () => transition(),
    test: () =>
      apply({
        type: "test",
        input: { ...evaluation(), outputRefs: clean(evaluation().outputRefs) },
      }),
  };
}
export type ResourceFormState = ReturnType<typeof createResourceForm>;
