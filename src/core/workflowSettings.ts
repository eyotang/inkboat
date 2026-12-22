import type { Card } from "./cards.ts";
import { readOutline } from "./planOutline.ts";
import { emptyStories, newLine, type Stories } from "./stories.ts";

type SettingText = {
  settings: string;
  coreSetting?: string;
  characters?: string;
  storylines?: string;
};
type Settings = SettingText & { outline: string };
type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row =>
  !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter(isRow) : []);
const values = (v: unknown) =>
  Array.isArray(v) ? v.map(text).filter(Boolean).join("、") : text(v);
const lines = (items: unknown[]) => items.map(text).filter(Boolean).join("\n");
const labelled = (key: string, v: unknown) =>
  values(v) ? key + "：" + values(v) : "";
const keywords = (v: string) => v.split(/[、,，\s]+/).filter(Boolean);
const systems = { 力量体系: 4, 能力体系: 2, 世界机制: 5, 资源体系: 3 } as const;
const coreFields = ["cultivation", "ability", "mechanics", "resources"];
function sections(core: Row) {
  return Object.keys(systems)
    .flatMap((title, index) => {
      const source = core[coreFields[index]];
      if (!isRow(source)) return [];
      const content = lines([
        source.intro,
        ...rows(source.realms).map(
          (r, i) => i + 1 + ". " + text(r.name) + "：" + text(r.desc),
        ),
        source.more,
        ...["innate", "acquired"].map((k, i) => {
          const ability = source[k];
          return isRow(ability)
            ? labelled(
                text(ability.title) || (i ? "后天" : "先天"),
                ability.desc,
              )
            : "";
        }),
        labelled("能力维度", source.dimensions),
        ...rows(source.items).map((r) =>
          [text(r.title), text(r.desc)].filter(Boolean).join("："),
        ),
      ]);
      return content ? ["核心设定：" + title + "\n" + content] : [];
    })
    .join("\n\n");
}
// The four editors are the source of truth, including after a hand edit.
// Keep semantic labels in plain text so no hidden copy of a deleted actor or
// old setting can reappear in the created book.
export function readWorkflowSettings(raw: string): SettingText | undefined {
  const body = raw
    .trim()
    .replace(/^<think>[\s\S]*?<\/think>\s*/i, "")
    .replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/i, "$1")
    .trim();
  if (!body.startsWith("{")) return;
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return;
  }
  if (!isRow(value)) return;
  const source = isRow(value.setting) ? value.setting : value;
  if (
    !Array.isArray(source.worldCards) ||
    !isRow(source.core) ||
    !Array.isArray(source.characters) ||
    !Array.isArray(source.storylines)
  )
    return;
  const settings = rows(source.worldCards)
    .map((c) =>
      lines([
        labelled("世界背景", c.title),
        c.content,
        ...(Array.isArray(c.bullets)
          ? c.bullets
              .map(text)
              .filter(Boolean)
              .map((s) => "· " + s)
          : []),
        labelled("标签", c.tags),
      ]),
    )
    .filter(Boolean)
    .join("\n\n");
  const coreSetting = sections(source.core);
  const characters = rows(source.characters)
    .map((c) =>
      lines([
        labelled("角色姓名", c.name),
        labelled("别名", c.aliases),
        labelled("性别", c.gender),
        labelled("身份", c.identity),
        labelled("背景", c.background),
        labelled("关键词", c.keywords),
        labelled("动机", c.motivation),
        labelled("定位", c.badge),
      ]),
    )
    .filter(Boolean)
    .join("\n\n");
  const storylines = rows(source.storylines)
    .map((c) =>
      lines([
        labelled("故事线", c.title),
        c.desc,
        labelled("关键事件", c.keyEvent),
      ]),
    )
    .filter(Boolean)
    .join("\n\n");
  if (settings || coreSetting || characters || storylines)
    return { settings, coreSetting, characters, storylines };
}

function blocks(raw: string | undefined, label: string) {
  const input = (raw ?? "").replace(/\r\n/g, "\n");
  const heads = [
    ...input.matchAll(new RegExp("^" + label + "[：:][ \\t]*([^\\n]*)", "gm")),
  ];
  return heads.flatMap((h, i) => {
    const title = h[1].trim();
    const content = input
      .slice(h.index! + h[0].length, heads[i + 1]?.index)
      .trim();
    return title ? [{ title, content }] : [];
  });
}
function field(raw: string, name: string) {
  return (
    new RegExp("^" + name + "[：:][ \\t]*([^\\n]*)", "m")
      .exec(raw)?.[1]
      ?.trim() ?? ""
  );
}
function current(p: SettingText) {
  const parsed = readWorkflowSettings(p.settings);
  return parsed
    ? {
        ...parsed,
        ...(p.coreSetting !== undefined ? { coreSetting: p.coreSetting } : {}),
        ...(p.characters !== undefined ? { characters: p.characters } : {}),
        ...(p.storylines !== undefined ? { storylines: p.storylines } : {}),
      }
    : p;
}

export function workflowCards(p: Settings): Card[] {
  const data = current(p);
  const cards: Card[] = [];
  const world = (title: string, content: string, type = 5) => {
    if (content)
      cards.push({
        kind: "设定",
        title,
        content,
        world: { type },
        removed: false,
      });
  };
  const items = readOutline(p.outline).worldItems;
  if (Array.isArray(items))
    world(
      "世界观要点",
      items
        .map(text)
        .filter(Boolean)
        .map((v, i) => i + 1 + ". " + v)
        .join("\n"),
    );
  for (const c of blocks(data.settings, "世界背景")) world(c.title, c.content);
  for (const c of blocks(data.coreSetting, "核心设定"))
    world(
      c.title,
      c.content,
      Object.hasOwn(systems, c.title)
        ? systems[c.title as keyof typeof systems]
        : 5,
    );
  for (const [i, c] of blocks(data.characters, "角色姓名").entries()) {
    const get = (name: string) => field(c.content, name);
    const gender = get("性别");
    const character = {
      aliases: Array.from(
        new Set(
          get("别名")
            .split(/[、,，;；]/)
            .map(text)
            .filter((s) => s && s !== c.title),
        ),
      ),
      tags: keywords(get("关键词")),
      role: i === 0 ? 0 : 1,
      gender: gender.includes("女") ? 0 : gender.includes("男") ? 1 : 2,
      personality: lines([
        labelled("身份", get("身份")),
        labelled("动机", get("动机")),
        get("身份与动机"),
      ]),
      background: get("背景"),
    };
    const content = c.content
      .split("\n")
      .filter(
        (s) =>
          !/^(?:别名|关键词|身份|动机|背景|身份与动机)[：:]/.test(s) &&
          !/^性别[：:]\s*(?:男|女|其他)\s*$/.test(s),
      )
      .join("\n")
      .trim();
    cards.push({
      kind: "角色",
      title: c.title,
      content,
      character,
      removed: false,
    });
  }
  return cards;
}

export function applyWorkflowSettings(
  book: { cards: Card[]; stories?: Stories },
  p: Settings,
) {
  book.cards.push(...workflowCards(p));
  const data = current(p);
  const stories = book.stories ?? emptyStories();
  for (const c of blocks(data.storylines, "故事线")) {
    const goal = field(c.content, "关键事件") || field(c.content, "目标");
    const summary = c.content
      .replace(/^(?:关键事件|目标)[：:][^\n]*$/gm, "")
      .trim();
    stories.storylines.push({
      ...newLine(stories, c.title),
      summary,
      goal,
      lineType: stories.storylines.length ? "branch" : "main",
    });
  }
  if (stories.storylines.length) book.stories = stories;
}
