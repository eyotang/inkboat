import { referenceUrl } from "./reference-root.mjs";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { fanqieOptions } from "../src/core/fanqie.ts";

const lines = readFileSync(
  new URL("src/config/rank-sources.ts", referenceUrl),
  "utf8",
).split("\n");
const records = lines
  .map((line) => line.trim())
  .filter((line) => line.startsWith('{"legacyId":'))
  .map((line) => JSON.parse(line.replace(/,$/, "")))
  .filter((row) => row.siteCode === "fanqie" && row.enabled === 1);
const names = new Map(
  records.filter((row) => row.code).map((row) => [row.legacyId, row.name]),
);
let count = 0;
for (const girl of [false, true])
  for (const kind of [2, 1]) {
    const expected = records
      .filter(
        (row) =>
          row.rankType === (kind === 2 ? "reading" : "new") &&
          row.url
            .split("/")
            .at(-1)
            .startsWith(girl ? "0_" : "1_"),
      )
      .map((row) => [
        row.url.split("/").at(-1),
        names.get(row.categoryLegacyId),
      ]);
    assert.deepEqual(
      fanqieOptions(girl, kind).map((row) => [row.code, row.category]),
      expected,
    );
    count += expected.length;
    console.log(
      girl ? "女频" : "男频",
      kind === 2 ? "阅读榜" : "新书榜",
      JSON.stringify(expected),
    );
  }
assert.equal(count, 74);
console.log("PASS", count, "Fanqie sources in reference order");
