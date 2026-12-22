import { maxToolSteps } from "./agentLimits.ts";
import type { Run } from "./writing.ts";

// The book transaction owns the branch links. JSONL is a native Pi v3 view
// of the same conversation, so an interrupted second write is recoverable.
export type PiResume = {
  jsonl: string;
  leaf: string;
  history: { role: "user" | "assistant"; content: string }[];
};

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const entryId = /^[a-f0-9]{24}$/;
const invalid = () => {
  throw Error("Pi 对话分支不完整或归属不一致");
};
export function validatePiNodes(runs: Run[], otherBooks?: Set<string>) {
  const owners = new Map<string, string>();
  const seen = new Map<string, string>();
  const threads = new Map<string, string>();
  const archived = new Map<string, boolean>();
  for (let i = runs.length - 1; i >= 0; i--) {
    const { turn, pi } = runs[i];
    if (pi === undefined) continue;
    if (
      !turn ||
      !pi ||
      typeof pi.session !== "string" ||
      !uuid.test(pi.session) ||
      typeof pi.id !== "string" ||
      !entryId.test(pi.id) ||
      seen.has(pi.id) ||
      !Number.isFinite(new Date(runs[i].time).getTime()) ||
      (pi.tools !== undefined &&
        (!Array.isArray(pi.tools) ||
          pi.tools.length > maxToolSteps ||
          pi.tools.some(
            (t) => typeof t !== "string" || !/^[a-z_]{1,64}$/.test(t),
          )))
    )
      return invalid();
    if (
      (owners.has(pi.session) && owners.get(pi.session) !== turn.thread) ||
      (archived.has(pi.session) &&
        archived.get(pi.session) !== !!turn.removed) ||
      (threads.has(turn.thread) && threads.get(turn.thread) !== pi.session) ||
      (pi.parent === null
        ? owners.has(pi.session)
        : seen.get(pi.parent) !== pi.session)
    )
      return invalid();
    owners.set(pi.session, turn.thread);
    archived.set(pi.session, !!turn.removed);
    threads.set(turn.thread, pi.session);
    seen.set(pi.id, pi.session);
  }
  if (otherBooks)
    for (const id of owners.keys()) {
      if (otherBooks.has(id)) return invalid();
      otherBooks.add(id);
    }
  if (
    threads.size &&
    runs.some((r) => r.turn && threads.has(r.turn.thread) && !r.pi)
  )
    return invalid();
}

// All input records are newest first. Only ancestors of the chosen leaf
// participate in display and inference. A fork never duplicates a candidate.
export function branch(rows: Run[], leaf?: string) {
  const head = leaf ? rows.find((r) => r.pi?.id === leaf) : rows[0];
  if (!head?.pi) return leaf ? [] : rows;
  const byId = new Map(rows.filter((r) => r.pi).map((r) => [r.pi!.id, r]));
  const result: Run[] = [];
  let next: Run | undefined = head;
  while (next) {
    if (result.length >= rows.length || next.pi?.session !== head.pi.session)
      return invalid();
    result.push(next);
    const id: string | null = next.pi.parent;
    next = id === null ? undefined : byId.get(id);
    if (id && !next) return invalid();
  }
  return result;
}

export function linkTurn(
  rows: Run[],
  leaf: string | undefined,
  tools: string[],
  random: () => string,
) {
  if (!rows.length || !rows[0].turn || rows[0].pi) return invalid();
  const session = rows.find((r) => r.pi)?.pi?.session ?? random();
  let parent: string | null = null;
  // Enrol older plain-text turns once, on the first native reply.
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (!r.pi) {
      r.pi = {
        session,
        id: random().replace(/-/g, "").slice(-24),
        parent: i === 0 && leaf ? leaf : parent,
      };
      if (!i && tools.length) r.pi.tools = tools.slice(0, maxToolSteps);
    }
    parent = r.pi.id;
  }
}

const metaId = "00000000";
function stamp(r: Run) {
  return new Date(r.time).toISOString();
}
function custom(
  id: string,
  parentId: string | null,
  timestamp: string,
  customType: string,
  data: unknown,
) {
  return { type: "custom", id, parentId, timestamp, customType, data };
}
function entries(r: Run) {
  const { id, parent, tools } = r.pi!,
    turn = r.turn!,
    timestamp = stamp(r);
  const prior = parent ?? metaId;
  // Only the author's question and deliberate decisions survive. An
  // attachment or a tool result belongs to one approved request only.
  if (
    r.revision ||
    turn.skill ||
    turn.newChapter ||
    turn.material ||
    turn.creation
  ) {
    return [
      custom(id, prior, timestamp, "inkboat-candidate", {
        kind: turn.material
          ? "material"
          : turn.creation
            ? "book"
            : r.revision
              ? "chapter"
              : turn.skill
                ? "skill"
                : "new_chapter",
        question: turn.draftEdit?.initialQuestion ?? turn.question,
        tools,
      }),
    ];
  }
  const question = turn.decisions?.length || turn.references?.length
    ? JSON.stringify({ 提问: turn.question, 引用: turn.references, 作者决定: turn.decisions })
    : turn.question;
  const userId = "1" + id,
    toolId = "2" + id;
  const user = {
    type: "message",
    id: userId,
    parentId: prior,
    timestamp,
    message: {
      role: "user",
      content: [{ type: "text", text: question }],
      timestamp: r.time,
    },
  };
  const trace = tools?.length
    ? [custom(toolId, userId, timestamp, "inkboat-tools", { names: tools })]
    : [];
  const parentId = trace.length ? toolId : userId;
  if (turn.paused)
    return [
      user,
      ...trace,
      custom(id, parentId, timestamp, "inkboat-paused", {}),
    ];
  const tokens = (value: number) =>
    Number.isSafeInteger(value) && value > 0 ? value : 0;
  const input = tokens(r.inputTokens),
    output = tokens(r.outputTokens);
  return [
    user,
    ...trace,
    {
      type: "message",
      id,
      parentId,
      timestamp,
      message: {
        role: "assistant",
        content: [{ type: "text", text: r.output }],
        api: "openai-completions",
        provider: "inkboat",
        model: "inkboat",
        timestamp: r.time,
        stopReason: "stop",
        usage: {
          input,
          output,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: input + output,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
      },
    },
  ];
}
const line = (value: unknown) => JSON.stringify(value) + "\n";
export function piFile(rows: Run[], bookId: number) {
  validatePiNodes(rows);
  const first = rows.at(-1);
  if (!first?.pi || rows.some((r) => r.pi?.session !== first.pi?.session))
    return invalid();
  const timestamp = stamp(first),
    session = first.pi.session;
  const header = {
    type: "session",
    version: 3,
    id: session,
    timestamp,
    cwd: ".",
  };
  const book = custom(metaId, null, timestamp, "yichuang-book", {
    id: String(bookId),
  });
  return {
    session,
    raw:
      line(header) +
      line(book) +
      rows.slice().reverse().flatMap(entries).map(line).join(""),
  };
}

export function piResume(raw: string, rows: Run[], leaf?: string): PiResume {
  // Only send the reviewed window to the worker. Keep the IDs and parent
  // links from disk, re-rooting the first included pair at the book marker.
  const selected = branch(rows, leaf)
    .filter(
      (r) =>
        !r.revision &&
        !r.turn?.material &&
        !r.turn?.creation &&
        !r.turn?.newChapter &&
        !r.turn?.skill,
    )
    .slice(0, 6)
    .reverse();
  const history: PiResume["history"] = [];
  const lines = raw.trimEnd().split("\n");
  const saved = new Map(
    lines.slice(2).map((s) => {
      const row = JSON.parse(s);
      return [row.id, row];
    }),
  );
  let jsonl = lines.slice(0, 2).join("\n") + "\n";
  let parent = metaId;
  for (const r of selected) {
    for (const e of entries(r)) {
      const entry = saved.get(e.id);
      if (!entry || JSON.stringify(entry) !== JSON.stringify(e))
        return invalid();
      if (entry.type === "message")
        history.push({
          role: entry.message.role,
          content: entry.message.content[0].text,
        });
      jsonl += line({ ...entry, parentId: parent });
      parent = entry.id;
    }
  }
  return { jsonl, leaf: parent, history };
}
