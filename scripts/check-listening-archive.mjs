import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import vm from "node:vm";
import {
  captureListening,
  resolveListening,
} from "../src/core/listeningPosition.ts";
import { sentenceStarts, includesHeading } from "../src/core/reading.ts";
import { readListening } from "../src/exchange/listeningArchive.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const src = (file) =>
  execFileSync("git", ["-C", referenceRoot, "show", rev + ":src/" + file], {
    encoding: "utf8",
  })
    .replace(/^import [\s\S]*? from [^\n]+$/gm, "")
    .replaceAll("export ", "");
const api = vm.runInNewContext(
  stripTypeScriptTypes(
    [
      "config/listening.ts",
      "listening/text/chapter-script.ts",
      "storage/listening-position.ts",
    ]
      .map(src)
      .join("\n"),
  ) +
    "\n;({buildChapterScript,resolveResumeSegment,normalizeListeningSettings})",
);
let samples = 0;
for (const readTitle of [true, false])
  for (const text of [
    "第一句。第二句。第三句。",
    "\r\n　　潮生\r\n风来。\u200b夜深。\n\n\n\n潮落。",
    "“他说：‘小心！’”她往后退了半步。",
    "雨落……\n\n去吗？a;b；他问。",
    "甲".repeat(90) + "，" + "乙".repeat(120) + "。",
    "一。二。二。",
    "灯。\n  浪。",
    "甲".repeat(120) + "，乙。",
  ]) {
    const title = "潮生",
      chapter = { body: text, title, listen: 0 };
    const script = api.buildChapterScript({
      title,
      text,
      readTitle,
      chapterId: 2,
    });
    const starts = sentenceStarts(text, true);
    const heading = Number(includesHeading(text, title, readTitle));
    for (const [i, line] of script.segments.entries()) {
      chapter.listen = starts[i - heading] ?? 0;
      const point = captureListening(chapter, line.kind === "body", readTitle);
      assert.equal(point.signature, script.signature);
      assert.equal(point.charOffset, line.start);
      assert.equal(point.snippet, line.displayText.slice(0, 16));
      assert.equal(api.resolveResumeSegment(script, point), i);
      for (const row of [
        point,
        { ...point, signature: "older" },
        { ...point, signature: "older", snippet: "" },
      ]) {
        const at = resolveListening(chapter, row, readTitle);
        const expected = api.resolveResumeSegment(script, row);
        assert.equal(at.offset, starts[expected - heading] ?? 0);
        assert.equal(at.body, script.segments[expected].kind === "body");
        samples++;
      }
    }
  }
console.log("PASS", samples, "resume cases against", rev);
let n = 0;
for (const rate of [0.5, 1.25, 2, 6])
  for (const chapterGapMs of [0, 800, 2000])
    for (const sleepTimerDefault of ["off", "15", "30", "45", "60", "chapter"])
      for (const readChapterTitle of [true, false]) {
        const row = {
          rate,
          chapterGapMs,
          sleepTimerDefault,
          readChapterTitle,
          autoNextChapter: false,
          pitch: 1.15,
          volume: 0.65,
          cacheEnabled: false,
        };
        const cfg = api.normalizeListeningSettings(row);
        const { playback: p } = readListening(
          { "ew-listening-settings": JSON.stringify(row) },
          [],
        );
        assert.equal(p.preferences.rate, Math.round(cfg.rate * 180));
        assert.equal(p.audio.pitch, cfg.pitch);
        assert.equal(p.audio.volume, cfg.volume);
        assert.equal(p.audio.cache, cfg.cacheEnabled);
        assert.equal(p.options.title, cfg.readChapterTitle);
        assert.equal(p.options.continuous, cfg.autoNextChapter);
        assert.equal(p.options.gap, cfg.chapterGapMs);
        assert.equal(
          p.options.sleepDefault,
          { off: "关闭", chapter: "本章结束后" }[cfg.sleepTimerDefault] ??
            cfg.sleepTimerDefault + " 分钟",
        );
        n++;
      }
console.log("PASS", n, "playback preferences");
