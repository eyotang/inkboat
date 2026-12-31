//! Use the user's ALSA default input (normally routed by PipeWire/PulseAudio).
use super::Capture;
use std::{
    ffi::{c_char, c_void},
    ptr, thread,
    time::Duration,
};

type Pcm = *mut c_void;
#[link(name = "asound")]
unsafe extern "C" {
    fn snd_pcm_open(pcm: *mut Pcm, name: *const c_char, stream: i32, mode: i32) -> i32;
    fn snd_pcm_set_params(
        pcm: Pcm,
        format: i32,
        access: i32,
        channels: u32,
        rate: u32,
        resample: i32,
        latency: u32,
    ) -> i32;
    fn snd_pcm_readi(pcm: Pcm, dst: *mut i16, frames: usize) -> isize;
    fn snd_pcm_drop(pcm: Pcm) -> i32;
    fn snd_pcm_close(pcm: Pcm) -> i32;
}

struct Input {
    pcm: Pcm,
    configured: bool,
}
impl Input {
    fn close(&mut self) -> Result<(), &'static str> {
        // Even a failed close may have consumed the pointer. Never retry it.
        let pcm = std::mem::replace(&mut self.pcm, ptr::null_mut());
        // An open handle is not a prepared stream when setup failed or was cancelled.
        let reset_failed = self.configured && unsafe { snd_pcm_drop(pcm) } != 0;
        if unsafe { snd_pcm_close(pcm) } != 0 {
            Err("release")
        } else if reset_failed {
            Err("reset")
        } else {
            Ok(())
        }
    }
}
impl Drop for Input {
    fn drop(&mut self) {
        if !self.pcm.is_null() {
            let _ = self.close();
        }
    }
}

pub(super) fn record(capture: &Capture) -> Result<(), &'static str> {
    if !capture.live() {
        return Ok(());
    }
    let mut pcm = ptr::null_mut();
    // SND_PCM_STREAM_CAPTURE, SND_PCM_NONBLOCK. Never block on a stalled device.
    match unsafe { snd_pcm_open(&mut pcm, c"default".as_ptr(), 1, 1) } {
        0 => (),
        -1 | -13 => return Err("denied"),
        _ => return Err("device"),
    }
    let mut input = Input {
        pcm,
        configured: false,
    };
    let result = collect(capture, &mut input);
    // A slow close must not turn a setup/read error into a no-input timeout.
    // Expose the failure to read(), but keep cancel() pending until close returns.
    if let Err(reason) = result
        && let Ok(mut state) = capture.0.lock()
    {
        state.error.get_or_insert(reason);
    }
    match input.close() {
        Err("release") => Err("release"),
        cleanup => result.and(cleanup),
    }
}

fn collect(capture: &Capture, input: &mut Input) -> Result<(), &'static str> {
    if !capture.live() {
        return Ok(());
    }
    // SND_PCM_FORMAT_S16_LE, SND_PCM_ACCESS_RW_INTERLEAVED, 80 ms hardware buffer.
    match unsafe { snd_pcm_set_params(input.pcm, 2, 3, 1, 16000, 1, 80000) } {
        0 => input.configured = true,
        -1 | -13 => return Err("denied"),
        _ => return Err("device"),
    }
    let mut frame = [0i16; 320];
    while capture.live() {
        let count = unsafe { snd_pcm_readi(input.pcm, frame.as_mut_ptr(), frame.len()) };
        match count {
            -11 | -4 | 0 => thread::sleep(Duration::from_millis(5)), // EAGAIN, EINTR
            -1 | -13 => return Err("denied"),
            n if n > 0 && n as usize <= frame.len() => {
                if !capture.push(&frame[..n as usize]) {
                    break;
                }
            }
            _ => return Err("interrupted"),
        }
    }
    Ok(())
}
