import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { digest, filenames } from "../scripts/package-native.mjs";
import { updateNudge } from "../src/core/release.ts";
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
  assert.throws(() => signUpdates(dir, "更新内容", pem, pub, {id:"empty"}), /Invalid update reminder/);
  signUpdates(dir, "更新内容", pem, pub, {id:"urgent",maxVersion:"1.0.2"});
  const raw = readFileSync(join(dir, "latest.json"));
  const sig = readFileSync(join(dir, "latest.json.sig"));
  assert.ok(verify(null, raw, publicKey, sig));
  assert.equal(updateNudge(raw.toString(), "1.0.2"), "urgent");
  assert.equal(updateNudge(raw.toString(), "1.0.3"), undefined);
  const { platforms } = JSON.parse(raw);
  assert.equal(Object.keys(platforms).length, 4);
  assert.equal(platforms.macos.name, filenames("macos")[1]);
  assert.equal(platforms.windows.name, filenames("windows")[0]);
  raw[10] ^= 1;
  assert.equal(verify(null, raw, publicKey, sig), false);
});

test("同步清单要求稳定标签、签名和每个平台的远端附件摘要均匹配", async (t) => {
  const { verifyFeed } = await import("../scripts/verify-update-feed.mjs");
  const { createHash } = await import("node:crypto");
  const dir = mkdtempSync(join(tmpdir(), "inkboat-feed-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const names = ["macos", "windows", "ubuntu", "omarchy"].flatMap(filenames);
  for (const name of names) {
    const file = join(dir, name);
    writeFileSync(file, name);
    writeFileSync(file + ".sha256", digest(file));
  }
  signUpdates(dir, "验签", privateKey.export({type:"pkcs8",format:"pem"}),
    publicKey.export({type:"spki",format:"der"}).toString("base64"));
  const load = name => readFileSync(join(dir, name));
  const raw = load("latest.json"), sig = load("latest.json.sig");
  const { version } = JSON.parse(raw);
  const release = {
    tag_name: "v" + version, draft: false, prerelease: false,
    assets: [...names, "latest.json", "latest.json.sig"].map(name => ({
      name, state: "uploaded", size: load(name).length,
      digest: "sha256:" + createHash("sha256").update(load(name)).digest("hex"),
    })),
  };
  const check = changes => verifyFeed({...release, ...changes}, raw, sig, publicKey);
  assert.equal(check({}), version);
  for (const invalid of [{draft:true},{prerelease:true},{tag_name:"v0.0.0"},{assets:release.assets.slice(2)}])
    assert.throws(() => check(invalid));
  release.assets[1].digest = "sha256:" + "0".repeat(64);
  assert.throws(() => check({}));
  sig[0] ^= 1;
  assert.throws(() => check({}), /signature/);
});
