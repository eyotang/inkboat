import { referenceUrl } from "./reference-root.mjs";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { bottomGap, followCaret } from "../src/core/typewriter.ts";
const file = new URL(
  "src/views/Writing/composables/useTypewriterScroll.ts",
  referenceUrl,
);
const source = readFileSync(file, "utf8");
const start = source.indexOf("export interface TypewriterGeometry"),
  end = source.indexOf("interface CaretEditorLike");
if (start < 0 || end <= start) throw Error("参考版基准线函数边界已变化");
const ref = await import(
  "data:text/javascript," +
    encodeURIComponent(stripTypeScriptTypes(source.slice(start, end)))
);
let gaps = 0,
  positions = 0,
  wrongGap = 0,
  wrongPosition = 0;
for (const value of [40, 50, 60, 70]) {
  const ratio = value / 100;
  for (let h = 300; h < 912; h += 0.5) {
    gaps++;
    if (bottomGap(h, value) !== ref.typewriterBottomGap(h, ratio)) wrongGap++;
    for (const y of [0, 100, 200.5, 600, 601.5, 1200])
      for (const offset of [0, 37.5]) {
        positions++;
        const delta = ref.typewriterScrollDelta({
          caretBottom: y - offset,
          containerTop: 0,
          containerHeight: h,
          ratio,
        });
        if (followCaret(offset, h, 1200, y, value) !== offset + delta)
          wrongPosition++;
      }
  }
}
console.log({ gaps, positions, wrongGap, wrongPosition });
if (wrongGap || wrongPosition) process.exitCode = 1;
