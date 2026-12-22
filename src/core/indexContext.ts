import type { PaceCard } from "./studyCheckpoint.ts";
// The reference library filters general titles before proposing character IDs.
const titles = new Set([
  "师父",
  "师傅",
  "师尊",
  "师兄",
  "师姐",
  "师弟",
  "师妹",
  "长老",
  "掌门",
  "宗主",
  "父亲",
  "母亲",
  "爸爸",
  "妈妈",
  "爷爷",
  "奶奶",
  "哥哥",
  "姐姐",
  "弟弟",
  "妹妹",
  "皇帝",
  "公主",
  "王爷",
  "少爷",
  "小姐",
  "老板",
  "主角",
  "反派",
  "众人",
  "路人",
  "管家",
  "侍卫",
  "老者",
  "少年",
  "少女",
  "男主",
  "女主",
  "系统",
  "黑衣人",
  "老人",
  "中年人",
  "青年",
  "女子",
  "男子",
  "少妇",
  "孩子",
  "小孩",
  "众弟子",
  "弟子",
  "掌柜",
  "伙计",
  "护卫",
  "将军",
  "大人",
  "陛下",
  "殿下",
  "夫人",
  "老爷",
  "先生",
  "医生",
  "老师",
  "同学",
  "队长",
  "敌人",
  "对手",
  "神秘人",
]);
type Thread = { threadId: string; kind: string; title: string };
export type IndexContext = {
  previousChapter: string;
  characters: { name: string; id: string; aliases: string[] }[];
  openThreads: Thread[];
};
function proper(name: string) {
  return Array.from(name).length >= 2 && !titles.has(name);
}
export function indexContext(names: string[] = []) {
  const project = [
    ...new Set(names.map((name) => name.trim()).filter(proper)),
  ].slice(0, 120);
  const counts = new Map<string, number>(),
    threads = new Map<string, Thread & { no: number }>();
  const distances: number[] = [];
  let previousChapter = "";
  function add(card: PaceCard | undefined, no: number) {
    previousChapter = card?.oneLine ?? "";
    if (!card?.document) return;
    let doc;
    try {
      doc = JSON.parse(card.document);
    } catch {
      return;
    }
    const found = new Set<string>();
    if (Array.isArray(doc?.events))
      for (const event of doc.events) {
        if (!Array.isArray(event?.characters)) continue;
        for (const c of event.characters) {
          if (typeof c?.name !== "string") continue;
          const name = c.name.trim();
          if (proper(name)) found.add(name);
        }
      }
    for (const n of found) counts.set(n, (counts.get(n) ?? 0) + 1);
    if (!Array.isArray(doc?.threads)) return;
    for (const [i, t] of doc.threads.entries()) {
      if (
        t?.action === "plant" &&
        typeof t.kind === "string" &&
        typeof t.text === "string"
      ) {
        const threadId = t.threadId || "t-" + card.key + "-" + (i + 1);
        if (typeof threadId === "string")
          threads.set(threadId, { threadId, kind: t.kind, title: t.text, no });
      } else if (t?.action === "payoff") {
        const prior = threads.get(t.threadId);
        if (prior) {
          distances.push(no - prior.no);
          threads.delete(t.threadId);
        }
      }
    }
  }
  function snapshot(): IndexContext {
    const ranked = [...counts]
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .map(([n]) => n);
    const characters = [...new Set([...project, ...ranked])]
      .slice(0, 120)
      .map((name) => ({ id: name, name, aliases: [] }));
    return {
      previousChapter,
      characters,
      openThreads: [...threads.values()]
        .slice(-40)
        .map(({ threadId, kind, title }) => ({ threadId, kind, title })),
    };
  }
  return { add, snapshot, distances };
}
