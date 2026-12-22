import type { Library } from "./library.ts";
import { workflowCards } from "./workflowSettings.ts";
import { indexMaterials } from "./materialIndex.ts";

// The wizard kept the same source twice (notes and settings) and projected
// structured entries into local cards. A subsequent edit pins the agent ID
// derived from the original card, even across renames. The prompt should
// include the new card once, not the superseded wizard copy as well.
export function currentLoreSettings(book: Library["books"][number]) {
  const source = book.prosePlan?.settings ?? "";
  const edited = book.cards.filter(
    (c) =>
      c.referenceId === undefined &&
      c.materialId !== undefined &&
      (c.kind === "角色" || c.kind === "设定"),
  );
  if (
    !edited.length ||
    book.archive ||
    !source ||
    book.notes.trim() !== source.trim()
  )
    return source;
  const parts = source.split(/(?=^【[^】\n]+】[ \t]*\r?\n)/gm);
  return parts
    .map((part, i) => {
      const heading =
        part.match(/^【(角色卡|世界背景|核心设定)】[ \t]*\r?\n/)?.[0] ?? "";
      if (!heading && (i || part.startsWith("【"))) return part;
      const key = heading.includes("角色卡")
        ? "characters"
        : heading.includes("核心设定")
          ? "coreSetting"
          : "settings";
      const text = part.slice(heading.length);
      const title =
        key === "characters"
          ? "角色姓名"
          : key === "coreSetting"
            ? "核心设定"
            : "世界背景";
      if (!text.startsWith(title + "：")) return part;
      const blocks = text.split(new RegExp("(?=^" + title + "：)", "gm"));
      const rows = workflowCards({ outline: "", settings: "", [key]: text });
      if (
        !rows.length ||
        blocks.length !== rows.length ||
        new Set(rows.map((c) => c.title)).size !== rows.length
      )
        return part;
      const references = indexMaterials(
        {
          ...book,
          chapters: [],
          volumeNames: [],
          materials: undefined,
          stories: undefined,
          cards: rows,
        },
        rows,
      );
      const rest = blocks.filter((_, index) => {
        const original = rows[index];
        const id = references.find((r) => r.card === original)?.id;
        const matches = edited.filter(
          (c) => c.kind === original.kind && String(c.materialId) === id,
        );
        // A matching title alone may refer to an independent handwritten note.
        return matches.length !== 1;
      });
      return rest.length ? heading + rest.join("") : "";
    })
    .join("");
}
