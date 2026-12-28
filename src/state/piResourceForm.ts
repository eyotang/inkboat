import { signal, computed, effect } from "nsh";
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
  let owner: ReturnType<typeof m.owner> | undefined;
  effect(() => {
    if (m.owner() === owner) return;
    owner = m.owner();
    open.set(false);
    selected.set(null);
    value.set(emptyResource());
    history.set(false);
  });
  function start(row: WritingResourceRecord | null) {
    if (row && !m.sorted().includes(row)) return;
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
  const dirty = computed(() => {
    if (!selected()) return false;
    try {
      return (
        JSON.stringify(normalizeResourceInput(input())) !==
        JSON.stringify(normalizeResourceInput(selected()!.current))
      );
    } catch {
      return true;
    }
  });
  function change(edit: Partial<WritingResourceInput>) {
    if (!m.busy()) value.set({ ...value(), ...edit });
  }
  function source(edit: Partial<WritingResourceInput["source"]>) {
    change({ source: { ...value().source, ...edit } });
  }
  async function save() {
    const before = m.owner();
    const row = await m.save(input(), selected());
    if (row && before === m.owner()) start(row);
  }
  async function apply(op: ResourceAction) {
    if (!selected() || dirty()) return;
    const before = m.owner();
    const row = await m.change(selected()!, op);
    if (row && before === m.owner()) start(row);
  }
  return {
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
    select: (row: WritingResourceRecord | null) => {
      if (!m.busy()) {
        m.clear();
        start(row);
      }
    },
    close() {
      selected.set(null);
      open.set(false);
      m.clear();
    },
    test: () =>
      apply({
        type: "test",
        input: { ...evaluation(), outputRefs: clean(evaluation().outputRefs) },
      }),
  };
}
export type ResourceFormState = ReturnType<typeof createResourceForm>;
