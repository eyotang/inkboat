// Cancel a real panel, then supply a fixture URL to its callback. Never
// accept a user path or drive another process's dialogs.
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  existsSync,
} from "node:fs";
import { resolve, join, basename } from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const restore = process.argv.includes("--restore");
const root = resolve(
  restore ? ".tools/restore-preview" : ".tools/backup-folder-preview",
);
mkdirSync(root, { recursive: true });
const dir = mkdtempSync(join(root, "case-"));
const folder = join(dir, "书稿 归档");
mkdirSync(folder);
const filesBefore = new Map();
if (restore) {
  const add = (path, text) => {
    const file = join(folder, path);
    mkdirSync(join(file, ".."), { recursive: true });
    filesBefore.set(file, text);
    writeFileSync(file, text);
  };
  const first = "第一部_-1/渡口_-2/初雪_-3/";
  const stamp = "20261214-143000";
  add(first + stamp + "-v11.json", "{broken");
  add(
    first + stamp + "-v10.json",
    JSON.stringify({
      bookId: -1,
      volumeId: -2,
      chapterId: -3,
      title: "第一章 初雪",
      textContent: "雪满归舟。",
      orderNo: 1,
      contentJson: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "雪满归舟。" }],
          },
        ],
      },
    }),
  );
  add("第一部_-1/渡口_-2/第二章 夜航_-4/" + stamp + ".txt", "夜深了。");
  add(
    "第一部_-1/参考资料/" + stamp + ".json",
    JSON.stringify({
      version: 1,
      bookId: -1,
      bookTitle: "第一部",
      reference: { characters: [{ id: -8, bookId: -1, name: "沈映" }] },
    }),
  );
  add("第二部_-10/春日_-11/返航_-12/" + stamp + ".txt", "归来。");
}
const home = join(dir, "home");
mkdirSync(home);
for (const name of ["src", "assets", "vendor", "ext", "tsconfig.json"])
  cpSync(name, join(dir, name), {
    recursive: true,
    filter: (p) => !p.endsWith("/target"),
  });
const config = JSON.parse(readFileSync("nsh.json", "utf8"));
config.id = "local.inkboat.folder" + Date.now();
config.capabilities.network = { hosts: [] };
config.dependencies = { "inkboat-native": { path: "ext/inkboat-native" } };
writeFileSync(join(dir, "nsh.json"), JSON.stringify(config));
const entry = readFileSync("macos/App.tsx", "utf8");
writeFileSync(
  join(dir, "App.tsx"),
  entry.replace(
    "start(PiRuntime",
    `
const atomic=desktop.atomic;
desktop.atomic=async(path,raw)=>{
 await atomic(path,raw);
 if(path.endsWith("/inkboat-library.json")) await desktop.storage.setItem("probe.library",await desktop.readText(path));
};
start(PiRuntime`,
  ),
);
cpSync(
  restore
    ? "tests/FolderRestorePreview.fixture"
    : "tests/BackupFolderPreview.fixture",
  join(dir, "Folder.test.tsx"),
);
const rust = join(dir, "ext/inkboat-native/src/backup_folder.rs");
const src = readFileSync(rust, "utf8");
const tag = "let panel = dialog.clone();";
assert.ok(
  src.includes(tag) &&
    src.includes("let g = Grant::new(PathBuf::from(path.to_string()))?;"),
);
const instrumented = src
  .replace(
    /panel\s+\.URL\(\)/,
    "(if cancel {panel.URL()} else {Some(NSURL::fileURLWithPath_isDirectory(&test_root,true))})",
  )
  .replace(
    "dialog.beginWithCompletionHandler(&done);",
    'if cancel {dialog.beginWithCompletionHandler(&done);}else{eprintln!("PANEL fixture URL supplied");done.call((NSModalResponseOK,));}',
  )
  .replace(
    "let result = if response",
    'eprintln!("PANEL response={response}"); let result = if response',
  )
  .replace(
    "let _ = tx.send(result);",
    'eprintln!("PANEL selected {:?}",result.as_ref().map(|s|!s.is_empty())); let _ = tx.send(result);',
  )
  .replace(
    tag,
    `
static COUNT: std::sync::atomic::AtomicUsize=std::sync::atomic::AtomicUsize::new(0);
let cancel=COUNT.fetch_add(1,std::sync::atomic::Ordering::Relaxed)==0;
eprintln!("PANEL opening cancel={cancel}");
let test_root=NSString::from_str(r#"${folder}"#);
dialog.setDirectoryURL(Some(&NSURL::fileURLWithPath_isDirectory(&test_root,true)));
assert!(dialog.canChooseDirectories()&&!dialog.canChooseFiles()&&!dialog.allowsMultipleSelection());
if cancel { unsafe {
 let modes=objc2_foundation::NSArray::from_slice(&[objc2_app_kit::NSModalPanelRunLoopMode,&*NSString::from_str("kCFRunLoopDefaultMode")]);
 let action=objc2::sel!(cancel:);
 let _:()=objc2::msg_send![&*dialog, performSelector: action, withObject: &*dialog, afterDelay: 0.7f64, inModes:&*modes];
}}
${tag}`,
  )
  .replace(
    "let g = Grant::new(PathBuf::from(path.to_string()))?;",
    `
if Path::new(&path.to_string()).canonicalize().unwrap()!=Path::new(r#"${folder}"#).canonicalize().unwrap(){return Err("测试选择目录不匹配".into())}
let g = Grant::new(PathBuf::from(path.to_string()))?;`,
  );
writeFileSync(rust, instrumented);
console.log("Isolated panel", dir);
execFileSync(
  resolve(".tools/nsh/bin/nsh"),
  ["test", "--verbose", "--target", "macos", "Folder.test.tsx"],
  {
    cwd: dir,
    stdio: "inherit",
    timeout: 420000,
    killSignal: "SIGKILL",
    env: {
      ...process.env,
      HOME: home,
      CFFIXED_USER_HOME: home,
      CARGO_HOME: resolve(process.env.HOME, ".cargo"),
      RUSTUP_HOME: resolve(process.env.HOME, ".rustup"),
      CARGO_NET_OFFLINE: "true",
    },
  },
);
if (restore) {
  for (const [path, text] of filesBefore)
    assert.equal(readFileSync(path, "utf8"), text);
  assert.equal(
    readdirSync(folder, { recursive: true, withFileTypes: true }).filter((f) =>
      f.isFile(),
    ).length,
    filesBefore.size,
  );
  assert(!existsSync(join(folder, "砚舟备份")));
  for (const name of ["preview", "confirmed", "result"])
    execFileSync("sips", [
      "-Z",
      "1512",
      join(dir, name + ".png"),
      "--out",
      join(root, name + ".png"),
    ]);
  console.log(
    "PASS cancelled, scanned, selected, appended, verified unchanged backups and no managed directory",
  );
  process.exit(0);
}
const dest = join(folder, "砚舟备份");
const tree = join(dest, "砚舟备份");
const chapterFiles = readdirSync(tree, { recursive: true }).filter((p) =>
  /\.(txt|json)$/.test(p),
);
assert.equal(chapterFiles.length, 3);
const pair = chapterFiles.find((p) => p.endsWith(".txt"));
const chapter = JSON.parse(
  readFileSync(join(tree, pair.replace(".txt", ".json")), "utf8"),
);
assert.equal(chapter.textContent, readFileSync(join(tree, pair), "utf8"));
assert.equal(chapter.textContent, "秋风起，渡口的芦苇白了。");
assert.equal(chapter.orderNo, 1);
assert.equal(chapter.volumeOrderNo, 1);
assert.equal(chapter.localVersion, 1);
assert.equal(chapter.bookId, "1");
assert(chapter.chapterId < 0);
const reference = JSON.parse(
  readFileSync(
    join(
      tree,
      chapterFiles.find((p) => p.includes("参考数据/")),
    ),
    "utf8",
  ),
);
assert.equal(reference.reference.characters[0].name, "沈映");
writeFileSync(join(root, "generated"), basename(dir));
console.log(
  "PASS chapter pair, reference snapshot, skip unchanged, local identity, directory order",
);
const files = readdirSync(dest);
assert(files.includes("inkboat-auto-0.json"));
assert(files.includes("inkboat-inc-0.json"));
assert.equal(files.filter((n) => n.startsWith("inkboat-part-")).length, 1);
assert(!files.some((n) => n.endsWith(".tmp") || n.endsWith(".probe")));
const state = JSON.parse(
  readFileSync(join(dest, "inkboat-auto-0.json"), "utf8"),
);
assert.equal(state.books[0].name, "霜降");
assert.match(state.preferences.archiveDir, /^@[a-f0-9]{32}$/);
assert.equal(JSON.stringify(state).includes(folder), false);
for (const name of [
  "automatic",
  "unchanged",
  "selected",
  "saved",
  "history",
  "increment",
  "internal",
  "reopened",
]) {
  const file = join(dir, name + ".png");
  if (existsSync(file))
    execFileSync("sips", [
      "-Z",
      "1512",
      file,
      "--out",
      join(root, name + ".png"),
    ]);
}
console.log(
  "PASS NSOpenPanel cancellation, fixture URL, external rotation, increment and history, no external path in library",
);
