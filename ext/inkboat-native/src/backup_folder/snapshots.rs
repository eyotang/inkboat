// All names come from typed IDs and sanitized titles, never from a supplied
// path. Only matching generations in this writer's private ledger rotate.
use super::{
    AtFlags, FAILED, File, Mode, Outcome, PathBuf, create, dir_flags, fs, grant, io, open_dir,
    read, uuid,
};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{io::Write, sync::Mutex};
const HISTORY: &str = ".inkboat-history";
static LOCK: Mutex<()> = Mutex::new(());
fn hash(s: &str) -> String {
    Sha256::digest(s.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}
fn child(parent: &File, name: &str) -> Outcome<File> {
    if name.is_empty() || name == "." || name == ".." || name.contains('/') {
        return Err(FAILED.into());
    }
    match fs::mkdirat(parent, name, Mode::RWXU) {
        Ok(()) | Err(rustix::io::Errno::EXIST) => {}
        Err(_) => return Err(FAILED.into()),
    }
    io(fs::openat(parent, name, dir_flags(), Mode::empty())).map(File::from)
}
fn name(title: &str, id: i64) -> String {
    let clean: String = title
        .trim()
        .chars()
        .map(|c| {
            if c.is_control() || r#"<>:"/\|?*"#.contains(c) {
                '_'
            } else {
                c
            }
        })
        .collect();
    let clean = clean.split_whitespace().collect::<Vec<_>>().join(" ");
    let suffix = format!("_{id}");
    let mut title = String::new();
    for c in clean
        .trim_matches(&[' ', '.'][..])
        .chars()
        .take(80 - suffix.len())
    {
        if title.len() + c.len_utf8() + suffix.len() > 245 {
            break;
        }
        title.push(c)
    }
    title + &suffix
}
fn exists(dir: &File, file: &str) -> Outcome<bool> {
    match fs::statat(dir, file, AtFlags::SYMLINK_NOFOLLOW) {
        Ok(_) => Ok(true),
        Err(rustix::io::Errno::NOENT) => Ok(false),
        Err(_) => Err(FAILED.into()),
    }
}
fn store(dir: &File, file: &str, body: &str) -> Outcome<()> {
    if body.len() > 32 << 20 {
        return Err("单个备份超过 32 MB".into());
    }
    let tmp = format!(".inkboat-{}.tmp", uuid());
    let mut out = create(dir, &tmp)?;
    let result = (|| {
        io(out.write_all(body.as_bytes()))?;
        io(out.sync_all())?;
        if read(dir, &tmp)? != body {
            return Err(FAILED.into());
        }
        if file == HISTORY || file.starts_with(".inkboat-latest-") {
            io(fs::renameat(dir, &tmp, dir, file))
        } else {
            io(fs::renameat_with(
                dir,
                &tmp,
                dir,
                file,
                fs::RenameFlags::NOREPLACE,
            ))
        }
    })();
    if result.is_err() {
        let _ = fs::unlinkat(dir, &tmp, AtFlags::empty());
    }
    result
}
fn stamp(s: &str) -> bool {
    s.len() == 15
        && s.bytes().enumerate().all(|(i, b)| {
            if i == 8 {
                b == b'-'
            } else {
                b.is_ascii_digit()
            }
        })
}
fn filenames(row: &Value) -> Outcome<Vec<(String, &str)>> {
    let stem = row["stem"].as_str().ok_or(FAILED)?;
    let (date, version) = stem.split_once("-v").unwrap_or((stem, "0"));
    if !stamp(date)
        || version.is_empty()
        || !version.bytes().all(|b| b.is_ascii_digit())
        || version.len() > 19
    {
        return Err(FAILED.into());
    }
    let mut names = vec![(format!("{stem}.json"), row["json"].as_str().ok_or(FAILED)?)];
    if let Some(txt) = row["txt"].as_str() {
        names.push((format!("{stem}.txt"), txt))
    }
    Ok(names)
}
fn unchanged(dir: &File, row: &Value) -> Outcome<bool> {
    for (file, digest) in filenames(row)? {
        if !exists(dir, &file)? || hash(&read(dir, &file)?) != digest {
            return Ok(false);
        }
    }
    Ok(true)
}
fn leaf(
    dir: &File,
    mut value: Value,
    meta: &Value,
    keep: usize,
    reference: bool,
    same_path: bool,
) -> Outcome<bool> {
    let mut rows: Vec<Value> = if exists(dir, HISTORY)? {
        io(serde_json::from_str(&read(dir, HISTORY)?))?
    } else {
        vec![]
    };
    let digest = hash(&value.to_string());
    let mut version = 1;
    if let Some(last) = rows.last() {
        if same_path && last["digest"] == digest && unchanged(dir, last)? {
            return Ok(false);
        }
        version = last["version"]
            .as_u64()
            .ok_or(FAILED)?
            .checked_add(1)
            .ok_or(FAILED)?;
    }
    let date = meta["stamp"].as_str().ok_or(FAILED)?;
    let mut stem = if reference {
        date.to_string()
    } else {
        format!("{date}-v{version}")
    };
    while exists(dir, &format!("{stem}.json"))? || exists(dir, &format!("{stem}.txt"))? {
        version = version.checked_add(1).ok_or(FAILED)?;
        stem = format!("{date}-v{version}");
    }
    if reference {
        value["exportedAt"] = meta["exportedAt"].clone()
    } else {
        value["backupAt"] = meta["at"].clone();
        value["localVersion"] = json!(version);
        if value["updatedAt"].is_null() {
            value["updatedAt"] = meta["at"].clone()
        }
    }
    let text = io(serde_json::to_string_pretty(&value))?;
    let mut record = json!({"stem":stem,"digest":digest,"json":hash(&text),"version":version});
    store(dir, &format!("{stem}.json"), &text)?;
    if !reference {
        let body = value["textContent"].as_str().ok_or(FAILED)?;
        store(dir, &format!("{stem}.txt"), body)?;
        record["txt"] = json!(hash(body));
    }
    rows.push(record);
    store(dir, HISTORY, &io(serde_json::to_string(&rows))?)?;
    if rows.len() > keep {
        for old in &rows[..rows.len() - keep] {
            if unchanged(dir, old)? {
                for (file, _) in filenames(old)? {
                    io(fs::unlinkat(dir, file.as_str(), AtFlags::empty()))?
                }
            }
        }
        rows.drain(..rows.len() - keep);
        store(dir, HISTORY, &io(serde_json::to_string(&rows))?)?;
    }
    Ok(true)
}
fn save(root: &File, batch: &Value, copies: usize) -> Outcome<String> {
    if !stamp(batch["stamp"].as_str().ok_or(FAILED)?) || !(1..=100).contains(&copies) {
        return Err(FAILED.into());
    }
    let id = batch["bookId"].as_i64().filter(|n| *n != 0).ok_or(FAILED)?;
    let title = batch["bookTitle"].as_str().ok_or(FAILED)?;
    let book = child(root, &name(title, id))?;
    // A chapter moved A → B → A must be newer than the stale B copy,
    // even when its text happens to equal the old snapshot in A.
    let index = format!(".inkboat-latest-{id}");
    let mut paths: std::collections::BTreeMap<String, String> = if exists(root, &index)? {
        io(serde_json::from_str(&read(root, &index)?))?
    } else {
        Default::default()
    };
    let mut chapters = 0;
    let mut refs = 0;
    let mut failed = 0;
    for row in batch["chapters"].as_array().ok_or(FAILED)? {
        let result: Outcome<bool> = (|| {
            let mut chapter = row.clone();
            let volume_title = chapter
                .as_object_mut()
                .ok_or(FAILED)?
                .remove("volumeTitle")
                .ok_or(FAILED)?;
            let vid = chapter["volumeId"]
                .as_str()
                .and_then(|s| s.parse().ok())
                .ok_or(FAILED)?;
            let volume = child(&book, &name(volume_title.as_str().ok_or(FAILED)?, vid))?;
            let cid = chapter["chapterId"].as_i64().ok_or(FAILED)?;
            let dir = child(
                &volume,
                &name(chapter["title"].as_str().ok_or(FAILED)?, cid),
            )?;
            if chapter["bookId"] != id.to_string() || !chapter["textContent"].is_string() {
                return Err(FAILED.into());
            }
            let key = cid.to_string();
            let tag = hash(&json!([title, volume_title, vid, chapter["title"]]).to_string());
            let wrote = leaf(
                &dir,
                chapter,
                batch,
                copies,
                false,
                paths.get(&key) == Some(&tag),
            )?;
            if wrote {
                paths.insert(key, tag);
            }
            Ok(wrote)
        })();
        match result {
            Ok(true) => chapters += 1,
            Err(_) => failed += 1,
            _ => {}
        }
    }
    if batch["reference"].is_object() {
        let reference = json!({"bookId":id.to_string(),"bookTitle":title,"version":1,"reference":batch["reference"]});
        let tag = hash(title);
        match child(&book, "参考数据").and_then(|dir| {
            leaf(
                &dir,
                reference,
                batch,
                copies,
                true,
                paths.get("ref") == Some(&tag),
            )
        }) {
            Ok(true) => {
                refs += 1;
                paths.insert("ref".into(), tag);
            }
            Err(_) => failed += 1,
            _ => {}
        }
    }
    if chapters + refs > 0 {
        store(root, &index, &io(serde_json::to_string(&paths))?)?;
    }
    Ok(json!({"chapters":chapters,"references":refs,"failed":failed}).to_string())
}
pub(super) fn destination(base: Option<PathBuf>, folder: &str) -> Outcome<File> {
    Ok(if let Some(id) = folder.strip_prefix('@') {
        grant(id)?.open(false)?
    } else {
        let base = open_dir(&base.ok_or(FAILED)?)?;
        if folder.is_empty() {
            base
        } else {
            if folder.chars().count() > 32
                || !folder.chars().all(|c| {
                    c.is_ascii_lowercase()
                        || c.is_ascii_digit()
                        || "-_".contains(c)
                        || ('\u{3400}'..='\u{9fff}').contains(&c)
                })
            {
                return Err(FAILED.into());
            }
            child(&base, &format!("inkboat-archives-{folder}"))?
        }
    })
}

pub(super) fn publish(
    base: Option<PathBuf>,
    folder: String,
    batch: String,
    copies: u32,
) -> Outcome<String> {
    let _guard = io(LOCK.lock())?;
    let parent = destination(base, &folder)?;
    let root = child(&parent, "砚舟备份")?;
    save(&root, &io(serde_json::from_str(&batch))?, copies as usize)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs as disk, os::unix::fs::symlink};
    fn fixture() -> Value {
        json!({"bookId":7,"bookTitle":"风/雪","stamp":"20261222-010203","at":123,"exportedAt":"2026-12-22T01:02:03Z","chapters":[{"bookId":"7","volumeTitle":"第一卷","volumeId":"2","chapterId":-1,"textContent":"春","title":"第1章"}],"reference":{"characters":[{"id":1,"name":"云"}]}})
    }
    fn run(path: &PathBuf, batch: &Value, keep: u32) -> Value {
        serde_json::from_str(
            &publish(Some(path.clone()), String::new(), batch.to_string(), keep).unwrap(),
        )
        .unwrap()
    }
    #[test]
    fn pairs_reference_repair_and_retention() {
        let path = std::env::temp_dir().join(uuid());
        disk::create_dir(&path).unwrap();
        let mut batch = fixture();
        let first = run(&path, &batch, 2);
        assert_eq!(first, json!({"chapters":1,"references":1,"failed":0}));
        assert_eq!(run(&path, &batch, 2)["chapters"], 0);
        let book = path.join("砚舟备份/风_雪_7");
        let dir = book.join("第一卷_2/第1章_-1");
        let outside = dir.join("20190101-100000.txt");
        disk::write(&outside, "自己保留").unwrap();
        let modified = dir.join("20261222-010203-v1.txt");
        disk::write(&modified, "改动").unwrap();
        assert_eq!(run(&path, &batch, 2)["chapters"], 1);
        batch["reference"]["characters"][0]["name"] = json!("霜");
        assert_eq!(
            run(&path, &batch, 1),
            json!({"chapters":0,"references":1,"failed":0})
        );
        for word in ["夏", "秋", "冬"] {
            batch["chapters"][0]["textContent"] = json!(word);
            assert_eq!(run(&path, &batch, 2)["chapters"], 1)
        }
        assert_eq!(disk::read_to_string(&outside).unwrap(), "自己保留");
        assert_eq!(disk::read_to_string(&modified).unwrap(), "改动");
        assert!(!dir.join("20261222-010203-v3.json").exists());
        assert!(!dir.join("20261222-010203-v3.txt").exists());
        assert_eq!(
            disk::read_to_string(dir.join("20261222-010203-v5.txt")).unwrap(),
            "冬"
        );
        let result: Value =
            serde_json::from_str(&super::super::restore::scan(&book).unwrap()).unwrap();
        assert_eq!(result["files"].as_array().unwrap().len(), 2);
        assert!(
            result["files"]
                .as_array()
                .unwrap()
                .iter()
                .any(|v| v["content"].as_str().unwrap().contains("霜"))
        );
        disk::remove_dir_all(path).unwrap();
    }
    #[test]
    fn return_to_previous_directory() {
        let path = std::env::temp_dir().join(uuid());
        disk::create_dir(&path).unwrap();
        let mut batch = fixture();
        for title in ["风", "雨", "风"] {
            batch["bookTitle"] = json!(title);
            assert_eq!(
                run(&path, &batch, 2),
                json!({"chapters":1,"references":1,"failed":0})
            );
        }
        assert_eq!(
            run(&path, &batch, 2),
            json!({"chapters":0,"references":0,"failed":0})
        );
        disk::remove_dir_all(path).unwrap();
    }
    #[test]
    fn redirects_and_partial_failure() {
        let path = std::env::temp_dir().join(uuid());
        disk::create_dir(&path).unwrap();
        let mut batch = fixture();
        assert!(publish(Some(path.clone()), "../bad".into(), batch.to_string(), 2).is_err());
        let book = path.join("砚舟备份/风_雪_7");
        disk::create_dir_all(&book).unwrap();
        symlink(&path, book.join("第一卷_2")).unwrap();
        assert_eq!(
            run(&path, &batch, 1),
            json!({"chapters":0,"references":1,"failed":1})
        );
        assert!(!path.join("第1章_-1").exists());
        batch["chapters"][0]["volumeTitle"] = json!("无害");
        assert_eq!(run(&path, &batch, 1)["chapters"], 1);
        disk::remove_dir_all(path).unwrap();
    }
}
