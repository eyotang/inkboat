// Each client holds a different descriptor. The OS releases the lock on exit.
use nsh_core::prelude::*;
use rustix::fs::{Mode, OFlags, open, openat};
use std::{
    fs::File,
    path::Path,
    sync::{
        Mutex,
        atomic::{AtomicU32, Ordering},
    },
};
static GUARD: Mutex<Option<(u32, File)>> = Mutex::new(None);
static NEXT: AtomicU32 = AtomicU32::new(1);
const ERROR: &str = "无法锁定砚舟书库";

fn acquire(base: &Path) -> Result<Option<File>, String> {
    std::fs::create_dir_all(base).map_err(|_| ERROR)?;
    let flags = OFlags::CLOEXEC | OFlags::NOFOLLOW | OFlags::NONBLOCK;
    let dir = open(
        base,
        flags | OFlags::DIRECTORY | OFlags::RDONLY,
        Mode::empty(),
    )
    .map_err(|_| ERROR)?;
    let file = File::from(
        openat(
            dir,
            "inkboat-library.lock",
            flags | OFlags::CREATE | OFlags::RDWR,
            Mode::from_raw_mode(0o600),
        )
        .map_err(|_| ERROR)?,
    );
    if !file.metadata().map_err(|_| ERROR)?.is_file() {
        return Err(ERROR.into());
    }
    match file.try_lock() {
        Ok(()) => Ok(Some(file)),
        Err(std::fs::TryLockError::WouldBlock) => Ok(None),
        Err(_) => Err(ERROR.into()),
    }
}

/// Exclusive access to the two application-owned library files.
#[module]
pub struct LibraryLock;
#[module]
impl LibraryLock {
    /// Zero means a different writer owns the library.
    pub fn enter() -> Result<u32, String> {
        let base = nsh_core::data_dir().ok_or(ERROR)?;
        let mut guard = GUARD.lock().map_err(|_| ERROR)?;
        if guard.is_some() {
            return Ok(0);
        }
        let Some(file) = acquire(&base)? else {
            return Ok(0);
        };
        let id = NEXT.fetch_add(1, Ordering::Relaxed);
        if id != 0 {
            *guard = Some((id, file));
        }
        Ok(id)
    }
    /// Both files are replaced with rename. Detect a new file without
    /// transferring two complete manuscripts to JS on every keystroke.
    pub fn stamp() -> Result<String, String> {
        use std::os::unix::fs::MetadataExt;
        let base = nsh_core::data_dir().ok_or(ERROR)?;
        let mut out = String::new();
        for name in ["inkboat-library.json", "inkboat-recovery.json"] {
            match std::fs::symlink_metadata(base.join(name)) {
                Ok(m) if m.is_file() => out.push_str(&format!(
                    "{}:{}:{}:{}:{}:{}:{}|",
                    m.dev(),
                    m.ino(),
                    m.size(),
                    m.ctime(),
                    m.ctime_nsec(),
                    m.mtime(),
                    m.mtime_nsec()
                )),
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => out.push_str("-|"),
                _ => return Err(ERROR.into()),
            }
        }
        Ok(out)
    }
    /// Only the acquiring client can release this descriptor.
    pub fn leave(id: u32) {
        if let Ok(mut guard) = GUARD.lock() {
            if guard.as_ref().is_some_and(|(owner, _)| *owner == id) {
                *guard = None;
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn independent_process() {
        const CHILD: &str = "INKBOAT_LOCK_TEST_PID";
        if let Ok(parent) = std::env::var(CHILD) {
            let pid = parent.parse::<u32>().unwrap();
            let dir = std::env::temp_dir().join(format!("inkboat-child-lock-{pid}"));
            assert!(acquire(&dir).unwrap().is_none());
            std::fs::write(dir.join("observed"), b"ok").unwrap();
            return;
        }
        let pid = std::process::id();
        let dir = std::env::temp_dir().join(format!("inkboat-child-lock-{pid}"));
        std::fs::create_dir(&dir).unwrap();
        let owner = acquire(&dir).unwrap().unwrap();
        let status = std::process::Command::new(std::env::current_exe().unwrap())
            .env(CHILD, pid.to_string())
            .args(["--exact", "library_lock::tests::independent_process"])
            .status()
            .unwrap();
        assert!(status.success());
        assert_eq!(std::fs::read(dir.join("observed")).unwrap(), b"ok");
        drop(owner);
        assert!(acquire(&dir).unwrap().is_some());
        for name in ["observed", "inkboat-library.lock"] {
            std::fs::remove_file(dir.join(name)).unwrap();
        }
        std::fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn exclusive_until_drop() {
        let base = std::env::temp_dir().join(format!("inkboat-lock-{}", std::process::id()));
        std::fs::create_dir(&base).unwrap();
        let first = acquire(&base).unwrap().unwrap();
        assert!(acquire(&base).unwrap().is_none());
        drop(first);
        assert!(acquire(&base).unwrap().is_some());
        let path = base.join("inkboat-library.lock");
        std::fs::remove_file(&path).unwrap();
        std::os::unix::fs::symlink(base.join("other"), &path).unwrap();
        assert!(acquire(&base).is_err());
        assert!(!base.join("other").exists());
        std::fs::remove_file(path).unwrap();
        std::fs::remove_dir(base).unwrap();
    }
}
