import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readStudyText } from "../src/exchange/documents.ts";
import { digest } from "../src/exchange/digest.ts";

const hash = text => createHash("sha256").update(text).digest("hex");
for (const unit of ["a", "汉", "😀", "  汉😀 "]) {
  test("reviewed scan preserves UTF-8 and old digest " + unit, () => {
    const raw = "A\n" + "a".repeat(4998) + "😀" + unit.repeat(13000) + "  \n\n";
    const {value, fingerprint} = readStudyText("x.pdf", raw, hash, "scan");
    assert.equal(value.chapters.map(c=>c.body).join(""),raw);
    for(const c of value.chapters) {
      assert.ok(c.body.isWellFormed());
      assert.ok(c.body.replace(/\s/g,"").length <= 5000);
    }
    assert.equal(fingerprint.sourceHash, digest(new TextEncoder().encode(raw)));
  });
}
