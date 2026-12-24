//! Only the embedded updater may be started. No URL, program or destination
//! path is accepted from the renderer. Authentication stays on a private pipe.
use nsh_core::prelude::*;
use std::{
    fs,
    io::{BufRead, BufReader, Read, Write},
    path::PathBuf,
    process::{Child, ChildStdout, Command, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicU32, Ordering},
    },
};

#[native_module("inkboat-updater")]
fn native(registry: &mut Registry) {
    registry.module::<DesktopUpdater>();
}

const FAIL: &str = "无法启动更新服务，请从发布页手动更新";
const GONE: &str = "更新请求已结束";
const HELPER: &[u8] = include_bytes!(concat!(env!("OUT_DIR"), "/installer.bin"));
static NEXT: AtomicU32 = AtomicU32::new(1);
static SESSION: Mutex<Option<Session>> = Mutex::new(None);
struct Session {
    id: u32,
    child: Child,
    output: Arc<Mutex<BufReader<ChildStdout>>>,
    dir: PathBuf,
    ready: bool,
    installing: bool,
}
impl Drop for Session {
    fn drop(&mut self) {
        self.child.stdin.take();
        let _ = self.child.wait();
        let _ = fs::remove_dir_all(&self.dir);
    }
}
fn launch(token: String, current: String, expected: String) -> Result<u32, String> {
    let mut slot = SESSION.lock().map_err(|_| FAIL)?;
    if slot.is_some() {
        return Err("已有更新任务".into());
    }
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!(
        "inkboat-{:016x}",
        getrandom::u64().map_err(|_| FAIL)?
    ));
    let mut builder = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder.create(&dir).map_err(|_| FAIL)?;
    let path = dir.join(if cfg!(windows) {
        "InkBoatBridge.exe"
    } else {
        "update"
    });
    let start = || -> std::io::Result<Child> {
        fs::write(&path, HELPER)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&path, fs::Permissions::from_mode(0o700))?;
        }
        let mut cmd = Command::new(&path);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        cmd.arg(std::env::current_exe()?)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
    };
    let mut child = start().map_err(|_| {
        let _ = fs::remove_dir_all(&dir);
        FAIL
    })?;
    #[cfg(unix)]
    {
        let _ = fs::remove_file(&path);
        let _ = fs::remove_dir(&dir);
    }
    let output = Arc::new(Mutex::new(BufReader::new(child.stdout.take().ok_or(FAIL)?)));
    let mut session = Session {
        id,
        child,
        output,
        dir,
        ready: false,
        installing: false,
    };
    let request = serde_json::json!({"token":token,"current":current,"expected":expected});
    writeln!(session.child.stdin.as_mut().ok_or(FAIL)?, "{request}").map_err(|_| FAIL)?;
    *slot = Some(session);
    Ok(id)
}

/// Signed release updates for this installation.
#[module]
pub struct DesktopUpdater;
#[module]
impl DesktopUpdater {
    /// Start a version check or download the approved version.
    pub async fn begin(token: String, current: String, expected: String) -> Result<u32, String> {
        blocking(move || launch(token, current, expected))
            .await
            .map_err(|_| FAIL)?
    }
    /// Read the next bounded status frame.
    pub async fn receive(id: u32) -> Result<String, String> {
        blocking(move || -> Result<String, String> {
            let output = SESSION
                .lock()
                .map_err(|_| GONE)?
                .as_ref()
                .filter(|s| s.id == id)
                .ok_or(GONE)?
                .output
                .clone();
            let mut line = String::new();
            (&mut *output.lock().map_err(|_| GONE)?)
                .take(512 * 1024)
                .read_line(&mut line)
                .map_err(|_| FAIL)?;
            if !line.ends_with('\n') {
                return Err(FAIL.into());
            }
            if line.trim() == r#"{"ready":true}"# {
                SESSION
                    .lock()
                    .map_err(|_| GONE)?
                    .as_mut()
                    .filter(|s| s.id == id)
                    .ok_or(GONE)?
                    .ready = true;
            }
            Ok(line)
        })
        .await
        .map_err(|_| FAIL)?
    }
    /// Cancel the matching operation and discard its staged files.
    pub fn stop(id: u32) {
        if let Ok(mut slot) = SESSION.lock() {
            if slot.as_ref().is_some_and(|s| s.id == id && !s.installing) {
                if let Some(session) = slot.take() {
                    std::thread::spawn(move || drop(session));
                }
            }
        }
    }
    /// Arm a verified update for installation after this application exits.
    pub fn install(id: u32) -> Result<(), String> {
        let mut slot = SESSION.lock().map_err(|_| GONE)?;
        let s = slot
            .as_mut()
            .filter(|s| s.id == id && s.ready && !s.installing)
            .ok_or(GONE)?;
        s.child
            .stdin
            .as_mut()
            .ok_or(GONE)?
            .write_all(b"install\n")
            .map_err(|_| GONE)?;
        // Keep the pipe open until this app actually terminates.
        s.installing = true;
        Ok(())
    }
}
