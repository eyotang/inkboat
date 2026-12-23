//! A narrowly scoped NSH module. Neither TSX nor a model can choose an
//! executable, command line, child environment or working directory.
mod scripts;
#[cfg(target_os = "macos")]
mod library_lock;
#[cfg(target_os = "macos")]
mod study_lock;
mod rank_export;
#[cfg(target_os = "macos")]
mod backup_folder;
use nsh_core::prelude::*;
use std::{
    collections::BTreeMap,
    io::{BufRead, BufReader, Read, Write},
    path::PathBuf,
    process::{Child, ChildStdin, ChildStdout, Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicU32, Ordering},
    },
};

#[native_module("inkboat-native")]
fn native(registry: &mut Registry) {
    registry.module::<PiRuntime>();
    #[cfg(target_os = "macos")]
    registry.module::<library_lock::LibraryLock>();
    #[cfg(target_os = "macos")]
    registry.module::<study_lock::StudyLock>();
    registry.module::<rank_export::RankExport>();
    registry.module::<rank_export::ReportExport>();
    #[cfg(target_os = "macos")]
    registry.module::<backup_folder::BackupFolder>();
}

const LIMIT: u64 = 1024 * 1024;
const REV: &str = "48c8f322844087ff6cd80885f093ad44557647d1";
const UNAVAILABLE: &str = "Pi 1.3.0 运行环境不可用，请检查应用安装包";
const CLOSED: &str = "Pi 会话已结束";
static NEXT: AtomicU32 = AtomicU32::new(1);
static ACTIVE: Mutex<BTreeMap<u32, Worker>> = Mutex::new(BTreeMap::new());

struct Worker {
    child: Child,
    input: Arc<Mutex<ChildStdin>>,
    output: Arc<Mutex<BufReader<ChildStdout>>>,
}
impl Drop for Worker {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}
fn runtime() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let root = exe.parent()?.parent()?.join("Resources/agent-pi");
    // The NSH development host isn't an application bundle.
    #[cfg(debug_assertions)]
    let root = if !root.is_dir() {
        std::env::var_os("INKBOAT_PI_ROOT")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("/Applications/InkBoat.app/Contents/Resources/agent-pi"))
    } else {
        root
    };
    let root = root.canonicalize().ok()?;
    let manifest: serde_json::Value =
        serde_json::from_slice(&std::fs::read(root.join("runtime.json")).ok()?).ok()?;
    (manifest["commit"] == REV
        && manifest["nodeVersion"] == "22.21.1"
        && manifest["piVersion"] == "1.3.0"
        && root.join("pi/dist/bundle/index.js").is_file())
    .then_some(root)
}
fn stream<T>(id: u32, select: impl FnOnce(&Worker) -> T) -> Result<T, String> {
    let slot = ACTIVE.lock().map_err(|_| CLOSED)?;
    slot.get(&id).map(select).ok_or_else(|| CLOSED.into())
}
fn line(reader: &mut impl BufRead) -> Result<String, String> {
    let mut value = String::new();
    reader
        .take(LIMIT + 1)
        .read_line(&mut value)
        .map_err(|_| CLOSED)?;
    if value.len() as u64 > LIMIT || !value.ends_with('\n') {
        return Err(CLOSED.into());
    }
    value.pop();
    Ok(value)
}

/// Separate subprocesses keep parallel writing threads and their tools apart.
#[module]
pub struct PiRuntime;
#[module]
impl PiRuntime {
    /// Evaluate a confirmed computation in a fresh, restricted QuickJS context.
    pub async fn calculate(
        ticket: String,
        source: String,
        input: String,
    ) -> Result<String, String> {
        blocking(move || scripts::run(ticket, source, input))
            .await
            .map_err(|_| "无法启动脚本计算".to_string())?
    }
    /// Stop the calculation associated with this approval.
    pub fn interrupt(ticket: String) {
        scripts::interrupt(&ticket)
    }
    /// Start a clean SDK worker. Returns a generation, never an OS process id.
    pub async fn open() -> Result<u32, String> {
        blocking(|| -> Result<u32, String> {
            let mut slot = ACTIVE.lock().map_err(|_| CLOSED)?;
            if slot.len() >= 4 {
                return Err("请先完成或取消一轮 Pi 对话".into());
            }
            let root = runtime().ok_or(UNAVAILABLE)?;
            let mut child = Command::new(root.join("bin/node"))
                .current_dir(&root)
                .env_clear()
                .env("HOME", &root)
                .env("PI_OFFLINE", "1")
                .env("PI_CODING_AGENT_DIR", root.join("config"))
                .arg("--permission")
                .arg(format!("--allow-fs-read={}", root.display()))
                .args([
                    "--no-addons",
                    "--input-type=module",
                    "-e",
                    include_str!("agent.mjs"),
                ])
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::null())
                .spawn()
                .map_err(|_| UNAVAILABLE)?;
            let id = NEXT.fetch_add(1, Ordering::Relaxed);
            slot.insert(
                id,
                Worker {
                    input: Arc::new(Mutex::new(child.stdin.take().ok_or(CLOSED)?)),
                    output: Arc::new(Mutex::new(BufReader::new(
                        child.stdout.take().ok_or(CLOSED)?,
                    ))),
                    child,
                },
            );
            Ok(id)
        })
        .await
        .map_err(|_| UNAVAILABLE)?
    }
    /// Send a single bounded protocol frame, off the UI thread.
    pub async fn send(id: u32, data: String) -> Result<(), String> {
        if data.len() as u64 >= LIMIT || data.contains(['\n', '\r']) {
            return Err("Pi 消息过长或无效".into());
        }
        let input = stream(id, |w| w.input.clone())?;
        blocking(move || {
            let mut input = input.lock().map_err(|_| CLOSED)?;
            writeln!(input, "{data}").map_err(|_| CLOSED.to_string())
        })
        .await
        .map_err(|_| CLOSED)?
    }
    /// Receive one complete frame. Cancellation interrupts a blocked read.
    pub async fn receive(id: u32) -> Result<String, String> {
        let output = stream(id, |w| w.output.clone())?;
        blocking(move || line(&mut *output.lock().map_err(|_| CLOSED)?))
            .await
            .map_err(|_| CLOSED)?
    }
    /// Kill only the matching generation and reap it, even on cancellation.
    pub fn stop(id: u32) {
        if let Ok(mut slot) = ACTIVE.lock() {
            let worker = slot.remove(&id);
            drop(slot);
            drop(worker);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn framing() {
        let mut text = "甲\n乙\n不完整".as_bytes();
        assert_eq!(line(&mut text).unwrap(), "甲");
        assert_eq!(line(&mut text).unwrap(), "乙");
        assert!(line(&mut text).is_err());
        assert!(line(&mut vec![b'x'; LIMIT as usize + 3].as_slice()).is_err());
        assert!(line(&mut &b""[..]).is_err());
    }
}
