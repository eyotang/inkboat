mod restore;
mod snapshots;
// AppKit owns the choice of root. The library can only refer to an opaque
// machine-local grant, never supply a filesystem path to the native module.
use nsh_core::prelude::*;
use objc2_foundation::{NSString, NSURL, NSUUID, NSUserDefaults};
use rustix::fs::{self, AtFlags, Mode, OFlags};
use std::{
    collections::HashMap,
    fs::File,
    io::{Read, Write},
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
    sync::{LazyLock, Mutex},
};

const SUB: &str = "砚舟备份";
const MARKER: &str = ".inkboat-backups-v1";
const SIGN: &str = "InkBoat backup directory v1\n";
const LIMIT: u64 = 64 * 1024 * 1024;
const FAILED: &str = "备份目录不可用，请重新选择";
type Outcome<T> = Result<T, String>;
fn io<T, E>(r: Result<T, E>) -> Outcome<T> {
    r.map_err(|_| FAILED.into())
}
fn uuid() -> String {
    NSUUID::UUID()
        .UUIDString()
        .to_string()
        .replace('-', "")
        .to_lowercase()
}
fn hex(s: &str, len: usize) -> bool {
    s.len() == len
        && s.bytes()
            .all(|c| c.is_ascii_digit() || matches!(c, b'a'..=b'f'))
}
fn valid(name: &str) -> bool {
    let Some(stem) = name.strip_suffix(".json") else {
        return false;
    };
    if let Some(hash) = stem.strip_prefix("inkboat-part-") {
        return hex(hash, 64);
    }
    stem.strip_prefix("inkboat-auto-")
        .or_else(|| stem.strip_prefix("inkboat-inc-"))
        .is_some_and(|s| s.parse::<u8>().is_ok_and(|i| i < 100 && i.to_string() == s))
}
fn slot(name: &str) -> Option<u8> {
    if !valid(name) {
        return None;
    }
    name.strip_prefix("inkboat-auto-")
        .or_else(|| name.strip_prefix("inkboat-inc-"))?
        .strip_suffix(".json")?
        .parse()
        .ok()
}
fn dir_flags() -> OFlags {
    OFlags::CLOEXEC | OFlags::NOFOLLOW | OFlags::DIRECTORY | OFlags::RDONLY
}
fn open_dir(path: &Path) -> Outcome<File> {
    io(fs::open(path, dir_flags(), Mode::empty())).map(File::from)
}
fn regular(dir: &File, name: &str) -> Outcome<File> {
    let f = File::from(io(fs::openat(
        dir,
        name,
        OFlags::CLOEXEC | OFlags::RDONLY | OFlags::NOFOLLOW | OFlags::NONBLOCK,
        Mode::empty(),
    ))?);
    let meta = io(f.metadata())?;
    if !meta.is_file() || meta.nlink() != 1 || meta.len() > LIMIT {
        return Err(FAILED.into());
    }
    Ok(f)
}
fn read(dir: &File, name: &str) -> Outcome<String> {
    let mut text = String::new();
    io(regular(dir, name)?
        .take(LIMIT + 1)
        .read_to_string(&mut text))?;
    if text.len() as u64 > LIMIT {
        return Err(FAILED.into());
    }
    Ok(text)
}
fn create(dir: &File, name: &str) -> Outcome<File> {
    io(fs::openat(
        dir,
        name,
        OFlags::CLOEXEC | OFlags::CREATE | OFlags::EXCL | OFlags::WRONLY | OFlags::NOFOLLOW,
        Mode::RUSR | Mode::WUSR,
    ))
    .map(File::from)
}
fn write(dir: &File, name: &str, text: &str) -> Outcome<()> {
    if !valid(name) || text.is_empty() || text.len() as u64 > LIMIT {
        return Err(FAILED.into());
    }
    match fs::statat(dir, name, AtFlags::SYMLINK_NOFOLLOW) {
        Ok(_) => {
            if name.starts_with("inkboat-part-") {
                return Err("已有章节块不可覆盖".into());
            }
            regular(dir, name)?;
        }
        Err(rustix::io::Errno::NOENT) => {}
        Err(_) => return Err(FAILED.into()),
    }
    let tmp = format!(".inkboat-{}.tmp", uuid());
    let mut output = create(dir, &tmp)?;
    let result = (|| {
        io(output.write_all(text.as_bytes()))?;
        io(output.sync_all())?;
        if read(dir, &tmp)? != text {
            return Err(FAILED.into());
        }
        if name.starts_with("inkboat-part-") {
            io(fs::renameat_with(
                dir,
                &tmp,
                dir,
                name,
                fs::RenameFlags::NOREPLACE,
            ))
        } else {
            io(fs::renameat(dir, &tmp, dir, name))
        }
    })();
    if result.is_err() {
        let _ = fs::unlinkat(dir, &tmp, AtFlags::empty());
    }
    result
}
fn safety_zip(dir: &File, name: &str, bytes: &[u8]) -> Outcome<()> {
    let stamp = name
        .strip_prefix("砚舟安全备份-")
        .and_then(|s| s.strip_suffix(".zip"))
        .ok_or(FAILED)?;
    if stamp.len() != 19
        || !stamp.bytes().enumerate().all(|(i, b)| {
            if i == 8 || i == 15 {
                b == b'-'
            } else {
                b.is_ascii_digit()
            }
        })
        || !bytes.starts_with(b"PK\x03\x04")
        || bytes.len() > 128 * 1024 * 1024
    {
        return Err(FAILED.into());
    }
    let tmp = format!(".inkboat-{}.tmp", uuid());
    let mut output = create(dir, &tmp)?;
    let result = (|| {
        io(output.write_all(bytes))?;
        io(output.sync_all())?;
        let mut input = File::from(io(fs::openat(
            dir,
            &tmp,
            OFlags::RDONLY | OFlags::CLOEXEC | OFlags::NOFOLLOW | OFlags::NONBLOCK,
            Mode::empty(),
        ))?);
        let meta = io(input.metadata())?;
        if !meta.is_file()
            || meta.nlink() != 1
            || meta.len() != bytes.len() as u64
            || meta.ino() != io(output.metadata())?.ino()
        {
            return Err(FAILED.into());
        }
        let mut buf = [0u8; 32768];
        for chunk in bytes.chunks(buf.len()) {
            io(input.read_exact(&mut buf[..chunk.len()]))?;
            if &buf[..chunk.len()] != chunk {
                return Err(FAILED.into());
            }
        }
        io(fs::renameat_with(
            dir,
            &tmp,
            dir,
            name,
            fs::RenameFlags::NOREPLACE,
        ))
    })();
    if result.is_err() {
        let _ = fs::unlinkat(dir, &tmp, AtFlags::empty());
    }
    result
}
fn entries(dir: &File) -> Outcome<String> {
    let mut rows = vec![];
    for item in io(fs::Dir::read_from(dir))? {
        let item = io(item)?;
        let Ok(name) = item.file_name().to_str() else {
            continue;
        };
        let Some(i) = slot(name) else { continue };
        let m = io(regular(dir, name)?.metadata())?;
        let time = io(io(m.modified())?.duration_since(std::time::UNIX_EPOCH))?.as_millis() as u64;
        rows.push(serde_json::json!({"slot":i+1,"time":time,"size":m.len(),"incremental":name.starts_with("inkboat-inc-")}));
    }
    rows.sort_by_key(|r| std::cmp::Reverse(r["time"].as_u64()));
    io(serde_json::to_string(&rows))
}

#[derive(Clone)]
struct Grant {
    path: PathBuf,
    dev: u64,
    ino: u64,
}
impl Grant {
    fn new(path: PathBuf) -> Outcome<Self> {
        let path = io(path.canonicalize())?;
        let path = if path.ends_with(SUB) && read(&open_dir(&path)?, MARKER).as_deref() == Ok(SIGN)
        {
            path.parent().ok_or(FAILED)?.to_owned()
        } else {
            path
        };
        let m = io(open_dir(&path)?.metadata())?;
        Ok(Self {
            path,
            dev: m.dev(),
            ino: m.ino(),
        })
    }
    fn open(&self, prepare: bool) -> Outcome<File> {
        let parent = open_dir(&self.path)?;
        let m = io(parent.metadata())?;
        if (m.dev(), m.ino()) != (self.dev, self.ino) {
            return Err(FAILED.into());
        }
        let made = if prepare {
            match fs::mkdirat(&parent, SUB, Mode::RWXU) {
                Ok(()) => true,
                Err(rustix::io::Errno::EXIST) => false,
                Err(_) => return Err(FAILED.into()),
            }
        } else {
            false
        };
        let dir = File::from(io(fs::openat(&parent, SUB, dir_flags(), Mode::empty()))?);
        if made {
            let mut marker = create(&dir, MARKER)?;
            io(marker.write_all(SIGN.as_bytes()))?;
            io(marker.sync_all())?;
        }
        if read(&dir, MARKER)? != SIGN {
            return Err(FAILED.into());
        }
        if prepare {
            let probe = format!(".inkboat-{}.probe", uuid());
            drop(create(&dir, &probe)?);
            io(fs::unlinkat(&dir, &probe, AtFlags::empty()))?;
        }
        Ok(dir)
    }
    fn save(&self, id: &str) -> Outcome<()> {
        let prefs = NSUserDefaults::standardUserDefaults();
        let path = NSString::from_str(self.path.to_str().ok_or(FAILED)?);
        prefs.setURL_forKey(
            Some(&NSURL::fileURLWithPath_isDirectory(&path, true)),
            &key(id, "url"),
        );
        prefs.setInteger_forKey(self.dev as isize, &key(id, "dev"));
        prefs.setInteger_forKey(self.ino as isize, &key(id, "ino"));
        Ok(())
    }
}
fn key(id: &str, name: &str) -> objc2::rc::Retained<NSString> {
    NSString::from_str(&format!("inkboat.backup.{id}.{name}"))
}
static PENDING: LazyLock<Mutex<HashMap<String, Grant>>> = LazyLock::new(Default::default);
fn grant(id: &str) -> Outcome<Grant> {
    if !hex(id, 32) {
        return Err(FAILED.into());
    }
    if let Some(g) = io(PENDING.lock())?.get(id) {
        return Ok(g.clone());
    }
    let prefs = NSUserDefaults::standardUserDefaults();
    let url = prefs
        .URLForKey(&key(id, "url"))
        .filter(|u| u.isFileURL())
        .ok_or(FAILED)?;
    Ok(Grant {
        path: PathBuf::from(url.path().ok_or(FAILED)?.to_string()),
        dev: prefs.integerForKey(&key(id, "dev")) as u64,
        ino: prefs.integerForKey(&key(id, "ino")) as u64,
    })
}
fn choose(current: String, restore: bool) -> Outcome<String> {
    use objc2_app_kit::{NSModalResponseCancel, NSModalResponseOK, NSOpenPanel};
    let (tx, rx) = std::sync::mpsc::channel();
    dispatch2::DispatchQueue::main().exec_async(move || {
        let Some(mtm) = objc2::MainThreadMarker::new() else {
            return;
        };
        let dialog = NSOpenPanel::openPanel(mtm);
        dialog.setTitle(Some(&NSString::from_str("选择备份目录")));
        dialog.setMessage(Some(&NSString::from_str(if restore {
            "请选择「砚舟备份」或单本作品文件夹，仅读取备份。"
        } else {
            "保存设置后，将在所选位置使用「砚舟备份」文件夹。"
        })));
        dialog.setPrompt(Some(&NSString::from_str("选择目录")));
        dialog.setCanChooseFiles(false);
        dialog.setCanChooseDirectories(true);
        dialog.setAllowsMultipleSelection(false);
        dialog.setCanCreateDirectories(!restore);
        if let Ok(g) = grant(&current) {
            dialog.setDirectoryURL(Some(&NSURL::fileURLWithPath_isDirectory(
                &NSString::from_str(&g.path.to_string_lossy()),
                true,
            )));
        }
        let panel = dialog.clone();
        let done = block2::RcBlock::new(move |response: objc2_app_kit::NSModalResponse| {
            let result = if response == NSModalResponseCancel {
                Ok(String::new())
            } else if response != NSModalResponseOK {
                Err(FAILED.into())
            } else {
                panel
                    .URL()
                    .filter(|u| u.isFileURL())
                    .and_then(|u| u.path())
                    .ok_or_else(|| FAILED.to_string())
                    .and_then(|path| {
                        if restore {
                            return Ok(path.to_string());
                        }
                        let g = Grant::new(PathBuf::from(path.to_string()))?;
                        let id = uuid();
                        let mut pending = io(PENDING.lock())?;
                        pending.clear();
                        pending.insert(id.clone(), g);
                        Ok(id)
                    })
            };
            let _ = tx.send(result);
        });
        dialog.beginWithCompletionHandler(&done);
    });
    io(rx.recv())?
}
async fn run<T: Send + 'static>(f: impl FnOnce() -> Outcome<T> + Send + 'static) -> Outcome<T> {
    io(blocking(f).await)?
}
/// Backups confined to a directory selected in AppKit.
#[module]
pub struct BackupFolder;
#[module]
impl BackupFolder {
    /// Pick one folder. Cancel returns an empty handle.
    pub async fn choose(current: String) -> Result<String, String> {
        run(move || choose(current, false)).await
    }
    /// Read the reference implementation snapshots once, without creating a persistent grant.
    pub async fn scan() -> Result<String, String> {
        run(|| {
            let root = choose(String::new(), true)?;
            if root.is_empty() {
                return Ok(String::new());
            }
            restore::scan(Path::new(&root))
        })
        .await
    }
    /// Save the reference implementation chapter pairs and independent reference snapshots.
    pub async fn snapshots(folder: String, batch: String, copies: u32) -> Result<String, String> {
        let base = nsh_core::data_dir();
        run(move || snapshots::publish(base, folder, batch, copies)).await
    }
    /// Publish an independent, verified ZIP before overwriting a library.
    pub async fn safety(folder: String, name: String, bytes: Vec<u8>) -> Result<(), String> {
        let base = nsh_core::data_dir();
        run(move || safety_zip(&snapshots::destination(base, &folder)?, &name, &bytes)).await
    }
    /// Display the path without granting path-based access.
    pub fn label(id: String) -> String {
        grant(&id)
            .map(|g| g.path.join(SUB).to_string_lossy().into_owned())
            .unwrap_or_default()
    }
    /// Create or validate the managed directory when saving settings.
    pub async fn prepare(id: String) -> Result<(), String> {
        run(move || {
            let g = grant(&id)?;
            g.open(true)?;
            g.save(&id)?;
            io(PENDING.lock())?.remove(&id);
            Ok(())
        })
        .await
    }
    /// List readable rotation slots as JSON, newest first.
    pub async fn entries(id: String) -> Result<String, String> {
        run(move || entries(&grant(&id)?.open(false)?)).await
    }
    /// Read a rotation slot, incremental manifest or chapter block.
    pub async fn read(id: String, name: String) -> Result<String, String> {
        if !valid(&name) {
            return Err(FAILED.into());
        }
        run(move || read(&grant(&id)?.open(false)?, &name)).await
    }
    /// Atomically publish a verified UTF-8 backup file.
    pub async fn write(id: String, name: String, text: String) -> Result<(), String> {
        run(move || write(&grant(&id)?.open(false)?, &name, &text)).await
    }
    /// Open the managed folder in Finder.
    pub async fn reveal(id: String) -> Result<(), String> {
        run(move || {
            let g = grant(&id)?;
            g.open(false)?;
            let url = NSURL::fileURLWithPath_isDirectory(
                &NSString::from_str(&g.path.join(SUB).to_string_lossy()),
                true,
            );
            if !objc2_app_kit::NSWorkspace::sharedWorkspace().openURL(&url) {
                return Err(FAILED.into());
            }
            Ok(())
        })
        .await
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{fs as disk, os::unix::fs::symlink};
    struct Temp(PathBuf);
    impl Temp {
        fn new() -> Self {
            let dir = std::env::temp_dir().join(format!("inkboat-归帆 {}", uuid()));
            disk::create_dir(&dir).unwrap();
            Self(dir)
        }
        fn grant(&self) -> Grant {
            Grant::new(self.0.clone()).unwrap()
        }
    }
    impl Drop for Temp {
        fn drop(&mut self) {
            disk::remove_dir_all(&self.0).unwrap()
        }
    }
    #[test]
    fn safety_in_managed_and_local_folders_never_replaces_a_file() {
        let root = Temp::new();
        let grant = root.grant();
        grant.open(true).unwrap();
        let id = uuid();
        grant.save(&id).unwrap();
        let name = "砚舟安全备份-20261222-120001-003.zip";
        let mut data = b"PK\x03\x04".to_vec();
        data.resize(100000, 255);
        for (key, path) in [
            (format!("@{id}"), root.0.join(SUB)),
            ("内置".into(), root.0.join("inkboat-archives-内置")),
        ] {
            let dir = snapshots::destination(Some(root.0.clone()), &key).unwrap();
            assert!(safety_zip(&dir, "../bad.zip", &data).is_err());
            assert!(safety_zip(&dir, name, b"not zip").is_err());
            safety_zip(&dir, name, &data).unwrap();
            assert!(safety_zip(&dir, name, &data[..10]).is_err());
            assert_eq!(disk::read(path.join(name)).unwrap(), data);
            assert_eq!(entries(&dir).unwrap(), "[]");
        }
    }
    #[test]
    fn saved_selection_reopens_and_lists_only_rotating_files() {
        let root = Temp::new();
        let choice = root.grant();
        assert!(!root.0.join(SUB).exists());
        let dir = choice.open(true).unwrap();
        let id = uuid();
        choice.save(&id).unwrap();
        assert!(grant("..").is_err());
        let folder = grant(&id).unwrap().open(false).unwrap();
        let block = format!("inkboat-part-{}.json", "a".repeat(64));
        write(&folder, &block, "独立章节").unwrap();
        assert!(write(&folder, &block, "不得覆盖").is_err());
        write(&folder, "inkboat-inc-0.json", "清单").unwrap();
        for text in ["一", "江海🚢".repeat(200000).as_str()] {
            write(&dir, "inkboat-auto-99.json", text).unwrap();
            assert_eq!(read(&folder, "inkboat-auto-99.json").unwrap(), text);
        }
        let root_again = Grant::new(root.0.join(SUB)).unwrap();
        let list: Vec<serde_json::Value> =
            serde_json::from_str(&entries(&root_again.open(true).unwrap()).unwrap()).unwrap();
        assert_eq!(list.len(), 2);
        let full = list.iter().find(|v| v["slot"] == 100).unwrap();
        assert_eq!(full["size"], 2000000);
        assert_eq!(full["incremental"], false);
        assert!(
            list.iter()
                .any(|r| r["incremental"] == true && r["slot"] == 1)
        );
        for name in ["url", "dev", "ino"] {
            NSUserDefaults::standardUserDefaults().removeObjectForKey(&key(&id, name))
        }
        assert!(grant(&id).is_err());
    }
    #[test]
    fn no_unmanaged_directories_or_redirected_writes() {
        let temp = Temp::new();
        let g = temp.grant();
        let path = temp.0.join(SUB);
        disk::create_dir(&path).unwrap();
        assert!(g.open(true).is_err());
        assert_eq!(disk::read_dir(&path).unwrap().count(), 0);
        disk::remove_dir(&path).unwrap();
        let dir = g.open(true).unwrap();
        let original = temp.0.join("original");
        disk::write(&original, b"original").unwrap();
        let name = "inkboat-auto-0.json";
        symlink(&original, path.join(name)).unwrap();
        assert!(read(&dir, name).is_err());
        assert!(write(&dir, name, "other").is_err());
        disk::remove_file(path.join(name)).unwrap();
        disk::hard_link(&original, path.join(name)).unwrap();
        assert!(read(&dir, name).is_err());
        assert!(write(&dir, name, "other").is_err());
        let moved = temp.0.join("moved");
        disk::rename(&path, &moved).unwrap();
        symlink(&moved, &path).unwrap();
        assert!(g.open(false).is_err());
        assert!(g.open(true).is_err());
        assert_eq!(disk::read_to_string(original).unwrap(), "original");
    }
    #[test]
    fn reject_foreign_filenames_and_replaced_parent() {
        for name in [
            "../inkboat-auto-0.json",
            "inkboat-auto-00.json",
            "inkboat-auto-100.json",
            "inkboat-inc-1.json/../x",
            "inkboat-part-00.json",
            "/tmp/file",
            "inkboat-auto-0.json\0",
            "inkboat-inc-+1.json",
        ] {
            assert!(!valid(name))
        }
        let temp = Temp::new();
        let path = temp.0.join("选择目录");
        disk::create_dir(&path).unwrap();
        let g = Grant::new(path.clone()).unwrap();
        disk::rename(&path, temp.0.join("moved")).unwrap();
        disk::create_dir(&path).unwrap();
        assert!(g.open(true).is_err());
        assert!(!path.join(SUB).exists());
    }
}
