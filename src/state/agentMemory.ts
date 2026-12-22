import { signal } from "nsh";
import {
  applyMemory,
  memoryChange,
  memoryOrder,
  type AgentMemory,
  type MemoryChange,
  type MemoryScope,
} from "../core/agentMemory";
import type { Session } from "./session";

type Owner = ReturnType<Session["b"]>;
export function commitMemory(
  session: Session,
  owner: Owner,
  change: MemoryChange,
  thread?: string,
) {
  if (!session.ready() || session.failed()) throw Error("当前书库不可写入");
  let result = "";
  session.edit(() => {
    const value = applyMemory(
      session.data(),
      owner,
      change,
      () => crypto.randomUUID(),
      thread,
    );
    result = JSON.stringify(value);
  });
  return result;
}

export function createMemoryEditor(session: Session) {
  const scope = signal<MemoryScope>("author");
  const owner = signal(session.b());
  const query = signal("");
  const selected = signal<AgentMemory | null>(null);
  const draft = signal("");
  const editing = signal(false),
    removing = signal(false);
  const error = signal("");
  const available = () => session.data().books.includes(owner());
  const rows = () => {
    const entries =
      scope() === "author"
        ? session.data().authorMemories
        : available()
          ? owner().memories
          : [];
    const term = query().trim().toLowerCase();
    return (entries ?? [])
      .filter((m) => m.content.toLowerCase().includes(term))
      .sort(memoryOrder);
  };
  function cancel() {
    editing.set(false);
    removing.set(false);
    selected.set(null);
    draft.set("");
    error.set("");
  }
  function switchTo(next: MemoryScope, book = owner()) {
    if (next === scope() && book === owner()) return;
    cancel();
    query.set("");
    scope.set(next);
    owner.set(book);
  }
  function edit(row?: AgentMemory) {
    error.set("");
    selected.set(row ?? null);
    draft.set(row?.content ?? "");
    removing.set(false);
    editing.set(true);
  }
  function save(deleting = false) {
    const row = selected();
    if (!editing() || (deleting && (!row || !removing()))) return;
    try {
      const change = memoryChange(
        session.data(),
        owner(),
        { scope: scope(), content: draft(), id: row?.id },
        deleting,
        row ? [row] : [],
      );
      commitMemory(session, owner(), change);
      cancel();
      query.set("");
    } catch (cause) {
      error.set(cause instanceof Error ? cause.message : "记忆保存失败");
    }
  }
  return {
    scope,
    owner,
    available,
    query,
    selected,
    draft,
    editing,
    removing,
    error,
    rows,
    cancel,
    switchTo,
    edit,
    save,
  };
}
