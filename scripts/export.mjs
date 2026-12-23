import { readFileSync, writeFileSync } from "node:fs";
import { decode } from "../src/core/library.ts";
const [, , src, to] = process.argv;
if (!src || !to) throw Error("node scripts/export.mjs library.json new.txt");
const { books } = decode(readFileSync(src, "utf8"));
writeFileSync(
  to,
  books
    .map((b) =>
      [
        b.name,
        b.notes,
        ...b.chapters.map((c) => [c.volume, c.title, c.body].join("\n")),
      ].join("\n\n"),
    )
    .join("\n\n"),
  { flag: "wx", mode: 0o600 },
);
