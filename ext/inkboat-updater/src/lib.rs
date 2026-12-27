//! Only the embedded helper may be started. No URL, program or destination
//! path is accepted from the renderer. Update checks use public signed metadata.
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
    registry.module::<CliModels>();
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
fn launch(current: String, expected: String) -> Result<u32, String> {
    let mut slot = SESSION.lock().map_err(|_| FAIL)?;
    if slot.is_some() {
        return Err("已有更新任务".into());
    }
    let mut session = spawn_helper(std::env::current_exe().map_err(|_| FAIL)?)?;
    let id = session.id;
    let request = serde_json::json!({"current":current,"expected":expected});
    writeln!(session.child.stdin.as_mut().ok_or(FAIL)?, "{request}").map_err(|_| FAIL)?;
    *slot = Some(session);
    Ok(id)
}

/// Signed release updates for this installation.
#[module]
pub struct DesktopUpdater;
#[module]
impl DesktopUpdater {
    /// Ask the kernel for a route on hosts without NSH path notifications.
    /// UDP connect selects a local route only. No packet or DNS query is sent.
    pub fn route() -> bool {
        use std::net::UdpSocket;
        fn reachable(bind: &str, destination: &str) -> Option<bool> {
            let socket = UdpSocket::bind(bind).ok()?;
            match socket.connect(destination) {
                Ok(()) => Some(true),
                Err(e)
                    if matches!(
                        e.kind(),
                        std::io::ErrorKind::NetworkUnreachable
                            | std::io::ErrorKind::HostUnreachable
                            | std::io::ErrorKind::AddrNotAvailable
                    ) =>
                {
                    Some(false)
                }
                Err(_) => None,
            }
        }
        // A restricted socket API alone is not evidence of an offline device.
        let v4 = reachable("0.0.0.0:0", "192.0.2.1:443");
        if v4 == Some(true) {
            return true;
        }
        let v6 = reachable("[::]:0", "[2001:db8::1]:443");
        v6 == Some(true) || (v4.is_none() && v6.is_none())
    }
    /// Start a version check or download the approved version.
    pub async fn begin(current: String, expected: String) -> Result<u32, String> {
        blocking(move || launch(current, expected))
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

fn spawn_helper(arg: PathBuf) -> Result<Session, String> {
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
        cmd.arg(&arg)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
    };
    let mut child = start().map_err(|_| {
        let _ = fs::remove_dir_all(&dir);
        FAIL
    })?;
    // Keep the CLI binary available for macOS code-signature validation
    // until the child exits. Session::drop removes its private directory.
    #[cfg(unix)]
    if arg != std::path::Path::new("--cli") {
        let _ = fs::remove_file(&path);
        let _ = fs::remove_dir(&dir);
    }
    let output = Arc::new(Mutex::new(BufReader::new(child.stdout.take().ok_or(FAIL)?)));
    Ok(Session {
        id,
        child,
        output,
        dir,
        ready: false,
        installing: false,
    })
}

const CLI_ERROR: &str = "命令行模型调用失败，请检查安装、登录和模型权限";
static CLI: Mutex<Vec<Session>> = Mutex::new(Vec::new());

/// CLI model discovery and text requests use their own pipes, never the updater session.
#[module]
pub struct CliModels;
#[module]
impl CliModels {
    /// Open a bounded model catalog or text request.
    pub async fn open(provider: String, model: String, prompt: String) -> Result<u32, String> {
        blocking(move || -> Result<u32, String> {
            if prompt.len() > 2_000_000 || model.len() > 120 || provider.len() > 16 {
                return Err(CLI_ERROR.into());
            }
            let mut session = spawn_helper("--cli".into()).map_err(|_| CLI_ERROR)?;
            let request = serde_json::json!({"provider":provider,"model":model,"prompt":prompt});
            writeln!(session.child.stdin.as_mut().ok_or(CLI_ERROR)?, "{request}")
                .map_err(|_| CLI_ERROR)?;
            let mut jobs = CLI.lock().map_err(|_| CLI_ERROR)?;
            if jobs.len() >= 12 {
                return Err(CLI_ERROR.into());
            }
            let id = session.id;
            jobs.push(session);
            Ok(id)
        })
        .await
        .map_err(|_| CLI_ERROR)?
    }
    /// Read one result without exposing logs or credentials.
    pub async fn read(id: u32) -> Result<String, String> {
        blocking(move || -> Result<String, String> {
            let output = CLI
                .lock()
                .map_err(|_| CLI_ERROR)?
                .iter()
                .find(|s| s.id == id)
                .ok_or(CLI_ERROR)?
                .output
                .clone();
            let mut line = String::new();
            (&mut *output.lock().map_err(|_| CLI_ERROR)?)
                .take(12 * 1024 * 1024)
                .read_line(&mut line)
                .map_err(|_| CLI_ERROR)?;
            if !line.ends_with('\n') {
                return Err(CLI_ERROR.into());
            }
            Ok(line)
        })
        .await
        .map_err(|_| CLI_ERROR)?
    }
    /// Cancel the CLI request and release its pipe.
    pub fn stop(id: u32) {
        if let Ok(mut jobs) = CLI.lock() {
            if let Some(i) = jobs.iter().position(|s| s.id == id) {
                let job = jobs.swap_remove(i);
                std::thread::spawn(move || drop(job));
            }
        }
    }
}
