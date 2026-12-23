import { referenceRoot } from "./reference-root.mjs";
// Run the pinned writer with synthetic data and an explicit temporary root.
// Only pure Rust file helpers are compiled, with no Tauri host or default path.
import { mkdirSync, writeFileSync, readFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";
import { previewFolder, recoveredBook } from "../src/exchange/folderRestore.ts";
const rev = "819f83e21c7fd2d5cdef34c0926703910da2a4a9";
const load = (name) =>
  execFileSync(
    "git",
    ["-C", referenceRoot, "show", rev + ":src-tauri/src/" + name + ".rs"],
    { encoding: "utf8" },
  );
const writer = load("lib"),
  scanner = load("backup_restore");
const section = (text, start) => {
  const pos = text.indexOf(start),
    end = text.indexOf("\n}", pos);
  assert(pos >= 0 && end > pos);
  return text.slice(pos, end + 2);
};
mkdirSync(".tools", { recursive: true });
const dir = mkdtempSync(resolve(".tools/writer-"));
mkdirSync(join(dir, "src"));
writeFileSync(
  join(dir, "Cargo.toml"),
  `[package]
name="inkboat-folder-parity"
version="0.0.0"
edition="2024"
[workspace]
[dependencies]
rustix={version="1.1.6",features=["fs"]}
serde_json="1"
serde={version="1",features=["derive"]}
`,
);
const native = readFileSync("ext/inkboat-native/src/backup_folder.rs", "utf8");
const fixture = section(
  scanner,
  "fn reads_current_writer_and_reference_snapshots()",
);
const body = fixture.slice(
  fixture.indexOf("let root_text"),
  fixture.indexOf("let result = scan_directory"),
);
assert(
  body.includes("crate::write_reference_backup") &&
    body.includes("crate::write_chapter_backup"),
);
const src = `#![allow(dead_code)]
use std::{path::{Path,PathBuf},fs::File,io::Read};
use rustix::fs::{self,Mode,OFlags};
use serde_json::{json,Value};

type Outcome<T> = Result<T,String>;
const FAILED:&str="io";
${["fn io<", "fn dir_flags(", "fn open_dir("].map((k) => section(native, k)).join("\n")}
#[path=${JSON.stringify(resolve("ext/inkboat-native/src/backup_folder/restore.rs"))}]
mod restore;
mod original {
${scanner.slice(0, scanner.indexOf("#[tauri::command]"))}
pub fn scan(path:&Path)->Value {serde_json::to_value(scan_directory(path).unwrap()).unwrap()}
}
fn default_backup_path()->Result<PathBuf,String>{panic!("expected explicit root")}
${["struct ChapterBackupPayload", "struct ChapterBackupResult", "struct ReferenceBackupPayload", "fn resolve_backup_dir(", "fn sanitize_segment(", "fn write_chapter_backup(", "fn write_reference_backup("].map((k) => section(writer, k).replaceAll("#[serde(default)]", "")).join("\n")}
fn compare(root:&Path)->Value{
let a=original::scan(root);
let b:Value=serde_json::from_str(&restore::scan(root).unwrap()).unwrap();
assert_eq!(a["warnings"].as_array().unwrap().len(),b["warnings"].as_array().unwrap().len());
let pairs=|v:&Value|{let mut all:Vec<_>=v["files"].as_array().unwrap().iter().map(|f|{
let key=f["path"].as_str().unwrap().split("备份/").last().unwrap();
(key.to_owned(),f["content"].as_str().unwrap().to_owned())
}).collect();all.sort();all};
assert_eq!(pairs(&a),pairs(&b));b
}
fn main(){
if let Some(path)=std::env::args().nth(1) {
 let result=compare(Path::new(&path));
 assert_eq!(result["warnings"].as_array().unwrap().len(),0);
 assert_eq!(result["files"].as_array().unwrap().len(),2);
 std::fs::write("reverse.json",result.to_string()).unwrap();
 return
}
let root=std::env::current_dir().unwrap().join("参考版备份");
${body}
std::fs::write("scan.json",compare(&root).to_string()).unwrap();
for mask in 0..128{
let dir=root.join(format!("版本_{mask}/分卷_1/章节_1"));
std::fs::create_dir_all(&dir).unwrap();
for (bit,name,body) in [
(1,"20260914-020000-v10.json","broken"),
(2,"20260914-020000-v10.txt","正文"),
(4,"20260914-020000-v2.txt","旧稿"),
(8,"20260914-020000-cloud-v12.json",r#"{"bookId":1,"volumeId":2,"chapterId":3,"title":"云","textContent":"云"}"#),
(16,"20260914-010000.json",r#"{"bookId":1,"version":1,"reference":{"characters":[]}}"#),
(32,"20260914-030000.json",r#"{"bookId":1,"version":1,"reference":{"characters":[null]}}"#),
(64,"随笔.txt","无关")]{
if mask & bit != 0 {std::fs::write(dir.join(name),body).unwrap()}
}
}
compare(&root);
let deep=root.join("a/b/c/d/e/f/g/h");
let beyond=deep.join("i");
std::fs::create_dir_all(&beyond).unwrap();
std::fs::write(beyond.join("20260914-020000.txt"),"过深").unwrap();
std::fs::write(deep.join("20260914-020000.txt"),"已回退").unwrap();
std::fs::write(deep.join("20260914-030000.txt"),[0xff,0xff]).unwrap();
File::create(deep.join("20260914-040000.txt")).unwrap().set_len((32<<20)+1).unwrap();
std::os::unix::fs::symlink(&root,root.join("循环")).unwrap();
let last=compare(&root);
let files=last["files"].as_array().unwrap();
assert!(files.iter().any(|f|f["content"]=="已回退"));
assert!(!files.iter().any(|f|f["content"]=="过深"));
}`;
writeFileSync(join(dir, "src/main.rs"), src);
execFileSync("cargo", ["run", "--offline", "--quiet"], {
  cwd: dir,
  stdio: "inherit",
});
if (process.argv.includes("--desktop")) {
  const generated = readFileSync(
    ".tools/backup-folder-preview/generated",
    "utf8",
  );
  assert.match(generated, /^case-[a-zA-Z0-9]+$/);
  const folder = resolve(
    ".tools/backup-folder-preview",
    generated,
    "书稿 归档/砚舟备份",
  );
  execFileSync("cargo", ["run", "--offline", "--quiet", "--", folder], {
    cwd: dir,
    stdio: "inherit",
  });
  const reverse = JSON.parse(readFileSync(join(dir, "reverse.json"), "utf8"));
  const book = recoveredBook(previewFolder(reverse).books[0]);
  assert.equal(book.name, "霜降（恢复）");
  assert.equal(book.chapters[0].body, "秋风起，渡口的芦苇白了。");
  assert.equal(book.cards[0].title, "沈映");
  console.log(
    "PASS NSH macOS generated directory -> the reference Rust scanner, same two snapshots without warnings",
  );
}
const scan = JSON.parse(readFileSync(join(dir, "scan.json"), "utf8"));
assert.equal(scan.files.length, 2);
const preview = previewFolder(scan);
assert.equal(preview.books.length, 1);
assert.equal(preview.warnings.length, 0);
const book = recoveredBook(preview.books[0]);
assert.equal(book.name, "真实备份格式（恢复）");
assert.equal(book.chapters[0].body, "最新正文");
assert.equal(book.chapters[0].rich.type, "doc");
assert.equal(book.cards[0].title, "角色");
console.log(
  "PASS " +
    rev +
    " upstream Rust chapter/reference writer -> both scanners -> NSH book converter",
);
console.log(
  "PASS 128 file combinations · same relative paths, content and warning counts",
);
console.log(
  "PASS 8/9 levels, invalid UTF-8, over 32 MiB, symlink cycle, old version fallback",
);
