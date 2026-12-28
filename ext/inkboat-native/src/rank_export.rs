// Keep the chosen URL inside AppKit. The JS side can provide a suggested
// filename and typed text content, never a writable path.
use nsh_core::prelude::*;

const HEADER: &str = "\u{feff}名次,书名,作者,分类,状态,指标,名次变动,最新章节\n";

/// User-mediated CSV export for ranking snapshots.
#[module]
pub struct RankExport;

#[module]
impl RankExport {
    /// Choose a CSV destination in AppKit. Returns false when cancelled.
    pub async fn save(name: String, csv: String) -> Result<bool, String> {
        if !valid(&name, &csv) {
            return Err("榜单导出数据无效".into());
        }
        blocking(move || save_dialog(name, csv, "csv"))
            .await
            .map_err(|_| "保存窗口不可用".to_string())?
    }
}

/// User-mediated Markdown export for the study workbench.
#[module]
pub struct ReportExport;

#[module]
impl ReportExport {
    /// Save a report to a user-selected .md file. Return the confirmed content, or an empty string on cancellation.
    pub async fn save(name: String, markdown: String) -> Result<String, String> {
        if !valid_report(&name, &markdown) {
            return Err("拆书报告无效".into());
        }
        blocking(move || {
            if save_dialog(name, markdown.clone(), "md")? {
                Ok(markdown)
            } else {
                Ok(String::new())
            }
        })
        .await
        .map_err(|_| "保存窗口不可用".to_string())?
    }
}

fn valid_name(name: &str) -> bool {
    !name.starts_with('.')
        && name.len() <= 255
        && !name
            .chars()
            .any(|c| c.is_control() || matches!(c, '/' | '\\' | ':'))
}
fn valid(name: &str, csv: &str) -> bool {
    valid_name(name)
        && name.ends_with(".csv")
        && csv.starts_with(HEADER)
        && csv.len() > HEADER.len()
}
fn valid_report(name: &str, markdown: &str) -> bool {
    valid_name(name)
        && name.ends_with(".md")
        && markdown.starts_with("# 《")
        && markdown.contains("》拆书报告\n\n- 总字数：")
        && !markdown.contains('\0')
}

#[cfg(target_os = "macos")]
fn save_dialog(name: String, content: String, extension: &'static str) -> Result<bool, String> {
    use dispatch2::DispatchQueue;
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSModalResponseCancel, NSModalResponseOK, NSSavePanel};
    use objc2_foundation::{NSArray, NSString};

    let (tx, rx) = std::sync::mpsc::channel();
    DispatchQueue::main().exec_async(move || {
        let Some(mtm) = MainThreadMarker::new() else {
            return;
        };
        let dialog = NSSavePanel::savePanel(mtm);
        dialog.setTitle(Some(&NSString::from_str("保存导出文件")));
        dialog.setNameFieldStringValue(&NSString::from_str(&name));
        dialog.setCanCreateDirectories(true);
        dialog.setAllowsOtherFileTypes(false);
        #[allow(deprecated)]
        dialog.setAllowedFileTypes(Some(&NSArray::from_slice(&[&*NSString::from_str(
            extension,
        )])));
        let panel = dialog.clone();
        let handler = block2::RcBlock::new(move |response: objc2_app_kit::NSModalResponse| {
            let result = if response == NSModalResponseCancel {
                Ok(false)
            } else if response != NSModalResponseOK {
                Err("保存窗口不可用".into())
            } else if let Some(url) = panel.URL() {
                write_text(&url, &content, extension).map(|()| true)
            } else {
                Err("没有选择保存位置".into())
            };
            let _ = tx.send(result);
        });
        dialog.beginWithCompletionHandler(&handler);
    });
    rx.recv().map_err(|_| "保存窗口不可用".to_string())?
}

#[cfg(target_os = "macos")]
fn write_text(url: &objc2_foundation::NSURL, content: &str, extension: &str) -> Result<(), String> {
    use objc2_foundation::NSData;
    if !url.isFileURL()
        || !url
            .pathExtension()
            .is_some_and(|ext| ext.to_string().eq_ignore_ascii_case(extension))
    {
        return Err(format!("请选择 .{extension} 文件"));
    }
    if extension == "md" {
        use std::io::Write;
        let path = url.to_file_path().ok_or("无法确认报告路径")?;
        return publish_report(&path, content.as_bytes(), |file| {
            file.write_all(content.as_bytes())
        })
        .map_err(|_| "报告未通过写入核对".to_string());
    }
    if !NSData::with_bytes(content.as_bytes()).writeToURL_atomically(url, true) {
        return Err(format!("无法写入 .{extension} 文件"));
    }
    Ok(())
}

#[cfg(not(target_os = "macos"))]
fn save_dialog(_: String, _: String, _: &'static str) -> Result<bool, String> {
    Err("此平台没有 macOS 保存窗口".into())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_csv_suggestions() {
        let csv = format!("{HEADER}1,归航,作者,都市,连载,30万,0,回港");
        assert!(valid("番茄阅读榜.csv", &csv));
        for name in [
            "../test.csv",
            ".hidden.csv",
            "a:b.csv",
            "file.txt",
            "a\nb.csv",
        ] {
            assert!(!valid(name, &csv));
        }
        assert!(!valid("test.csv", "wrong header"));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn roundtrip_selected_url() {
        use objc2_foundation::{NSString, NSURL};
        let dir = std::env::temp_dir().join(format!("inkboat-rank-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let url = |name: &str| {
            NSURL::fileURLWithPath(&NSString::from_str(dir.join(name).to_str().unwrap()))
        };
        assert!(write_text(&url("错.txt"), HEADER, "csv").is_err());
        assert!(!dir.join("错.txt").exists());
        for title in ["归航", "新书"] {
            let csv = format!("{HEADER}1,{title},作者,都市,连载,30万,-1,回港");
            write_text(&url("榜单.csv"), &csv, "csv").unwrap();
            assert_eq!(std::fs::read(dir.join("榜单.csv")).unwrap(), csv.as_bytes());
        }
        std::fs::remove_file(dir.join("榜单.csv")).unwrap();
        let md = "# 《归航》拆书报告\n\n- 总字数：23\n";
        assert!(valid_report("归航-拆书报告-20261222.md", md));
        for bad in ["../over.md", ".hidden.md", "foo.csv", "x:\n.md"] {
            assert!(!valid_report(bad, md));
        }
        assert!(!valid_report("归航.md", HEADER));
        assert!(write_text(&url("错.csv"), md, "md").is_err());
        assert!(!dir.join("错.csv").exists());
        write_text(&url("归航.md"), md, "md").unwrap();
        assert_eq!(std::fs::read(dir.join("归航.md")).unwrap(), md.as_bytes());
        std::fs::remove_file(dir.join("归航.md")).unwrap();
        std::fs::remove_dir(dir).unwrap();
    }
}

// Never open an existing destination for reading. Verify our own exclusive
// sibling through its original handle, then check that the selected path
// names that same object after the atomic rename.
#[cfg(target_os = "macos")]
fn publish_report(
    path: &std::path::Path,
    expected: &[u8],
    write: impl FnOnce(&mut std::fs::File) -> std::io::Result<()>,
) -> std::io::Result<()> {
    use std::fs::{self, OpenOptions};
    use std::io::{Error, ErrorKind, Read, Seek};
    use std::os::unix::fs::{MetadataExt, OpenOptionsExt};
    let identity = |p: &std::path::Path| match fs::symlink_metadata(p) {
        Ok(m) if m.is_file() => Ok(Some((m.dev(), m.ino(), m.len(), m.ctime(), m.ctime_nsec()))),
        Ok(_) => Err(Error::other("not a regular file")),
        Err(e) if e.kind() == ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e),
    };
    let previous = identity(path)?;
    let name = objc2_foundation::NSUUID::UUID().UUIDString();
    let tmp = path.with_file_name(format!(".inkboat-{name}.tmp"));
    let mut file = OpenOptions::new()
        .read(true)
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(&tmp)?;
    let own = file.metadata()?;
    let same = |p: &std::path::Path| {
        fs::symlink_metadata(p)
            .is_ok_and(|m| m.dev() == own.dev() && m.ino() == own.ino() && m.nlink() == 1)
    };
    let verify = |f: &mut std::fs::File| -> std::io::Result<()> {
        f.rewind()?;
        let mut buf = [0; 8192];
        for chunk in expected.chunks(buf.len()) {
            f.read_exact(&mut buf[..chunk.len()])?;
            if &buf[..chunk.len()] != chunk {
                return Err(Error::other("report mismatch"));
            }
        }
        if f.read(&mut buf[..1])? != 0 {
            return Err(Error::other("unexpected suffix"));
        }
        Ok(())
    };
    let result = (|| {
        write(&mut file)?;
        file.sync_all()?;
        verify(&mut file)?;
        if !same(&tmp) || identity(path)? != previous {
            return Err(Error::other("destination changed"));
        }
        fs::rename(&tmp, path)?;
        verify(&mut file)?;
        if !same(path) {
            return Err(Error::other("unconfirmed destination"));
        }
        Ok(())
    })();
    if result.is_err() && same(&tmp) {
        let _ = fs::remove_file(tmp);
    }
    result
}

#[cfg(all(test, target_os = "macos"))]
#[test]
fn verify_report_faults() {
    use std::{fs, io::Write};
    let dir = std::env::temp_dir().join(objc2_foundation::NSUUID::UUID().UUIDString().to_string());
    fs::create_dir(&dir).unwrap();
    let path = dir.join("报告.md");
    let text = "第一行\n中文\n";
    fs::write(&path, "保留").unwrap();
    for bad in [
        "第一行\n中文",
        "第一行\n文\n",
        "第一行\n中午\n",
        "第一行\n中文\n!",
    ] {
        assert!(publish_report(&path, text.as_bytes(), |f| f.write_all(bad.as_bytes())).is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "保留");
    }
    assert!(
        publish_report(&path, text.as_bytes(), |f| {
            f.write_all(text.as_bytes())?;
            *f = fs::OpenOptions::new().write(true).open(&path)?;
            Ok(())
        })
        .is_err()
    );
    assert_eq!(fs::read_to_string(&path).unwrap(), "保留");
    assert!(
        publish_report(&path, text.as_bytes(), |f| {
            f.write_all(text.as_bytes())?;
            fs::write(&path, "其他改动")
        })
        .is_err()
    );
    assert_eq!(fs::read_to_string(&path).unwrap(), "其他改动");
    publish_report(&path, text.as_bytes(), |f| f.write_all(text.as_bytes())).unwrap();
    assert_eq!(fs::read_to_string(&path).unwrap(), text);
    assert_eq!(fs::read_dir(&dir).unwrap().count(), 1);
    fs::remove_file(path).unwrap();
    fs::remove_dir(dir).unwrap();
}
