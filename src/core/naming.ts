import { scenes, slotKey, type PromptEdits } from "./prompts/catalog.ts";
import { original } from "./prompts/markdown.ts";

export const namingScene = scenes.find((scene) => scene.id === "naming")!;
export const namingSystem = namingScene.slots.find((s) => s.key === "system")!;
export const namingPrompt = (edits: PromptEdits) =>
  edits[slotKey(namingScene.id, namingSystem.key)] ?? original(namingSystem);

export const nameCategories = [
  "person",
  "location",
  "faction",
  "skill",
  "equipment",
  "monster",
  "item",
] as const;
export type NameCategory = (typeof nameCategories)[number];

// The original UI uses short option labels, but the model receives the
// expanded labels and the category's own field names, in this order.
type Category = {
  label: string;
  group: string;
  choices: Record<string, string>;
  key: string;
  field: string;
  caption: string;
  example: string;
  limit: number;
  hint?: string;
};
export const categories: Record<NameCategory, Category> = {
  person: {
    label: "人物",
    group: "性别",
    choices: { 男: "男性", 女: "女性", 中性: "中性" },
    key: "genderOrProp",
    field: "fixedSurname",
    caption: "姓氏",
    example: "仅支持汉字",
    limit: 8,
    hint: "输入具体要求，如：性格冷酷，五行属火...",
  },
  location: {
    label: "地点",
    group: "地点类型",
    choices: {
      城镇: "城镇/都市",
      自然: "自然景观",
      宗门: "宗门/氏族",
      秘境: "秘境/副本",
    },
    key: "locationType",
    field: "suffix",
    caption: "包含字/后缀",
    example: "如：城、谷、峰、神域",
    limit: 10,
    hint: "输入具体描述，如：环境恶劣，终年积雪...",
  },
  faction: {
    label: "势力",
    group: "势力性质",
    choices: { 正道: "正道", 魔道: "魔道", 朝廷: "朝廷", 家族: "家族" },
    key: "nature",
    field: "suffix",
    caption: "势力后缀",
    example: "如：宗、派、盟、世家",
    limit: 10,
  },
  skill: {
    label: "招式",
    group: "功法类别",
    choices: { 剑法: "剑法", 刀法: "刀法", 拳掌: "拳掌", 内功: "内功心法" },
    key: "skillType",
    field: "attribute",
    caption: "核心属性",
    example: "如：火、雷、快、霸道",
    limit: 10,
  },
  equipment: {
    label: "装备",
    group: "装备部位",
    choices: { 武器: "武器", 防具: "防具", 饰品: "饰品", 法宝: "法宝" },
    key: "slot",
    field: "material",
    caption: "材质/品阶",
    example: "如：玄铁、神级、上古",
    limit: 10,
  },
  monster: {
    label: "怪物",
    group: "种族分类",
    choices: { 走兽: "走兽", 飞禽: "飞禽", 水族: "水族", 亡灵: "亡灵" },
    key: "species",
    field: "trait",
    caption: "特殊特征",
    example: "如：九头、变异、剧毒",
    limit: 10,
  },
  item: {
    label: "道具",
    group: "物品类别",
    choices: { 丹药: "丹药", 符篆: "符篆", 材料: "材料", 奇物: "奇物" },
    key: "itemType",
    field: "effect",
    caption: "功效/用途",
    example: "如：疗伤、隐身、提升修为",
    limit: 20,
    hint: "输入具体要求...",
  },
};

export const regions = ["中国", "西方", "日本"];
export const personEras = ["现代", "古代"];
export const references = ["不参考", "诗词"];
export const styles = ["中国风格", "西方奇幻", "日式和风", "克苏鲁"];
export const eras = ["古代/玄幻", "现代/都市", "未来/科幻"];
export function nameConfig(category: NameCategory) {
  return {
    style: (category === "person" ? regions : styles)[0],
    era: (category === "person" ? personEras : eras)[0],
    reference: references[0],
    choice: Object.keys(categories[category].choices)[0],
    wordCount: 2,
    fixed: "",
    requirements: "",
  };
}
export type NameConfig = ReturnType<typeof nameConfig>;

const surnames = {
  单姓: Array.from("赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨"),
  复姓: "欧阳 太史 端木 上官 司马 东方 独孤 南宫 万俟 闻人 夏侯 诸葛".split(
    " ",
  ),
};
export function randomSurname(type: keyof typeof surnames) {
  const pool = surnames[type];
  return pool[Math.floor(Math.random() * pool.length)];
}

export function nameRequest(id: NameCategory, config: NameConfig) {
  const c = categories[id];
  const style =
    id === "person"
      ? config.style +
        " · " +
        config.era +
        "（" +
        (config.reference === "诗词" ? "参考诗词" : "不参考") +
        "）"
      : (config.style === "中国风格" ? "中国风" : config.style) +
        " · " +
        config.era;
  return [
    "生成【" + c.label + "】名字。",
    "category：" + c.label,
    "style：" + style,
    c.key + "：" + c.choices[config.choice],
    "wordCount：" + (config.wordCount ? config.wordCount + "字" : "不限"),
    c.field + "：" + (config.fixed.trim() || "无"),
    "requirements：" + (config.requirements.trim() || "无特殊要求"),
  ].join("\n");
}

export function parseNames(text: string) {
  const names = new Set<string>();
  for (const match of text.matchAll(/\S+/gu)) {
    const name = match[0].replace(/[\x00-\x1f\x7f]/g, "");
    if (name) names.add(name);
    if (names.size === 12) break;
  }
  return [...names];
}
