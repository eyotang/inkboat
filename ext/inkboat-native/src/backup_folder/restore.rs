use super::{File, Mode, OFlags, Outcome, Path, Read, dir_flags, fs, io, open_dir};
use rustix::fs::FileType;
use serde_json::{Value, json};
const LIMIT: u64 = 32 << 20;
const SECTIONS: [&str; 12] = [
    "outlineNodes",
    "characters",
    "characterGroups",
    "characterRelations",
    "worldSettings",
    "worldSettingGroups",
    "timelineEvents",
    "storylines",
    "storylineRelations",
    "storylineNodes",
    "storylineNodeRelations",
    "plotBindings",
];
fn valid(v: &Value) -> bool {
    let id = |x: &Value| x.is_i64() || x.as_str().is_some_and(|s| !s.is_empty());
    if !id(&v["bookId"]) {
        return false;
    }
    if id(&v["chapterId"])
        && id(&v["volumeId"])
        && v["textContent"].is_string()
        && v["title"].is_string()
    {
        return true;
    }
    let r = &v["reference"];
    v["version"] == 1
        && SECTIONS.iter().any(|k| r.get(*k).is_some())
        && SECTIONS.iter().all(|k| {
            r.get(*k).is_none_or(|a| {
                a.as_array()
                    .is_some_and(|list| list.iter().all(|item| id(&item["id"])))
            })
        })
}
fn candidate(name: &str) -> Option<(&str, u64, bool)> {
    let (stem, ext) = name.rsplit_once('.')?;
    if !matches!(ext, "json" | "txt") {
        return None;
    }
    let (stamp, tail) = stem.split_at_checked(15)?;
    if !stamp.bytes().enumerate().all(|(i, b)| {
        if i == 8 {
            b == b'-'
        } else {
            b.is_ascii_digit()
        }
    }) {
        return None;
    }
    let version = if tail.is_empty() {
        0
    } else {
        tail.strip_prefix("-v")
            .or_else(|| tail.strip_prefix("-cloud-v"))?
            .parse()
            .ok()?
    };
    Some((stamp, version, ext == "json"))
}
fn read(dir: &File, name: &str) -> Outcome<String> {
    let file = File::from(io(fs::openat(
        dir,
        name,
        OFlags::CLOEXEC | OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::NONBLOCK,
        Mode::empty(),
    ))?);
    let meta = io(file.metadata())?;
    if !meta.is_file() || meta.len() > LIMIT {
        return Err("不是普通文件或超过 32 MB".into());
    }
    let mut text = String::new();
    file.take(LIMIT + 1)
        .read_to_string(&mut text)
        .map_err(|_| "无法读取 UTF-8 正文")?;
    if text.len() as u64 > LIMIT {
        return Err("超过 32 MB".into());
    }
    if text.starts_with('\u{feff}') {
        text.remove(0);
    }
    if name.ends_with(".json") && !serde_json::from_str::<Value>(&text).is_ok_and(|v| valid(&v)) {
        return Err("备份损坏或格式不匹配".into());
    }
    Ok(text)
}
#[derive(Default)]
struct Scan {
    files: Vec<Value>,
    warnings: Vec<String>,
    entries: usize,
    bytes: usize,
}
impl Scan {
    fn walk(&mut self, dir: File, path: &str, depth: u8) -> Outcome<()> {
        let mut versions = Vec::new();
        for entry in io(fs::Dir::read_from(&dir))? {
            let item = io(entry)?;
            let name = item.file_name();
            if matches!(name.to_bytes(), b"." | b"..") {
                continue;
            }
            self.entries += 1;
            if self.entries > 1_000_000 {
                return Err("目录文件过多，请选择单本作品目录".into());
            }
            let Ok(label) = name.to_str() else {
                self.warnings.push(format!("{path} 下文件名无法识别"));
                continue;
            };
            let mut kind = item.file_type();
            if kind == FileType::Unknown {
                kind = FileType::from_raw_mode(
                    io(fs::statat(&dir, name, fs::AtFlags::SYMLINK_NOFOLLOW))?.st_mode,
                );
            }
            if kind == FileType::Directory {
                let sub = format!("{path}/{label}");
                if depth >= 8 {
                    self.warnings.push(format!("层级过深，跳过 {sub}"));
                    continue;
                }
                match fs::openat(&dir, name, dir_flags(), Mode::empty()) {
                    Ok(fd) => self.walk(File::from(fd), &sub, depth + 1)?,
                    Err(_) => self.warnings.push(format!("无法读取目录 {sub}")),
                }
            } else if kind == FileType::RegularFile {
                if let Some((stamp, v, json)) = candidate(label) {
                    versions.push((
                        stamp.to_owned(),
                        v,
                        json,
                        std::cmp::Reverse(label.to_owned()),
                    ))
                }
            }
        }
        versions.sort_unstable();
        while let Some((_, _, _, std::cmp::Reverse(name))) = versions.pop() {
            let source = format!("{path}/{name}");
            match read(&dir, &name) {
                Err(reason) => self.warnings.push(format!("跳过 {source}：{reason}")),
                Ok(text) => {
                    self.bytes += text.len();
                    if self.bytes > 256 << 20 {
                        return Err("备份内容超过 256 MB，请分批选择单本作品恢复".into());
                    }
                    self.files.push(json!({"path":source,"content":text}));
                    break;
                }
            }
        }
        Ok(())
    }
}
pub(super) fn scan(root: &Path) -> Outcome<String> {
    let mut out = Scan::default();
    let label = root.file_name().unwrap_or_default().to_string_lossy();
    out.walk(open_dir(root)?, &label, 0)?;
    Ok(json!({"directory":label,"files":out.files,"warnings":out.warnings}).to_string())
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::{create_dir, remove_dir_all, write};
    #[test]
    fn latest_readable() {
        let root = std::env::temp_dir().join(super::super::uuid());
        create_dir(&root).unwrap();
        let old = "20261015-030000-v2.txt";
        write(root.join(old), "old").unwrap();
        write(root.join("20261015-030000-cloud-v10.json"), "{}").unwrap();
        write(root.join("20261015-030000-cloud-v10.txt"), "\u{feff}新").unwrap();
        std::os::unix::fs::symlink(root.join(old), root.join("20261016-030000.txt")).unwrap();
        std::os::unix::fs::symlink(&root, root.join("loop")).unwrap();
        let result: Value = serde_json::from_str(&scan(&root).unwrap()).unwrap();
        assert_eq!(result["files"][0]["content"], "新");
        assert_eq!(result["warnings"].as_array().unwrap().len(), 1);
        assert_eq!(result["files"].as_array().unwrap().len(), 1);
        write(
            root.join("20261015-030000-cloud-v10.json"),
            r#"{"bookId":1,"version":1,"reference":{"characters":[{"id":"-1"}]}}"#,
        )
        .unwrap();
        let result: Value = serde_json::from_str(&scan(&root).unwrap()).unwrap();
        assert!(
            result["files"][0]["path"]
                .as_str()
                .unwrap()
                .ends_with(".json")
        );
        remove_dir_all(root).unwrap();
    }
}
