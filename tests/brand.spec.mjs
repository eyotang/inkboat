import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  symlink,
  writeFile,
  readFile,
  rm,
  readdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migratePromptFolder } from "../src/platform/promptFolder.ts";

test("砚舟提示词沿用旧工作文件，两目录并存不合并，不跟随链接", async (t) => {
  const base = await mkdtemp(join(tmpdir(), "inkboat-prompt-"));
  t.after(() => rm(base, { recursive: true, force: true }));
  const old = join(base, "旧版提示词"),
    current = join(base, "砚舟提示词");
  await migratePromptFolder(base);
  await mkdir(old);
  await writeFile(join(old, "用户稿.md"), "旧稿");
  await migratePromptFolder(base);
  await mkdir(old);
  await writeFile(join(old, "用户稿.md"), "新稿");
  await migratePromptFolder(base);
  assert.equal(await readFile(join(current, "用户稿.md"), "utf8"), "旧稿");
  assert.equal(await readFile(join(old, "用户稿.md"), "utf8"), "新稿");
  const other = join(base, "other");
  await mkdir(other);
  await symlink(old, join(other, "旧版提示词"));
  await assert.rejects(migratePromptFolder(other), /目录异常/);
});
test("安装包、侧栏、窗口与反馈入口不再使用原品牌", async () => {
  const config = JSON.parse(await readFile("nsh.json", "utf8"));
  assert.equal(config.name, "砚舟");
  assert.equal(config.icon.macos, "assets/brand/inkboat-mark.svg");
  assert.equal(config.id, "local.inkboat.nsh");
  assert.ok(config.localizedNames?.en === undefined || config.localizedNames.en === "InkBoat");
  const agent = await readFile("ext/inkboat-native/src/agent.mjs", "utf8");
  assert.match(agent, /"inkboat-book"/);
  for (const script of ["packaging/install.sh", "scripts/verify-linux-packages.sh", "scripts/package-cold.py"]) {
    assert.ok((await readFile(script, "utf8")).includes(config.id), script);
  }
  for (const path of await readdir("src", { recursive: true })) {
    if (!/\.(tsx|ts)$/.test(path)) continue;
    const content = await readFile(join("src", path), "utf8");
    assert.doesNotMatch(content, /desk\/logo\.png/, path);
  }
});
