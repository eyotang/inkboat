//! Linux voice notes only. One worker owns default from open through close.
//! UI polling never locks a driver call. Negative values are terminal receipts.
use super::{LIMIT, NEXT};
use std::{
    ffi::{c_char, c_void},
    ptr,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicI32, AtomicU32, Ordering},
    },
    thread,
    time::{Duration, Instant},
};

type Pcm = *mut c_void;
#[link(name = "asound")]
unsafe extern "C" {
    fn snd_pcm_open(out: *mut Pcm, name: *const c_char, stream: i32, mode: i32) -> i32;
    fn snd_pcm_set_params(
        pcm: Pcm,
        format: i32,
        access: i32,
        channels: u32,
        rate: u32,
        resample: i32,
        latency: u32,
    ) -> i32;
    fn snd_pcm_writei(pcm: Pcm, src: *const u8, frames: usize) -> isize;
    fn snd_pcm_delay(pcm: Pcm, frames: *mut isize) -> i32;
    fn snd_pcm_drain(pcm: Pcm) -> i32;
    fn snd_pcm_state(pcm: Pcm) -> i32;
    fn snd_pcm_drop(pcm: Pcm) -> i32;
    fn snd_pcm_close(pcm: Pcm) -> i32;
}

const END: i32 = -1;
const STOPPED: i32 = -2;
const DEVICE: i32 = -3;
const INTERRUPTED: i32 = -4;
const UNCONFIRMED: i32 = -5;
const DROP_FAILED: i32 = -6;
const BUSY: i32 = -7;
const TIMEOUT: i32 = -8;
const LIMIT_MS: u32 = 5000;
static SLOT: Mutex<Option<(u32, Arc<Output>)>> = Mutex::new(None);

struct Output {
    born: Instant,
    last_poll: AtomicU32,
    stop: AtomicBool,
    status: AtomicI32,
}

pub(super) fn play(bytes: Vec<u8>) -> Result<u32, String> {
    // Recheck the entire canonical header at the native boundary. Even a
    // direct bridge caller cannot send a second format to the PCM device.
    const FMT: &[u8] = b"WAVEfmt \x10\0\0\0\x01\0\x01\0\x80\x3e\0\0\0\x7d\0\0\x02\0\x10\0data";
    let len = bytes.len();
    if len <= 44
        || len > LIMIT + 44
        || len % 2 != 0
        || &bytes[..4] != b"RIFF"
        || bytes[4..8] != ((len - 8) as u32).to_le_bytes()
        || &bytes[8..40] != FMT
        || bytes[40..44] != ((len - 44) as u32).to_le_bytes()
    {
        return Err("PCM".into());
    }
    let mut slot = SLOT.lock().map_err(|_| "busy")?;
    if let Some((_, old)) = slot.as_ref() {
        let state = old.status.load(Ordering::Acquire);
        if state >= 0 || state == UNCONFIRMED {
            return Err("busy".into());
        }
    }
    let lease = super::stream::Lease::acquire()?;
    let token = NEXT.fetch_add(1, Ordering::Relaxed);
    let current = Arc::new(Output {
        born: Instant::now(),
        last_poll: AtomicU32::new(0),
        stop: AtomicBool::new(false),
        status: AtomicI32::new(0),
    });
    let worker = current.clone();
    thread::Builder::new()
        .name("inkboat-pcm".into())
        .spawn(move || {
            let result = worker.run(&bytes[44..]);
            lease.complete(result);
            worker.status.store(result, Ordering::Release);
        })
        .map_err(|_| "device")?;
    *slot = Some((token, current));
    Ok(token)
}

pub(super) fn poll(token: u32, stop: bool) -> i32 {
    if let Ok(slot) = SLOT.lock()
        && let Some((id, output)) = slot.as_ref()
        && *id == token
    {
        if stop {
            output.stop.store(true, Ordering::Release);
        }
        output.last_poll.store(output.elapsed(), Ordering::Release);
        return output.status.load(Ordering::Acquire);
    }
    UNCONFIRMED
}

impl Output {
    fn elapsed(&self) -> u32 {
        self.born.elapsed().as_millis().min(u32::MAX as u128) as u32
    }

    fn cancelled(&self) -> bool {
        self.stop.load(Ordering::Acquire)
            || self
                .elapsed()
                .saturating_sub(self.last_poll.load(Ordering::Acquire))
                >= LIMIT_MS
    }

    fn run(&self, bytes: &[u8]) -> i32 {
        if self.cancelled() {
            return STOPPED;
        }
        let mut pcm = ptr::null_mut();
        // SND_PCM_STREAM_PLAYBACK, SND_PCM_NONBLOCK, S16_LE, RW_INTERLEAVED.
        match unsafe { snd_pcm_open(&mut pcm, c"default".as_ptr(), 0, 1) } {
            0 => (),
            -16 | -11 => return BUSY,
            _ => return DEVICE,
        }
        let result = if self.cancelled() {
            STOPPED
        } else if unsafe { snd_pcm_set_params(pcm, 2, 3, 1, 16000, 1, 80000) } != 0 {
            DEVICE
        } else {
            let result = self.write(pcm, bytes);
            if result != END && unsafe { snd_pcm_drop(pcm) } != 0 {
                DROP_FAILED
            } else {
                result
            }
        };
        // Never repeat close, even on failure. A failed close fences every later play.
        if unsafe { snd_pcm_close(pcm) } == 0 {
            result
        } else {
            UNCONFIRMED
        }
    }

    fn write(&self, pcm: Pcm, bytes: &[u8]) -> i32 {
        let mut sent = 0;
        let mut last = Instant::now();
        let mut draining = false;
        loop {
            if self.cancelled() {
                return STOPPED;
            }
            if last.elapsed() >= Duration::from_millis(LIMIT_MS as u64) {
                return TIMEOUT;
            }
            if sent == bytes.len() / 2 {
                // A nonblocking drain can already have moved to SETUP between calls.
                if draining && unsafe { snd_pcm_state(pcm) } == 1 {
                    return END;
                }
                match unsafe { snd_pcm_drain(pcm) } {
                    0 => return END,
                    -11 => draining = true,
                    -4 => (),
                    _ => return INTERRUPTED,
                }
            } else {
                let frames = (bytes.len() / 2 - sent).min(320);
                match unsafe { snd_pcm_writei(pcm, bytes[sent * 2..].as_ptr(), frames) } {
                    -11 | -4 | 0 => (),
                    n if n > 0 && n as usize <= frames => {
                        sent += n as usize;
                        last = Instant::now();
                        let mut delay = 0;
                        if unsafe { snd_pcm_delay(pcm, &mut delay) } == 0 && delay >= 0 {
                            let played = sent.saturating_sub(delay as usize);
                            self.status.fetch_max(played as i32, Ordering::Release);
                        }
                        continue;
                    }
                    _ => return INTERRUPTED,
                }
            }
            thread::sleep(Duration::from_millis(5));
        }
    }
}
