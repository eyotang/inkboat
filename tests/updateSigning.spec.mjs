import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { digest, filenames } from "../scripts/package-native.mjs";
import { signUpdates } from "../scripts/sign-updates.mjs";

test("更新签名只接受匹配的私钥、有效摘要和四个对应的安装包", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "inkboat-sign-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const pem = privateKey.export({ type: "pkcs8", format: "pem" });
  const pub = publicKey
    .export({ type: "spki", format: "der" })
    .toString("base64");
  const sign = () => signUpdates(dir, "更新内容", pem, pub);
  assert.throws(() => signUpdates(dir, "", pem, "invalid"), /does not match/);
  for (const name of ["macos", "windows", "ubuntu", "omarchy"].flatMap(
    filenames,
  )) {
    const file = join(dir, name);
    writeFileSync(file, name);
    writeFileSync(file + ".sha256", digest(file));
  }
  const mac = join(dir, filenames("macos")[1]);
  writeFileSync(mac, "corrupt");
  assert.throws(sign, /Invalid checksum/);
  writeFileSync(mac, filenames("macos")[1]);
  sign();
  const raw = readFileSync(join(dir, "latest.json"));
  const sig = readFileSync(join(dir, "latest.json.sig"));
  assert.ok(verify(null, raw, publicKey, sig));
  const { platforms } = JSON.parse(raw);
  assert.equal(Object.keys(platforms).length, 4);
  assert.equal(platforms.macos.name, filenames("macos")[1]);
  assert.equal(platforms.windows.name, filenames("windows")[0]);
  raw[10] ^= 1;
  assert.equal(verify(null, raw, publicKey, sig), false);
});
