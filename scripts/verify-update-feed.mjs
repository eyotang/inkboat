// Verify the downloaded stable release before copying any bytes to app-update.
import assert from "node:assert/strict";
import { createHash, createPublicKey, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { packages } from "./package-native.mjs";

export function verifyFeed(release, raw, signature, publicKey) {
  assert.equal(release.draft, false);
  assert.equal(release.prerelease, false);
  assert.match(release.tag_name, /^v(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/);
  assert(raw.length <= 65536 && signature.length === 64);
  assert(verify(null, raw, publicKey, signature), "Invalid update signature");
  const manifest = JSON.parse(raw);
  assert.equal("v" + manifest.version, release.tag_name);
  function check(name, size, hash) {
    const assets = release.assets.filter(a => a.name === name);
    assert.equal(assets.length, 1);
    const [asset] = assets;
    assert.equal(asset.state, "uploaded");
    assert(Number.isSafeInteger(size) && size > 0 && size <= 2 ** 31);
    assert.equal(asset.size, size);
    assert.match(hash, /^[a-f0-9]{64}$/);
    assert.equal(asset.digest, "sha256:" + hash);
  }
  for (const [name, data] of [["latest.json", raw], ["latest.json.sig", signature]])
    check(name, data.length, createHash("sha256").update(data).digest("hex"));
  for (const [platform, suffixes] of Object.entries(packages)) {
    const { name, size, sha256 } = manifest.platforms[platform];
    assert.equal(name, "InkBoat-" + manifest.version + "-" + suffixes[platform === "macos" ? 1 : 0]);
    check(name, size, sha256);
  }
  return manifest.version;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const load = name => readFileSync(join(process.argv[2], name));
  const key = createPublicKey({
    key: Buffer.from(readFileSync(new URL("../ext/inkboat-updater/helper/update.pub", import.meta.url), "utf8"), "base64"),
    type: "spki", format: "der",
  });
  console.log(verifyFeed(JSON.parse(load("release.json")), load("latest.json"), load("latest.json.sig"), key));
}
