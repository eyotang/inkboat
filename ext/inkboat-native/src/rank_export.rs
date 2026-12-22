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
    /// Save a report to a user-selected .md file. False means cancelled.
    pub async fn save(name: String, markdown: String) -> Result<bool, String> {
        if !valid_report(&name, &markdown) {
            return Err("拆书报告无效".into());
        }
        blocking(move || save_dialog(name, markdown, "md"))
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
