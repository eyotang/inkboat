import { entityIndex } from "../entityHighlights.ts";
import type { Card } from "../cards.ts";

// The editor's name index also handles shared aliases and removed characters.
// Resolve every alias before spending the remaining context on descriptions.
export function completionCharacters(cards: Card[], context: string) {
  const index = entityIndex(
    cards.filter((c) => c.kind === "角色"),
    [],
  );
  const matches = new Set(index.scan(context).map((m) => m.group));
  if (!matches.size) return "";
  const lines = ["【角色资料】"];
  let left = 7000;
  const people = new Set<Card>();
  const id = (c: Card) =>
    c.title +
    "（角色 " +
    (c.materialId ?? c.node ?? cards.indexOf(c) + 1) +
    "）";
  function add(value: string) {
    if (value.length > left) return false;
    lines.push(value);
    left -= value.length;
    return true;
  }
  for (const group of matches) {
    const names = group.cards.map(id).join("、");
    if (
      add(
        "称呼「" +
          group.name +
          "」" +
          (group.cards.length > 1
            ? "有歧义，候选为" + names + "。不得自行认定或合并角色。"
            : "对应 " + names + "。"),
      )
    )
      group.cards.forEach((c) => people.add(c));
  }
  for (const c of people) {
    if (c.character?.aliases?.length)
      add(id(c) + " 别名为" + c.character.aliases.join("、"));
  }
  for (const c of people) {
    const p = c.character;
    if (!p) continue;
    const detail = [
      p.appearance && "外貌 " + p.appearance,
      p.personality && "性格 " + p.personality,
      p.background && "背景 " + p.background,
      p.ability && "能力 " + p.ability,
    ]
      .filter(Boolean)
      .join("，");
    const limit = Math.min(600, left - id(c).length - 1);
    if (detail && limit > 20)
      add(id(c) + " " + detail.slice(0, limit).replace(/[\uD800-\uDBFF]$/, ""));
  }
  return lines.join("\n");
}
