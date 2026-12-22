import { draftRef } from "../core/drafts";
import { volumeOrder } from "../core/library";
import type { ToolCall } from "../core/bookTools";
import type { Run } from "../core/writing";
import type { Session } from "./session";
import { bookProposalText, decideCreation } from "./creationDraft";
import { materialBatch } from "./materialBatch";

export function needsMaterials(session: Session, call: ToolCall) {
  const { name, args } = call;
  if (name === "run_batch" || name === "confirm_materials") return true;
  if (name === "prepare_writing")
    return (
      args.target !== "materials" &&
      (args.target !== "chapter" ||
        !session.b().chapters[Number(args.chapterId) - 1]?.body.trim())
    );
  if ((name === "save_draft" || name === "write_prose") && args.chapterId)
    return !session.b().chapters[Number(args.chapterId) - 1]?.body.trim();
  return false;
}

export function pendingMaterials(path: Run[], thread: string) {
  return path.filter(
    (r) =>
      !r.applied &&
      r.turn?.thread === thread &&
      !r.turn.removed &&
      ((r.turn.material && !r.turn.material.declined) ||
        (r.turn.creation && !r.turn.creation.declined)),
  );
}

export function prepareDecision(
  session: Session,
  path: Run[],
  thread: string,
  call: ToolCall,
) {
  const owner = session.b();
  const ids = call.args.draftIds as string[] | undefined;
  const selected = pendingMaterials(path, thread).filter(
    (r) => !ids || ids.includes(draftRef(owner, r)!.draftId),
  );
  if (ids && selected.length !== ids.length)
    throw Error("部分候选已变化或不属于当前会话，请重新读取候选列表");
  const creation = selected.find((r) => r.turn?.creation);
  if (creation) {
    if (selected.length !== 1)
      throw Error("请先指定一份新书候选，单独确认作品归属");
    const draft = creation.turn!.creation!,
      version = JSON.stringify(draft),
      id = draftRef(owner, creation)!.draftId;
    if (
      owner.runs.filter((r) => draftRef(owner, r)?.draftId === id).length !== 1
    )
      throw Error("候选编号重复，请重新核对");
    return {
      kind: "book" as const,
      call,
      items: [
        { id, title: draft.fields.title, detail: bookProposalText(draft) },
      ],
      apply() {
        if (
          session.b() !== owner ||
          creation.turn?.creation !== draft ||
          JSON.stringify(draft) !== version
        )
          throw Error("新书候选已变化，请重新核对");
        const error = decideCreation(session, creation, draft.fields);
        if (error) throw Error(error);
      },
    };
  }
  if (selected.length) {
    const batch = materialBatch(session, path, thread, ids);
    return { kind: "materials" as const, call, ...batch };
  }
  if (call.name === "confirm_materials")
    return { kind: "empty" as const, call };
  if (
    call.name === "prepare_writing" &&
    (!call.args.target || call.args.target === "new_chapter") &&
    !call.args.volumeId
  ) {
    const names = volumeOrder(owner);
    if (names.length > 1)
      return {
        kind: "volume" as const,
        call,
        volumes: names.map((title, i) => ({
          title,
          id: String(i + 1),
          count: owner.chapters.filter((c) => c.volume === title).length,
        })),
      };
  }
}
export type WritingDecision = Exclude<
  ReturnType<typeof prepareDecision>,
  undefined | { kind: "empty" }
>;
