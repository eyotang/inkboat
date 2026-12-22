import { test } from "node:test";
import assert from "node:assert/strict";
import { decode, initial } from "../src/core/library.ts";
import { chapterPrompt } from "../src/core/workflowMaterials.ts";
import { workflowCards } from "../src/core/workflowSettings.ts";
import { indexMaterials } from "../src/core/materialIndex.ts";
import { currentLoreSettings } from "../src/core/writingLoreSettings.ts";
import {
  loreForm,
  loreGroup,
  loreGroups,
  loreItems,
  loose,
  writeLore,
  removeLore,
  lorePrompt,
  assignGroup,
} from "../src/core/writingLore.ts";

function generated() {
  const data = initial(),
    b = data.books[0];
  const src = {
    settings: "世界背景：浮港\n旧港烧毁",
    characters:
      "角色姓名：阿烛\n背景：山林长大\n\n角色姓名：船长\n背景：出身海岛",
    outline: "",
  };
  const settings =
    src.settings + "\n\n【角色卡】\n" + src.characters + "\n\n【故事线】\n逐浪";
  b.notes = settings;
  b.prosePlan = {
    settings,
    perspective: "第三人称",
    targetWords: "2000",
    chapterTargetWords: "1000",
    volumes: [{ title: "第一卷", summary: "旧港", chapterCount: 1 }],
  };
  b.cards.push(...workflowCards(src));
  b.chapters[0].prosePlan = { summary: "抵达浮港", detail: "", expanded: true };
  return data;
}
test("建书时成对保存的原始卡片按稳定编号识别，改名和世界观更正后生成只读最新版本", () => {
  const data = generated(),
    b = data.books[0],
    raw = b.notes;
  const [w, c] = b.cards;
  for (const row of indexMaterials(b, b.cards))
    if (row.card && row.card !== b.cards[2])
      row.card.materialId = Number(row.id);
  writeLore(
    b,
    "世界",
    w,
    { ...loreForm(b, "世界", w), content: "港口完好" },
    loose,
  );
  writeLore(
    b,
    "角色",
    c,
    { ...loreForm(b, "角色", c), title: "银烛", background: "潮水中长大" },
    loose,
  );
  const saved = decode(JSON.stringify(data)).books[0];
  const prompt = chapterPrompt(saved, saved.chapters[0]);
  assert.match(prompt, /港口完好/);
  assert.match(prompt, /银烛/);
  assert.match(prompt, /潮水中长大/);
  assert.doesNotMatch(prompt, /旧港烧毁|阿烛|山林长大/);
  assert.match(prompt, /逐浪/);
  assert.match(prompt, /出身海岛/);
  assert.equal(saved.notes, raw);
  assert.equal(saved.prosePlan.settings, raw);
  const rows = indexMaterials(saved, saved.cards);
  assert.equal(
    rows.find((r) => r.id === String(c.materialId)).fields.name,
    "银烛",
  );
  removeLore(saved, saved.cards[1]);
  assert.doesNotMatch(chapterPrompt(saved, saved.chapters[0]), /银烛|山林长大/);
});
test("缺少稳定编号、同名不同源或作者另有手写笔记时不遗漏原文", () => {
  const b = generated().books[0];
  b.cards[1].title = "银烛";
  assert.equal(currentLoreSettings(b), b.notes);
  b.cards[0].materialId = -123;
  assert.equal(currentLoreSettings(b), b.notes);
  b.cards[1].title = "阿烛";
  b.cards[1].materialId = Number(
    indexMaterials(b, b.cards).find((r) => r.card === b.cards[1]).id,
  );
  b.notes = "作者另有手写记录";
  assert.equal(currentLoreSettings(b), b.prosePlan.settings);
  assert.match(chapterPrompt(b, b.chapters[0]), /作者另有手写记录/);
});
test("分组按实体和编号区分，同名分组、别名、旧 HTML、关系元数据往返不丢失", () => {
  const data = generated(),
    b = data.books[0],
    c = b.cards[1];
  b.materials = {
    groups: [
      { entity: "character", title: "山海", id: 1 },
      { entity: "character", title: "山海", id: 2 },
      { entity: "world_setting", title: "山海", id: 1 },
    ],
  };
  c.material = { relations: [{ to: 8, id: 9, type: "友人" }] };
  c.character.voice = "尾音轻";
  assignGroup(c, loreGroups(b, "角色")[1]);
  assert.equal(loreGroup(b, "角色", c).key, "id:2");
  writeLore(
    b,
    "角色",
    c,
    {
      ...loreForm(b, "角色", c),
      aliases: "灯、灯，阿烛、阿舟",
      tags: "引路,引路、访客",
    },
    loreGroup(b, "角色", c),
  );
  const w = b.cards[0];
  w.content = "<p>旧港 <strong>钟楼</strong></p>";
  writeLore(b, "世界", w, { ...loreForm(b, "世界", w), type: 2 }, loose);
  const [world, saved] = decode(JSON.stringify(data)).books[0].cards;
  assert.equal(world.content, w.content);
  assert.equal(world.world.type, 2);
  assert.equal(saved.material.groupId, "2");
  assert.deepEqual(saved.material.relations, c.material.relations);
  assert.deepEqual(saved.character.aliases, ["灯", "阿舟"]);
  assert.deepEqual(saved.character.tags, ["引路", "访客"]);
  assert.equal(saved.character.voice, "尾音轻");
});
test("世界要点镜像不重复，其他设定标题相同也不会误删", () => {
  const b = generated().books[0];
  b.prosePlan.worldItems = ["港湾", "灯塔"];
  const card = {
    kind: "设定",
    title: "世界观要点",
    removed: false,
    content: "1. 港湾\n2. 灯塔",
  };
  b.cards.push(card);
  assert.equal(loreItems(b, "世界").length, 2);
  writeLore(
    b,
    "世界",
    card,
    { ...loreForm(b, "世界", card), content: "海岛" },
    loose,
  );
  assert.equal(b.prosePlan.worldItems, undefined);
  b.prosePlan.worldItems = ["山林"];
  removeLore(b, card);
  assert.deepEqual(b.prosePlan.worldItems, ["山林"]);
});
test("角色提示词只包含本字段，采用本机自定义指令与采样温度", () => {
  const b = generated().books[0],
    f = loreForm(b, "角色", b.cards[1]);
  const p = lorePrompt({ ...f, voice: "不外发" }, "background", {
    "reference-polish.backgroundTask": { text: "一句话", temperature: 0.34 },
  });
  assert.match(p.input, /山林长大/);
  assert.match(p.input, /一句话/);
  assert.doesNotMatch(p.input, /不外发|旧港烧毁/);
  assert.equal(p.temperature, 0.34);
});
