// A descriptor stays open for an entire batch. The ordinary library lock
// is held only for the short, durable checkpoints between model requests.
use nsh_core::prelude::*;
use rustix::fs::{Mode, OFlags, open, openat};
use std::{
    collections::BTreeMap,
    fs::File,
    io::{Read, Write},
    path::Path,
    sync::{
        Mutex,
        atomic::{AtomicU32, Ordering},
    },
};
const ERROR: &str = "无法检查拆书任务，请稍后重试";
static HELD: Mutex<BTreeMap<u32, File>> = Mutex::new(BTreeMap::new());
static NEXT: AtomicU32 = AtomicU32::new(1);
fn valid(id: &str) -> bool {
    id.parse::<u64>()
        .is_ok_and(|n| n > 0 && n <= 9007199254740991 && n.to_string() == id)
}
fn open_file(base: &Path, id: &str, create: bool) -> Result<File, String> {
    // The shared reference index worker owns a separate descriptor. Numeric
    // book scans intentionally exclude it from per-chapter analysis progress.
    if id != "index" && !valid(id) {
        return Err(ERROR.into());
    }
    let flags = OFlags::CLOEXEC | OFlags::NOFOLLOW | OFlags::NONBLOCK;
    let dir = open(
        base,
        flags | OFlags::DIRECTORY | OFlags::RDONLY,
        Mode::empty(),
    )
    .map_err(|_| ERROR)?;
    let access = if create {
        OFlags::CREATE | OFlags::RDWR
    } else {
        OFlags::RDONLY
    };
    let file = File::from(
        openat(
            dir,
            format!("study-{id}.lock"),
            flags | access,
            Mode::from_raw_mode(0o600),
        )
        .map_err(|_| ERROR)?,
    );
    let m = file.metadata().map_err(|_| ERROR)?;
    if !m.is_file() || std::os::unix::fs::MetadataExt::nlink(&m) != 1 {
        return Err(ERROR.into());
    }
    Ok(file)
}
fn acquire(base: &Path, id: &str, numbers: &str) -> Result<Option<File>, String> {
    let rows: Vec<u32> = serde_json::from_str(numbers).map_err(|_| ERROR)?;
    if rows.len() > 5 || rows.contains(&0) || (id == "index" && !rows.is_empty()) {
        return Err(ERROR.into());
    }
    let mut file = open_file(base, id, true)?;
    match file.try_lock() {
        Ok(()) => {}
        Err(std::fs::TryLockError::WouldBlock) => return Ok(None),
        Err(_) => return Err(ERROR.into()),
    }
    let raw = serde_json::to_vec(&rows).map_err(|_| ERROR)?;
    file.set_len(0).map_err(|_| ERROR)?;
    file.write_all(&raw).map_err(|_| ERROR)?;
    Ok(Some(file))
}
fn scan(base: &Path) -> Result<BTreeMap<String, Vec<u32>>, String> {
    let mut result = BTreeMap::new();
    for entry in std::fs::read_dir(base).map_err(|_| ERROR)? {
        let name = entry.map_err(|_| ERROR)?.file_name();
        let Some(id) = name
            .to_str()
            .and_then(|s| s.strip_prefix("study-"))
            .and_then(|s| s.strip_suffix(".lock"))
            .filter(|s| valid(s))
        else {
            continue;
        };
        let file = open_file(base, id, false)?;
        match file.try_lock_shared() {
            Ok(()) => continue,
            Err(std::fs::TryLockError::WouldBlock) => {}
            Err(_) => return Err(ERROR.into()),
        }
        let mut raw = String::new();
        file.take(96).read_to_string(&mut raw).map_err(|_| ERROR)?;
        // An owner may still be installing its numbers. It already owns the book.
        let rows = serde_json::from_str::<Vec<u32>>(&raw).unwrap_or_default();
        result.insert(id.to_owned(), rows);
    }
    Ok(result)
}
/// Coordinates analysis of a book across desktop processes.
#[module]
pub struct StudyLock;
#[module]
impl StudyLock {
    /// Hold a book lock or the shared "index" worker. Zero means busy.
    pub fn enter(id: String, numbers: String) -> Result<u32, String> {
        let base = nsh_core::data_dir().ok_or(ERROR)?;
        std::fs::create_dir_all(&base).map_err(|_| ERROR)?;
        let Some(file) = acquire(&base, &id, &numbers)? else {
            return Ok(0);
        };
        let mut held = HELD.lock().map_err(|_| ERROR)?;
        let token = NEXT.fetch_add(1, Ordering::Relaxed);
        if token == 0 || held.contains_key(&token) {
            return Err(ERROR.into());
        }
        held.insert(token, file);
        Ok(token)
    }
    /// Release a locally held token.
    pub fn leave(token: u32) {
        if let Ok(mut held) = HELD.lock() {
            held.remove(&token);
        }
    }
    /// Return active book IDs and chapter numbers as JSON.
    pub fn active() -> Result<String, String> {
        let base = nsh_core::data_dir().ok_or(ERROR)?;
        if !base.exists() {
            return Ok("{}".into());
        }
        serde_json::to_string(&scan(&base)?).map_err(|_| ERROR.into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn process_ownership() {
        const CHILD: &str = "INKBOAT_STUDY_LOCK_PID";
        let parent = std::env::var(CHILD).ok();
        let id = parent
            .clone()
            .unwrap_or_else(|| std::process::id().to_string());
        let base = std::env::temp_dir().join(format!("study-lock-{id}"));
        if parent.is_some() {
            assert!(acquire(&base, "index", "[]").unwrap().is_none());
            assert_eq!(scan(&base).unwrap()["17"], vec![1, 4]);
            assert!(acquire(&base, "17", "[2]").unwrap().is_none());
            let other = acquire(&base, "18", "[]").unwrap().unwrap();
            assert_eq!(scan(&base).unwrap().len(), 2);
            std::mem::forget(other);
            return;
        }
        std::fs::create_dir(&base).unwrap();
        assert!(acquire(&base, "../book", "[2]").is_err());
        assert!(acquire(&base, "17", "[0]").is_err());
        assert!(acquire(&base, "index", "[1]").is_err());
        assert!(acquire(&base, "17", "[1,2,3,4,5,6]").is_err());
        let lane = acquire(&base, "index", "[]").unwrap().unwrap();
        let owner = acquire(&base, "17", "[1,4]").unwrap().unwrap();
        assert!(
            std::process::Command::new(std::env::current_exe().unwrap())
                .env(CHILD, id)
                .args(["--exact", "study_lock::tests::process_ownership"])
                .status()
                .unwrap()
                .success()
        );
        assert_eq!(scan(&base).unwrap().len(), 1);
        drop(owner);
        assert!(scan(&base).unwrap().is_empty());
        assert!(acquire(&base, "17", "[2]").unwrap().is_some());
        drop(lane);
        assert!(acquire(&base, "index", "[]").unwrap().is_some());
        for id in ["17", "18", "index"] {
            std::fs::remove_file(base.join(format!("study-{id}.lock"))).unwrap();
        }
        std::fs::remove_dir(base).unwrap();
    }
}
