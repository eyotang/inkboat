// Instrument only the test copy. Send actions to our own panel, never to
// another application. Reject any selection outside the fresh test directory.
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const markdown = process.argv.includes("--markdown-interactive");
const interactive = process.argv.includes("--interactive");
const root = resolve("ext/inkboat-native");
const dir = mkdtempSync("/private/tmp/inkboat-csv-panel-");
mkdirSync(resolve(dir, "src"));
const manifest = readFileSync(resolve(root, "Cargo.toml"), "utf8");
writeFileSync(
  resolve(dir, "Cargo.toml"),
  `[package]
name="panel-check"
version="0.1.0"
edition="2024"
[workspace]
` + manifest.slice(manifest.indexOf("[target.")),
);
const source = readFileSync(resolve(root, "src/rank_export.rs"), "utf8");
const snippet = source.slice(
  source.indexOf("fn save_dialog"),
  source.indexOf("#[cfg(not("),
);
assert.ok(snippet.includes("dialog.beginWithCompletionHandler(&handler);"));
assert.ok(snippet.includes("write_text(&url, &content, extension)"));
const code = snippet
  .replace(
    "let panel = dialog.clone();",
    `
        println!("Testing {}",name);
        let folder=objc2_foundation::NSURL::fileURLWithPath(&NSString::from_str(std::env::current_dir().unwrap().to_str().unwrap()));
        dialog.setDirectoryURL(Some(&folder));
        assert_eq!(dialog.nameFieldStringValue().to_string(),name);
        if name.starts_with("取消") {
          unsafe {
            let modes=NSArray::from_slice(&[objc2_app_kit::NSModalPanelRunLoopMode,&*NSString::from_str("kCFRunLoopDefaultMode")]);
            let _:()=objc2::msg_send![&*dialog, performSelector: objc2::sel!(cancel:), withObject: &*dialog, afterDelay: 0.8f64, inModes:&*modes];
          }
        }
        let panel = dialog.clone();`,
  )
  .replace(
    "write_text(&url, &content, extension)",
    `
            let path=std::path::PathBuf::from(url.path().unwrap().to_string());
            assert_eq!(path,std::env::current_dir().unwrap().join(&name));
            assert!(!path.exists());
            write_text(&url, &content, extension)`,
  );
const csv =
  "\ufeff名次,书名,作者,分类,状态,指标,名次变动,最新章节\n1,归航,林舟,都市,连载中,20万,-2,回港";
writeFileSync(
  resolve(dir, "src/main.rs"),
  code +
    `
fn main(){
 let mtm=objc2::MainThreadMarker::new().unwrap();
 let app=objc2_app_kit::NSApplication::sharedApplication(mtm);
 unsafe {
    let _:bool=objc2::msg_send![&*app, setActivationPolicy: 0isize];
    let _:()=objc2::msg_send![&*app, activateIgnoringOtherApps: true];
 }
 std::thread::spawn(||{
    let csv=r#"${csv}"#.to_string();
    for (name,ok) in [("取消.csv",false)${interactive ? ',("榜单.csv",true)' : ""}] {
      let result=save_dialog(name.into(),csv.clone(),"csv");
      println!("NSSavePanel {} {:?}",name,result);
      if result!=Ok(ok){std::process::exit(1);}
    }
    let result=save_dialog("取消-拆书报告-20261222.md".into(),"# 《渡口》拆书报告".into(),"md");
    println!("NSSavePanel Markdown {:?}",result);
    assert_eq!(result,Ok(false));
    if ${markdown} {
    let saved=save_dialog("渡口-拆书报告-20261222.md".into(),"# 《渡口》拆书报告\\n\\n- 总字数：45\\n".into(),"md");
    println!("NSSavePanel Markdown accept {:?}",saved);
    assert_eq!(saved,Ok(true));
    }
    std::process::exit(0);
 });
 app.run();
}
`,
);
const opts = {
  cwd: dir,
  stdio: "inherit",
  env: { ...process.env, CARGO_TARGET_DIR: resolve(".tools/panel-target") },
};
execFileSync("cargo", ["build", "--offline", "--quiet"], opts);
execFileSync("cargo", ["run", "--offline", "--quiet"], {
  ...opts,
  timeout: interactive || markdown ? 90000 : 15000,
  killSignal: "SIGKILL",
});
if (interactive)
  assert.equal(readFileSync(resolve(dir, "榜单.csv"), "utf8"), csv);
assert.deepEqual(
  (await import("node:fs")).readdirSync(dir).filter((x) => x.endsWith(".csv")),
  interactive ? ["榜单.csv"] : [],
);
assert.deepEqual(
  (await import("node:fs")).readdirSync(dir).filter((x) => x.endsWith(".md")),
  markdown ? ["渡口-拆书报告-20261222.md"] : [],
);
if (markdown)
  assert.equal(
    readFileSync(resolve(dir, "渡口-拆书报告-20261222.md"), "utf8"),
    "# 《渡口》拆书报告\n\n- 总字数：45\n",
  );
console.log(
  markdown
    ? "PASS Markdown name, cancel, accept and UTF-8 bytes"
    : "PASS Markdown name, cancel and no Markdown file",
);
console.log(
  interactive
    ? "PASS NSSavePanel cancel, accept and UTF-8 bytes"
    : "PASS NSSavePanel suggested name, cancel and no CSV file",
);
