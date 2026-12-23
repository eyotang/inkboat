import { referenceRoot } from "./reference-root.mjs";
import { execFileSync } from "node:child_process";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { mentionTokens } from "../src/core/agentMentions.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const source = execFileSync(
  "git",
  [
    "-C",
    referenceRoot,
    "show",
    rev + ":src/views/AgentPi/composer-menu.ts",
  ],
  { encoding: "utf8" },
);
const body = source
  .slice(
    source.indexOf("const escape ="),
    source.indexOf("export function findTokens"),
  )
  .replaceAll("export ", "");
const original = runInNewContext(
  stripTypeScriptTypes(body) + "\nfindMentionTokens",
);
const titles = [
  "回舟",
  "渡口 🌙",
  "春[潮]",
  "a*b?",
  "∆ + 2",
  "第一章：谁在等船？",
  "$foo",
  "1.2",
  "(初见)",
  "/",
  "A|B",
  "秋\\水",
  "白露",
  "白露 渡",
];
const boundaries = [
  "",
  " ",
  "\n",
  "\t",
  "\r\n",
  "　",
  "\u00a0",
  "甲",
  "🛶",
  "，",
  "-",
  "@",
];
let count = 0,
  found = 0;
for (const title of titles)
  for (const a of boundaries)
    for (const b of boundaries) {
      const refs = [
        { kind: "chapter", id: 1, title },
        { kind: "breakdown", id: 3, title },
        { kind: "chapter", id: 2, title: "白露" },
      ];
      for (const text of [
        a + "@" + title + b,
        "🛶" + a + "@" + title + b + "\n@" + title + "  @白露",
      ]) {
        const expected = original(text, refs).map(
          ({ reference, start, end }) => ({ start, end, reference }),
        );
        const actual = mentionTokens(text, refs);
        assert.equal(JSON.stringify(actual), JSON.stringify(expected));
        count++;
        found += actual.length;
      }
    }
console.log(
  "PASS",
  rev,
  count,
  "drafts",
  found,
  "matching reference tokens and UTF-16 offsets",
);
