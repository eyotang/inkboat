export const worldTypes = [
  "地理位置",
  "势力宗门",
  "功法技能",
  "物品道具",
  "等级体系",
  "其他",
];
export type World = { type: number; group?: string };
export function validWorld(w: World) {
  return (
    !!w &&
    typeof w === "object" &&
    !Array.isArray(w) &&
    Number.isInteger(w.type) &&
    !!worldTypes[w.type] &&
    (w.group === undefined || typeof w.group === "string")
  );
}
export function worldInfo(w?: World) {
  return w ? [worldTypes[w.type], w.group].filter(Boolean).join(" · ") : "";
}
