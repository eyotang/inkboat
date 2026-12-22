import assert from "node:assert/strict";
import { test } from "node:test";
import {
  categories,
  nameCategories,
  nameConfig,
  nameRequest,
  namingPrompt,
  namingScene,
  namingSystem,
  parseNames,
  randomSurname,
} from "../src/core/naming.ts";
import { setPrompt, original } from "../src/core/prompts/markdown.ts";

test("取名器按原版 7 类字段顺序、默认值和可选条件生成用户消息", () => {
  const expected = [
    ["人物", "genderOrProp", "男性", "中性", "fixedSurname", 8],
    ["地点", "locationType", "城镇/都市", "秘境/副本", "suffix", 10],
    ["势力", "nature", "正道", "家族", "suffix", 10],
    ["招式", "skillType", "剑法", "内功心法", "attribute", 10],
    ["装备", "slot", "武器", "法宝", "material", 10],
    ["怪物", "species", "走兽", "亡灵", "trait", 10],
    ["道具", "itemType", "丹药", "奇物", "effect", 20],
  ];
  assert.equal(nameCategories.length, expected.length);
  for (const [i, id] of nameCategories.entries()) {
    const [label, key, first, last, field, limit] = expected[i];
    const c = categories[id];
    const config = nameConfig(id);
    assert.equal(c.limit, limit);
    assert.deepEqual(nameRequest(id, config).split("\n"), [
      "生成【" + label + "】名字。",
      "category：" + label,
      id === "person"
        ? "style：中国 · 现代（不参考）"
        : "style：中国风 · 古代/玄幻",
      key + "：" + first,
      "wordCount：2字",
      field + "：无",
      "requirements：无特殊要求",
    ]);
    const lines = nameRequest(id, {
      ...config,
      style: id === "person" ? "日本" : "克苏鲁",
      era: id === "person" ? "古代" : "未来/科幻",
      reference: "诗词",
      wordCount: 0,
      choice: Object.keys(c.choices).at(-1),
      fixed: "  霜 ",
      requirements: " 清冷 ",
    }).split("\n");
    assert.deepEqual(lines.slice(2), [
      id === "person"
        ? "style：日本 · 古代（参考诗词）"
        : "style：克苏鲁 · 未来/科幻",
      key + "：" + last,
      "wordCount：不限",
      field + "：霜",
      "requirements：清冷",
    ]);
  }
});

test("单复姓按原版字库抽取，空白分词去重、保序并截取前 12 个候选", () => {
  for (let i = 0; i < 80; i++) {
    assert.match(
      randomSurname("单姓"),
      /^[赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨]$/u,
    );
    assert.match(
      randomSurname("复姓"),
      /^(欧阳|太史|端木|上官|司马|东方|独孤|南宫|万俟|闻人|夏侯|诸葛)$/u,
    );
  }
  assert.deepEqual(parseNames("  潮生\t潮生\r\n  夜影 苍云\n云台　潮生  "), [
    "潮生",
    "夜影",
    "苍云",
    "云台",
  ]);
  assert.deepEqual(parseNames("  \n \t"), []);
  assert.deepEqual(parseNames("\x00"), []);
  const names = Array.from({ length: 16 }, (_, i) => "海" + i);
  assert.deepEqual(parseNames(names.join(" ")), names.slice(0, 12));
});

test("取名系统设定与温度共享提示词管理版本和恢复逻辑", () => {
  const edits = {};
  assert.equal(namingPrompt(edits).temperature, 0.9);
  assert.match(namingPrompt(edits).text, /名字之间用空格分隔/);
  setPrompt(edits, namingScene, namingSystem, {
    text: "以简洁为主",
    temperature: 0,
  });
  assert.equal(namingPrompt(edits).text, "以简洁为主");
  assert.equal(namingPrompt(edits).temperature, 0);
  assert.ok(edits["naming.system"].base);
  assert.throws(() =>
    setPrompt(edits, namingScene, namingSystem, {
      text: "校验",
      temperature: 2.1,
    }),
  );
  setPrompt(edits, namingScene, namingSystem, original(namingSystem));
  assert.deepEqual(edits, {});
});
