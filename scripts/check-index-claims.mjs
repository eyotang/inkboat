import { referenceRoot } from "./reference-root.mjs";
// Compare traces against the pinned Rust grouping, priority and truncation
// logic. Feed eligible chapter events in SQL id order, without opening a DB.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { claimGroup, firstGroup, finishSlot } from "../src/core/indexRounds.ts";
const revision = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const source = (file) =>
  execFileSync(
    "git",
    [
      "-C",
      referenceRoot,
      "show",
      revision + ":src-tauri/src/" + file + ".rs",
    ],
    { encoding: "utf8" },
  ).split("\n");
const story = source("story_index");
const lines = (a, b) => story.slice(a - 1, b).join("\n");
const dir = mkdtempSync(".tools/claims112-");
const bin = join(dir, "compare");
writeFileSync(
  join(dir, "main.rs"),
  [
    "use std::io::{self,BufRead};",
    source("writing_host").find((line) =>
      line.startsWith("const REFERENCE_BATCH:"),
    ),
    lines(124, 142),
    `fn main(){
 let limit=REFERENCE_BATCH;
 for line in io::stdin().lock().lines(){
 let mut groups:Vec<(OutboxGroup,Vec<i64>)>=Vec::new();
 for (pos,raw) in line.unwrap().split_whitespace().enumerate(){
 let (book,chapter)=raw.split_once('/').unwrap();
 let id=pos as i64;
 let kind="chapter".to_string();
 let book_id=format!("breakdown:{book}");
 let chapter_id=Some(chapter.to_owned());`,
    lines(258, 280),
    lines(311, 311),
    ` println!("{}",groups.into_iter().map(|(g,_)|format!("{}/{}",g.book_id.trim_start_matches("breakdown:"),g.chapter_id.unwrap())).collect::<Vec<_>>().join(" "));
 }
}`,
  ].join("\n"),
);
execFileSync("rustc", ["--edition", "2021", join(dir, "main.rs"), "-o", bin]);
let seed = 112,
  mixed = 0,
  claimed = 0;
const random = (n) => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return (seed >>> 8) % n;
};
const inputs = [],
  results = [];
for (let i = 0; i < 1024; i++) {
  const books = Array.from({ length: 2 + random(6) }, (_, j) => {
    const size = 1 + random(13);
    return {
      book: 100 - j,
      queue: {
        version: 2,
        positions: Array.from({ length: size }, (_, k) => k + 1),
        cursor: 0,
        work: firstGroup(size),
      },
    };
  });
  let rows = books.flatMap((row) =>
    row.queue.positions.map((ch) => ({ id: row.book + "/" + ch, count: 0 })),
  );
  while (rows.length) {
    const { slots } = claimGroup(books);
    assert.ok(slots.length);
    if (new Set(slots).size > 1) mixed++;
    claimed += slots.length;
    inputs.push(
      rows.flatMap(({ id }) => (random(4) ? [id] : [id, id])).join(" "),
    );
    const batch = [];
    for (const [j, row] of slots.entries()) {
      const q = row.queue;
      const id = row.book + "/" + q.positions[q.cursor];
      batch.push(id);
      const target = rows.find((item) => item.id === id);
      const result = "ssseef"[random(6)];
      if (result === "s" || ++target.count >= 3)
        rows = rows.filter((item) => item !== target);
      finishSlot(
        q.work,
        q.positions.length,
        result,
        j === slots.length - 1 && q.work.jobs.length > 1,
      );
      q.cursor = q.work.jobs[0]?.index ?? q.positions.length;
    }
    results.push(batch.join(" "));
  }
}
const actual = execFileSync(bin, [], {
  input: inputs.join("\n") + "\n",
  encoding: "utf8",
  maxBuffer: 16 * 1024 * 1024,
})
  .trim()
  .split("\n");
assert.equal(actual.length, results.length);
results.forEach((row, i) =>
  assert.equal(row, actual[i], "claim " + i + " for " + inputs[i]),
);
console.log(
  "Reference " +
    revision +
    " story_index.rs lines 124-142, 258-280, 311 and writing_host.rs REFERENCE_BATCH",
);
console.log(
  "PASS 1024 synthetic multi-book queues,",
  results.length,
  "batches,",
  mixed,
  "mixed,",
  claimed,
  "chapter claims",
);
