//! Local capture and memory-backed playback. No device is queried at registration.
//! One stream has one worker. Only its own token can read, stop or discard it.
use nsh_core::prelude::*;
use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicU32, Ordering},
    },
    time::{Duration, Instant},
};

#[cfg(target_os = "linux")]
#[path = "linux.rs"]
mod input;
#[cfg(target_os = "macos")]
#[path = "macos.rs"]
mod input;
#[cfg(windows)]
#[path = "windows.rs"]
mod input;

#[cfg(target_os = "linux")]
mod output;
#[cfg(target_os = "linux")]
mod stream;

#[cfg(any(windows, target_os = "macos", target_os = "linux"))]
mod memory;

#[native_module("inkboat-voice")]
fn native(registry: &mut Registry) {
    registry.module::<SparkMicrophone>();
    registry.module::<SparkOutput>();
    registry.module::<SpeechMemory>();
}

const LIMIT: usize = 4 * 1024 * 1024 - 44; // same budget as sparkMedia.mediaLimit minus WAV header
const STALL: Duration = Duration::from_secs(3);
static NEXT: AtomicU32 = AtomicU32::new(1);
static SESSION: Mutex<Option<(u32, Arc<Capture>)>> = Mutex::new(None);

struct Buffer {
    // First byte is a status, followed by mono S16LE at 16 kHz.
    frame: Vec<u8>,
    count: usize,
    last_poll: Instant,
    last_input: Instant,
    awaiting_permission: bool,
    stopping: bool,
    revoked: bool,
    released: bool,
    error: Option<&'static str>,
}

impl Buffer {
    fn live(&mut self) -> bool {
        if self.stopping || self.released || self.error.is_some() {
            return false;
        }
        let timeout = if self.awaiting_permission {
            Duration::from_secs(60)
        } else {
            STALL
        };
        if self.last_poll.elapsed() >= STALL || self.last_input.elapsed() >= timeout {
            self.error = Some("interrupted");
            return false;
        }
        true
    }
}

struct Capture(Mutex<Buffer>);

impl Capture {
    fn new() -> Self {
        Self(Mutex::new(Buffer {
            frame: vec![0],
            count: 0,
            last_poll: Instant::now(),
            last_input: Instant::now(),
            awaiting_permission: true,
            stopping: false,
            revoked: false,
            released: false,
            error: None,
        }))
    }

    fn live(&self) -> bool {
        self.0.lock().is_ok_and(|mut b| b.live())
    }

    fn arm(&self) -> bool {
        let Ok(mut b) = self.0.lock() else {
            return false;
        };
        if !b.live() {
            return false;
        }
        b.awaiting_permission = false;
        b.last_input = Instant::now();
        true
    }

    fn push(&self, samples: &[i16]) -> bool {
        let Ok(mut b) = self.0.lock() else {
            return false;
        };
        if !b.live() {
            return false;
        }
        let n = samples.len().min((LIMIT - b.count) / 2);
        if n > 0 {
            b.awaiting_permission = false;
            b.last_input = Instant::now();
            b.count += n * 2;
            b.frame.reserve(n * 2);
            for sample in &samples[..n] {
                b.frame.extend_from_slice(&sample.to_le_bytes());
            }
        }
        b.stopping = b.count == LIMIT;
        !b.stopping
    }

    fn stop(&self) {
        if let Ok(mut b) = self.0.lock() {
            b.stopping = true;
        }
    }

    fn run(&self, record: impl FnOnce(&Self) -> Result<(), &'static str>) {
        let result = record(self);
        if let Ok(mut b) = self.0.lock() {
            // A successful end frame is published only after the OS handle has closed.
            b.released = result != Err("release");
            if let Err(error) = result {
                // Only an unconfirmed release supersedes an earlier capture failure.
                if !b.released || b.error.is_none() {
                    b.error = Some(error);
                }
            } else if !b.stopping {
                b.error = Some("interrupted");
            }
        }
    }

    fn read(&self) -> Vec<u8> {
        let Ok(mut b) = self.0.lock() else {
            return vec![4];
        };
        if b.revoked {
            return vec![4];
        }
        b.live();
        b.last_poll = Instant::now();
        if let Some(error) = b.error {
            return vec![match error {
                "denied" => 2,
                "device" => 3,
                "release" => 5,
                "reset" => 6,
                _ => 4,
            }];
        }
        let mut out = std::mem::replace(&mut b.frame, vec![0]);
        out[0] = u8::from(b.released);
        out
    }
}

fn start(record: fn(&Capture) -> Result<(), &'static str>) -> Result<u32, String> {
    let mut slot = SESSION.lock().map_err(|_| "busy")?;
    if let Some((_, s)) = slot.as_ref() {
        // A stale renderer or a revoked token is not a driver acknowledgement.
        // Keep the slot fenced even after the watchdog has requested stop.
        let b = s.0.lock().map_err(|_| "busy")?;
        if !b.released || (!b.revoked && b.last_poll.elapsed() < STALL) {
            return Err("busy".into());
        }
    }
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    let stream = Arc::new(Capture::new());
    let worker = stream.clone();
    std::thread::Builder::new()
        .name("inkboat-voice".into())
        .spawn(move || worker.run(record))
        .map_err(|_| "device")?;
    *slot = Some((id, stream));
    Ok(id)
}

/// Local voice notes. No session is opened until the user presses Record.
#[module]
pub struct SparkMicrophone;
#[module]
impl SparkMicrophone {
    /// Returns immediately, even while the system permission sheet is open.
    pub fn begin() -> Result<u32, String> {
        start(|s| {
            #[cfg(target_os = "macos")]
            input::authorize(s)?;
            // Never open a device following a revoked or late grant.
            if !s.arm() {
                return Ok(());
            }
            input::record(s)
        })
    }

    /// 0 live, 1 released, 2 denied, 3 device, 4 interrupted/stale,
    /// 5 release unconfirmed, 6 reset failed but closed. Then new PCM only.
    pub fn read(id: u32) -> Vec<u8> {
        if let Ok(slot) = SESSION.lock()
            && let Some((token, s)) = slot.as_ref()
            && id == *token
        {
            return s.read();
        }
        vec![4]
    }

    /// Stop accepting new audio immediately. Drain the final packet with read().
    pub fn stop(id: u32) {
        if let Ok(slot) = SESSION.lock()
            && let Some((token, s)) = slot.as_ref()
            && id == *token
        {
            s.stop();
        }
    }

    /// Revoke PCM immediately. Repeated calls only check the same worker's
    /// receipt: 0 pending, 1 released, 5 unconfirmed, 6 reset failed but closed.
    pub fn cancel(id: u32) -> u32 {
        if let Ok(slot) = SESSION.lock()
            && let Some((token, s)) = slot.as_ref()
            && *token == id
            && let Ok(mut b) = s.0.lock()
        {
            b.stopping = true;
            b.revoked = true;
            b.frame.clear();
            return match b.error {
                Some("release") => 5,
                Some("reset") => 6,
                _ => u32::from(b.released),
            };
        }
        5
    }
}

/// The shared Windows/Linux entry installs this port only on Linux.
#[module]
pub struct SparkOutput;
#[module]
impl SparkOutput {
    pub fn supported() -> bool {
        cfg!(target_os = "linux")
    }

    pub fn play(wav: Vec<u8>) -> Result<u32, String> {
        #[cfg(target_os = "linux")]
        return output::play(wav);
        #[cfg(not(target_os = "linux"))]
        {
            let _ = wav;
            Err("unsupported".into())
        }
    }

    /// Nonnegative consumed frames, or a terminal receipt after cleanup.
    pub fn poll(token: u32, stop: bool) -> i32 {
        #[cfg(target_os = "linux")]
        return output::poll(token, stop);
        #[cfg(not(target_os = "linux"))]
        {
            let _ = (token, stop);
            -5
        }
    }
}

/// Encoded memory streams. On Linux, canonical voice notes still use SparkOutput.
#[module]
pub struct SpeechMemory;
#[module]
impl SpeechMemory {
    /// Reversible state, never a stop or release receipt.
    pub fn silent_route(token: u32) -> bool {
        #[cfg(target_os = "linux")]
        return stream::silent_route(token);
        #[cfg(not(target_os = "linux"))]
        {
            let _ = token;
            false
        }
    }

    /// First worker failure only. Poll remains the sole release receipt.
    pub fn failure(token: u32) -> u32 {
        #[cfg(target_os = "linux")]
        return stream::failure(token);
        #[cfg(not(target_os = "linux"))]
        {
            let _ = token;
            0
        }
    }

    pub fn supported() -> bool {
        cfg!(any(windows, target_os = "macos", target_os = "linux"))
    }

    pub fn begin(bytes: Vec<u8>, speed: u32, gain: u32) -> Result<u32, String> {
        #[cfg(any(windows, target_os = "macos", target_os = "linux"))]
        return memory::begin(bytes, speed, gain);
        #[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
        {
            let _ = (bytes, speed, gain);
            Err("unsupported".into())
        }
    }

    pub fn poll(token: u32, stop: bool) -> i32 {
        #[cfg(any(windows, target_os = "macos", target_os = "linux"))]
        return memory::poll(token, stop);
        #[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
        {
            let _ = (token, stop);
            -5
        }
    }
}

#[cfg(test)]
mod tests;
