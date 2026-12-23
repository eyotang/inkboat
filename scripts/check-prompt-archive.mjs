import { referenceRoot } from "./reference-root.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import { stripTypeScriptTypes } from "node:module";
import { scenes, slotKey } from "../src/core/prompts/catalog.ts";
import { markdown } from "../src/core/prompts/markdown.ts";
import { initial } from "../src/core/library.ts";
import {
  exportArchive,
  importArchive,
  unpack,
} from "../src/exchange/archive.ts";
import { readPromptArchive } from "../src/exchange/promptArchive.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const src = (file) =>
  execFileSync("git", ["-C", referenceRoot, "show", rev + ":src/" + file], {
    encoding: "utf8",
  });
const code = src("storage/local-prompts.ts");
const api = vm.runInNewContext(
  stripTypeScriptTypes(
    (
      src("config/prompts/legacy-defaults.ts") +
      "\n" +
      code.slice(
        code.indexOf("const defaultHash"),
        code.indexOf("const applyParsed"),
      )
    ).replaceAll("export const ", "const "),
  ) + "\n;({serializePromptFile,parsePromptFile,sectionsToSlots})",
);
const docs = {},
  expected = {},
  incoming = {};
let slots = 0,
  temps = 0;
for (const file of scenes) {
  const texts = {},
    temperatures = {};
  for (const part of file.slots) {
    const key = slotKey(file.id, part.key);
    const text = part.defaultText.trim() + "\n补充要求 " + ++slots + "。";
    expected[key] = { text };
    texts[part.key] = text;
    if (part.defaultTemperature !== undefined) {
      const t = Number(((temps++ % 21) / 10).toFixed(1));
      expected[key].temperature = t;
      temperatures[part.key] = t;
    }
  }
  const name = file.name + ".md";
  docs[name] = markdown(file, expected);
  incoming["prompts/" + name] = new TextEncoder().encode(
    api.serializePromptFile(file, texts, temperatures),
  );
}
const fromOriginal = readPromptArchive(incoming);
assert.equal(fromOriginal.managed, 17);
const bytes = exportArchive(
  initial(),
  undefined,
  true,
  true,
  undefined,
  undefined,
  true,
  docs,
);
const a = unpack(bytes);
assert.equal(a.meta.includesPrompts, true);
const roundtrip = importArchive(bytes, "native").documents;
for (const f of scenes) {
  const parsed = api.parsePromptFile(roundtrip.docs[f.name + ".md"]);
  assert.equal(parsed.id, f.id);
  const values = api.sectionsToSlots(f, parsed.sections);
  for (const part of f.slots) {
    const k = slotKey(f.id, part.key);
    assert.equal(values.texts[part.key], expected[k].text);
    assert.equal(values.temps[part.key], expected[k].temperature);
    assert.equal(fromOriginal.edits[k].text, expected[k].text);
    assert.equal(fromOriginal.edits[k].temperature, expected[k].temperature);
  }
}
console.log(
  "PASS",
  rev,
  "original serializePromptFile → readPromptArchive and ZIP → original parsePromptFile/sectionsToSlots:",
  scenes.length,
  "scenes",
  slots,
  "slots",
  temps,
  "temperatures",
);
