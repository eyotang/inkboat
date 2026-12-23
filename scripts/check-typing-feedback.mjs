import { referenceRoot, referenceUrl } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
function reviewed(file, start, end, hash) {
  const source =
    readFileSync(
      new URL("src/" + file, referenceUrl),
      "utf8",
    )
      .split("\n")
      .slice(start - 1, end)
      .join("\n") + "\n";
  assert.equal(createHash("sha256").update(source).digest("hex"), hash);
  return source;
}
import { typingBurst } from "../src/core/typingBurst.ts";
import { themes } from "../src/core/skin.ts";
import { mkdirSync, writeFileSync } from "node:fs";
const root = "views/Writing/";
const original = stripTypeScriptTypes(
  reviewed(
    root + "composables/useTypingFeedback.ts",
    213,
    380,
    "3cb04bf2258ef13dee3c25863f1fef46f7f232986f784dccee70d4cdaffff2bc",
  ),
);
const css = reviewed(
  root + "index.scss",
  708,
  809,
  "c60fb8495e9d0d80b8520cff51e6eb5c975226dd0316e72394677050d37be469",
);
const names = ["splash", "ripple", "mist", "fire", "cheer"];
const host = readFileSync("tests/TypingFeedbackHost.fixture", "utf8");
const numbers = (key) =>
  host
    .match(new RegExp("const " + key + " = \\[([^\\]]+)\\]"))[1]
    .split(",")
    .filter((v) => v.trim())
    .map(Number);
const samples = numbers("samples"),
  times = numbers("times");
const styles = readFileSync(referenceRoot + "/src/styles/themes.scss", "utf8");
const palette = (index) =>
  Object.fromEntries(
    ["ink-main", "state-warning", "state-danger", "ink-accent", "chart-ai"].map(
      (key) => [
        key,
        [
          ...styles.matchAll(
            new RegExp("--" + key + ": (#[0-9A-Fa-f]{6});", "g"),
          ),
        ][index][1].toLowerCase(),
      ],
    ),
  );
const coords = { left: 80, bottom: 129 };
const editor = {
  value: {
    state: { selection: { from: 1 } },
    view: { coordsAtPos: () => coords },
  },
};
const typingEffect = {},
  particlesContainerRef = {},
  MathRef = Object.create(Math);
const draw = runInNewContext(original + "\n;triggerVisual", {
  editor,
  typingEffect,
  particlesContainerRef,
  document: {
    createElement: () => ({
      style: {},
      animate(frames, options) {
        this.frames = frames;
        this.options = options;
        return {};
      },
    }),
  },
  Math: MathRef,
  setTimeout() {},
  console: {
    error(e) {
      throw Error(e);
    },
  },
});
let count = 0;
for (const [index, theme] of Object.values(themes).entries()) {
  const colors = palette(index);
  for (const kind of names)
    for (let i = 0; i < 100; i++) {
      const randoms = Array.from(
        { length: 21 },
        (_, j) => ((i * 37 + j * 43) % 100) / 100,
      );
      let n = 0;
      MathRef.random = () => randoms[n++];
      const nodes = [];
      typingEffect.value = kind;
      particlesContainerRef.value = { appendChild: (e) => nodes.push(e) };
      draw();
      const used = n;
      n = 0;
      const b = typingBurst(kind, theme, MathRef.random);
      assert.equal(n, used);
      assert.equal(
        nodes.length,
        kind === "fire" ? 3 : kind === "splash" ? 4 : 1,
      );
      for (const [j, el] of nodes.entries()) {
        const s = el.style;
        if (kind === "splash") {
          const d = b.drops[j];
          assert.equal(s.width, d.size + "px");
          assert.equal(
            el.frames[1].transform,
            "translate(" + d.dx + "px, " + d.dy + "px)",
          );
          assert.equal(el.options.duration, b.duration);
          assert.equal(b.ink, colors["ink-main"]);
        } else if (kind === "fire") {
          const f = b.flames[j];
          assert.equal(s.left, 80 + f.x + "px");
          assert.equal(s.top, 124 + f.y + "px");
          assert.equal(s.width, f.width + "px");
          assert.equal(s.height, f.height + "px");
          assert.equal(el.options.duration, f.duration);
          assert.equal(
            el.frames[1].transform,
            "translate(" + f.sway * 0.2 + "px, -10px) rotate(45deg) scale(1.2)",
          );
          assert.equal(
            el.frames[2].transform,
            "translate(" +
              f.sway +
              "px, -" +
              f.rise +
              "px) rotate(" +
              (45 + f.sway) +
              "deg) scale(0)",
          );
        } else if (kind === "cheer") {
          assert.equal(el.innerText, b.text);
          assert.equal(colors[s.color.slice(6, -1)], b.color);
          assert.equal(s.fontSize, b.size + "px");
          assert.equal(el.options.duration, b.duration);
          assert.equal(
            el.frames[2].transform,
            "translate(calc(-50% + " + b.side + "px), -80px) scale(1)",
          );
        } else {
          assert.equal(s.left, "80px");
          assert.equal(s.top, "124px");
          assert.ok(
            css.includes(
              "animation: " +
                (kind === "ripple" ? "rippleStrong 0.7s" : "mistFade 1s"),
            ),
          );
          assert.equal(b.duration, kind === "ripple" ? 700 : 1000);
        }
      }
      count++;
    }
}
console.log(
  "PASS",
  count,
  "parameter sets across four themes and five effects",
);
const out = ".tools/typing-feedback-preview";
mkdirSync(out, { recursive: true });
for (const [key, index, background] of [
  ["light", 0, "#fbfaf6"],
  ["dark", 3, "#22211d"],
]) {
  const props = Object.entries(palette(index))
    .map(([k, v]) => "--" + k + ":" + v)
    .join(";");
  const html = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline';script-src 'unsafe-inline'"><style>
body{margin:0;background:${background};${props};color:var(--ink-main);font:18px/1.5 system-ui}
label{position:absolute} ${css}
</style><body><script>
${original}
const typingEffect={},editor={value:{state:{selection:{from:1}},view:{coordsAtPos:()=>({left:80,bottom:129})}}},particlesContainerRef={};
const samples=${JSON.stringify(samples)}, times=${JSON.stringify(times)};
function label(x,y,s){const el=document.createElement("label");el.style.left=x+"px";el.style.top=y+"px";el.innerText=s;document.body.appendChild(el)}
label(28,24,"参考版原始样式");
times.forEach((ms,i)=>label(214+i*164,24,ms+" ms"));
${JSON.stringify(names)}.forEach((value,j)=>{
label(28,141+159*j,["挥毫泼墨","墨纹涟漪","云烟缭绕","真实烈焰","文字鼓励"][j]);
times.forEach((ms,i)=>{
 let n=0;Math.random=()=>samples[n++];
 const el=document.createElement('div');el.className='particles-container';el.style.cssText="left:"+(168+i*164)+"px;top:"+(75.5+j*159)+"px;width:164px;height:158px";
 document.body.appendChild(el);particlesContainerRef.value=el;typingEffect.value=value;triggerVisual();
 for(const a of el.getAnimations({subtree:true})){a.onfinish=null;a.pause();a.currentTime=ms;}
});
});
</script>`;
  writeFileSync(
    out + "/ew-" + key + ".html",
    html.replace(
      "const typingEffect={}",
      "const setTimeout=()=>{},typingEffect={}",
    ),
  );
}
