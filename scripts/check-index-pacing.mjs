// Run against a local build of the reference summarize function, via JSON lines.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { summarize } from "../src/core/indexPacing.ts";
let seed = 106;
const rand = (n) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return (seed >>> 8) % n;
};
const kinds = ["反转", "惊喜", "危机", "揭秘", "悬念", "回报"];
const kind = () => kinds[rand(kinds.length)];
const cases = Array.from({ length: 512 }, (_, i) => {
  let no = 0;
  return Array.from({ length: i % 83 }, () => {
    no += rand(9) ? 1 : 2;
    if (!rand(4)) return { no, indexed: false };
    const payoffCount = rand(3) ? 0 : 1 + rand(5);
    return {
      no,
      indexed: true,
      payoffCount,
      payoffTypes: Array.from({ length: payoffCount }, kind),
      info: rand(15),
      endHook: rand(3) ? { type: kind() } : null,
    };
  });
});
const r = spawnSync(process.argv[2], [], {
  input: cases.map((c) => JSON.stringify(c)).join("\n"),
  encoding: "utf8",
  maxBuffer: 8000000,
});
if (r.error) throw r.error;
assert.equal(r.status, 0, r.stderr);
const results = r.stdout
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
assert.equal(results.length, cases.length);
cases.forEach((c, i) =>
  assert.deepEqual(
    summarize(
      c.map(({ no, indexed, ...card }) => ({
        no,
        card: indexed ? card : undefined,
      })),
    ),
    results[i],
  ),
);
console.log(
  "PASS",
  cases.length,
  "reference summaries,",
  cases.reduce((n, c) => n + c.length, 0),
  "chapter positions",
);
