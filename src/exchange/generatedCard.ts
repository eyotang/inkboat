import { indexAnswer, indexText, paceFromCard } from "../core/indexCard.ts";
import { digest } from "./digest.ts";
import type { chapter } from "../core/library.ts";
type Chapter = ReturnType<typeof chapter>;
function key(c: Chapter) {
  return digest(
    new TextEncoder().encode(JSON.stringify({ 章题: c.title, 正文: c.body })),
  );
}
export function generatedCard(c: Chapter) {
  const pace = c.agentPace;
  return pace?.document && pace.key === key(c)
    ? { key: pace.key, document: pace.document }
    : undefined;
}
export function restoreGeneratedCard(c: Chapter, record: unknown) {
  if (!record || typeof record !== "object") return;
  const saved = record as Record<string, unknown>;
  if (typeof saved.document !== "string" || saved.key !== key(c)) return;
  const doc = JSON.parse(saved.document);
  const output = indexAnswer(
    saved.document,
    doc?.narrativeOrder,
    indexText(c.body).text,
  );
  c.agentPace = paceFromCard(doc, saved.key as string, output);
  if (c.studyChapterId) c.studyIndexKey = c.agentPace.key;
}
