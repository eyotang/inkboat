import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
  verify,
} from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { filenames } from "./package-native.mjs";
import { bundledVersion as version, updateNudge } from "../src/core/release.ts";

export function signUpdates(dir, notes, pem, publicKey, nudge) {
  if (!pem) throw Error("Missing INKBOAT_UPDATE_PRIVATE_KEY");
  const key = createPrivateKey(pem);
  const pub = createPublicKey(key);
  if (
    key.asymmetricKeyType !== "ed25519" ||
    pub.export({ type: "spki", format: "der" }).toString("base64") !==
      publicKey.trim()
  )
    throw Error("Update signing key does not match the bundled public key");
  const platforms = {};
  for (const target of ["macos", "windows", "ubuntu", "omarchy"]) {
    const name = filenames(target)[target === "macos" ? 1 : 0];
    const data = readFileSync(join(dir, name));
    const sha256 = createHash("sha256").update(data).digest("hex");
    if (
      !data.length ||
      readFileSync(join(dir, name + ".sha256"), "utf8") !==
        sha256 + "  " + name + "\n"
    )
      throw Error("Invalid checksum: " + name);
    platforms[target] = { name, size: data.length, sha256 };
  }
  const payload = JSON.stringify({ version, notes, platforms, nudge });
  if (nudge !== undefined) {
    const lower = nudge?.minVersion ?? "0.0.0";
    if (
      !updateNudge(payload, lower) ||
      Object.keys(nudge).some(
        (k) => !["id", "minVersion", "maxVersion"].includes(k),
      )
    )
      throw Error("Invalid update reminder");
  }
  const manifest = Buffer.from(payload + "\n");
  if (manifest.length > 60000)
    throw Error("Update notes exceed the client limit");
  const signature = sign(null, manifest, key);
  if (!verify(null, manifest, pub, signature))
    throw Error("Unable to verify update manifest");
  writeFileSync(join(dir, "latest.json"), manifest, { flag: "wx" });
  writeFileSync(join(dir, "latest.json.sig"), signature, { flag: "wx" });
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const reminder = "docs/releases/v" + version + ".nudge.json";
  signUpdates(
    "release-assets",
    readFileSync("docs/releases/v" + version + ".md", "utf8"),
    process.env.INKBOAT_UPDATE_PRIVATE_KEY,
    readFileSync(
      new URL("../ext/inkboat-updater/helper/update.pub", import.meta.url),
      "utf8",
    ),
    existsSync(reminder)
      ? JSON.parse(readFileSync(reminder, "utf8"))
      : undefined,
  );
}
