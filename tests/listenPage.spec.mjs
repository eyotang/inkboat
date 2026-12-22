import test from "node:test";
import assert from "node:assert/strict";
import {
  sentenceStarts,
  sentenceText,
  sentenceIndex,
  segment,
  controls,
} from "../src/core/reading.ts";

test("听书正文按句切分并回到存档偏移，不拆引号和代理对", () => {
  const first = "  他问：“去哪里？”\n";
  const rest = "甲".repeat(119) + "🌊" + "风".repeat(200) + "。\n[[rate 300]]";
  const text = first + rest;
  const starts = sentenceStarts(text);
  const sentences = starts.map((start, i) => {
    const line = sentenceText(text, starts, i);
    assert.ok(line.isWellFormed());
    assert.ok(line.length > 0 && line.length <= 120);
    assert.equal(sentenceIndex(starts, start), i);
    assert.equal(sentenceIndex(starts, start + 1), i);
    return line;
  });
  assert.equal(sentences[0], "他问：“去哪里？”");
  assert.equal(sentences[1], "甲".repeat(119));
  assert.equal(sentences.join(""), first.trim() + rest.replace("\n", ""));
  assert.equal(segment(sentences.at(-1), 0).value, "［［rate 300]]");
  assert.deepEqual(sentenceStarts("\n  \r\t"), []);
  assert.deepEqual(controls('{"continuous":false,"title":false,"gap":-2}'), {
    continuous: false,
    title: false,
    gap: 800,
  });
});

import { listenLayout } from "../src/core/listenLayout.ts";
import { includesHeading, mandarin, localSpeech } from "../src/core/reading.ts";
import { defaultSpeech, speechError } from "../src/core/speech.ts";
const phrases = (raw) => {
  const starts = sentenceStarts(raw);
  return starts.map((_, i) => sentenceText(raw, starts, i));
};
test("按原段落与内外层引号、双省略号分句，去除零宽符，位置保持原稿偏移", () => {
  const raw =
    "\ufeff  他低声说：“先别动。‘船到了！’你听……”他笑了。\r\n\r\n雾……海\u200b岸。\n她说：“出发”，于是启程。";
  assert.deepEqual(phrases(raw), [
    "他低声说：“先别动。‘船到了！’你听……”",
    "他笑了。",
    "雾……",
    "海岸。",
    "她说：“出发”，于是启程。",
  ]);
  assert.equal(sentenceStarts(raw)[3], raw.indexOf("海"));
  assert.equal(includesHeading("  第1章\n海岸。", "第1章", true), false);
  assert.equal(includesHeading("  \n", "前言", true), false);
  assert.equal(includesHeading("船。", "序", true), true);
  assert.equal(includesHeading("船。", "序", false), false);
});
test("长句优先在逗号断开，同段句子共行，跨行句子共用定位且换段重新缩进", () => {
  const raw = "雾。灯。\n" + "航".repeat(97) + "，" + "星".repeat(60) + "。";
  const starts = sentenceStarts(raw);
  assert.equal(phrases(raw)[2].length, 98);
  const layout = listenLayout(raw, starts, 760, 22);
  assert.deepEqual(layout.positions.slice(0, 3), [0, 0, 69.3]);
  assert.equal(layout.rows[0].pieces.length, 2);
  assert.equal(layout.rows[1].indent, 44);
  assert.equal(layout.rows[2].indent, 0);
  assert.equal(
    layout.rows.flatMap((x) => x.pieces).filter((x) => x.first).length,
    4,
  );
  assert.equal(
    layout.rows
      .flatMap((x) => x.pieces)
      .map((x) => x.text)
      .join(""),
    raw.replace("\n", ""),
  );
});
test("系统普通话九音色、倍速和云端超时边界", () => {
  assert.equal(mandarin.length, 9);
  for (const v of mandarin)
    for (const speed of [90, 135, 180, 225, 270, 315, 360])
      assert.equal(localSpeech("望海。", v, speed), "望海。");
  for (const speed of [89, 360.01, 361])
    assert.throws(() => localSpeech("望海。", mandarin[0], speed));
  for (const timeoutSeconds of [5, 60, 300])
    assert.equal(
      speechError({ ...defaultSpeech("openai"), timeoutSeconds }),
      "",
    );
  for (const timeoutSeconds of [4, 60.4, 301])
    assert.match(
      speechError({ ...defaultSpeech("openai"), timeoutSeconds }),
      /超时/,
    );
});
