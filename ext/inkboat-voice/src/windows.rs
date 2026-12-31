//! WinMM sends completed buffers to this capture thread's private queue.
//! No callback into Rust can outlive the recording or its owner.
use super::Capture;
use std::{cell::UnsafeCell, ffi::c_void, mem::zeroed, ptr::null_mut, thread, time::Duration};

type Handle = *mut c_void;
const WAVE_MAPPER: u32 = u32::MAX;
const CALLBACK_THREAD: u32 = 0x20000;
const MM_WIM_CLOSE: u32 = 0x3bf;
const MM_WIM_DATA: u32 = 0x3c0;
const HEADER_SIZE: u32 = size_of::<Header>() as u32;
const BUFFERS: usize = 5;
const SAMPLES: usize = 320; // 20 ms at 16 kHz
const BYTES: u32 = (SAMPLES * size_of::<i16>()) as u32;

#[repr(C, packed)]
struct WaveFormatEx {
    tag: u16,
    channels: u16,
    rate: u32,
    bytes_per_second: u32,
    alignment: u16,
    bits: u16,
    extra: u16,
}

#[repr(C)]
struct Header {
    data: *mut i16,
    length: u32,
    recorded: u32,
    user: usize,
    flags: u32,
    loops: u32,
    next: *mut Header,
    reserved: usize,
}

#[repr(C)]
struct Message {
    window: Handle,
    id: u32,
    device: usize,
    header: usize,
    time: u32,
    point: [i32; 2],
    private: u32,
}

#[link(name = "winmm")]
unsafe extern "system" {
    fn waveInOpen(
        out: *mut Handle,
        id: u32,
        format: *const WaveFormatEx,
        callback: usize,
        instance: usize,
        flags: u32,
    ) -> u32;
    fn waveInPrepareHeader(device: Handle, header: *mut Header, size: u32) -> u32;
    fn waveInAddBuffer(device: Handle, header: *mut Header, size: u32) -> u32;
    fn waveInStart(device: Handle) -> u32;
    fn waveInReset(device: Handle) -> u32;
    fn waveInUnprepareHeader(device: Handle, header: *mut Header, size: u32) -> u32;
    fn waveInClose(device: Handle) -> u32;
}
#[link(name = "kernel32")]
unsafe extern "system" {
    fn GetCurrentThreadId() -> u32;
}
#[link(name = "user32")]
unsafe extern "system" {
    fn PeekMessageW(msg: *mut Message, window: Handle, min: u32, max: u32, remove: u32) -> i32;
}

#[repr(C)]
struct Frame {
    header: Header,
    pcm: [i16; SAMPLES],
}

struct Input {
    handle: Handle,
    frames: Vec<Box<UnsafeCell<Frame>>>,
}

impl Input {
    fn close(&mut self) -> Result<(), &'static str> {
        // Reset stops input and returns even partially filled buffers. Never
        // free a frame while a malfunctioning driver still owns it.
        unsafe {
            let handle = std::mem::replace(&mut self.handle, null_mut());
            let mut failed = waveInReset(handle) != 0;
            let mut retained = false;
            for frame in self.frames.drain(..) {
                let release = || waveInUnprepareHeader(handle, frame.get().cast(), HEADER_SIZE);
                if release() != 0 {
                    failed |= waveInReset(handle) != 0;
                    if release() != 0 {
                        retained = true;
                        std::mem::forget(frame);
                    }
                }
            }
            if waveInClose(handle) != 0 || retained {
                Err("release")
            } else if failed {
                Err("reset")
            } else {
                Ok(())
            }
        }
    }
}
impl Drop for Input {
    fn drop(&mut self) {
        if !self.handle.is_null() {
            let _ = self.close();
        }
    }
}

pub(super) fn record(capture: &Capture) -> Result<(), &'static str> {
    if !capture.live() {
        return Ok(());
    }
    let format = WaveFormatEx {
        tag: 1,
        channels: 1,
        rate: 16000,
        bytes_per_second: 32000,
        alignment: 2,
        bits: 16,
        extra: 0,
    };
    let mut handle = null_mut();
    // Establish a message queue before the first WinMM notification.
    let mut msg: Message = unsafe { zeroed() };
    let status = unsafe {
        PeekMessageW(&mut msg, null_mut(), 0, 0, 0);
        waveInOpen(
            &mut handle,
            WAVE_MAPPER,
            &format,
            GetCurrentThreadId() as usize,
            0,
            CALLBACK_THREAD,
        )
    };
    match status {
        0 => (),
        0x80070005 => return Err("denied"), // E_ACCESSDENIED
        _ => return Err("device"),
    }
    let mut input = Input {
        handle,
        frames: Vec::with_capacity(BUFFERS),
    };
    let result = collect(capture, &mut input, &mut msg);
    input.close().and(result)
}

fn collect(capture: &Capture, input: &mut Input, msg: &mut Message) -> Result<(), &'static str> {
    let handle = input.handle;
    // The header starts at the frame address. Each allocation stays put
    // through prepare, all queue cycles and unprepare, including early exits.
    for _ in 0..BUFFERS {
        if !capture.live() {
            return Ok(());
        }
        unsafe {
            let frame = Box::new(UnsafeCell::new(Frame {
                header: zeroed(),
                pcm: [0; SAMPLES],
            }));
            let ptr = frame.get();
            (*ptr).header.data = (&raw mut (*ptr).pcm).cast();
            (*ptr).header.length = BYTES;
            if waveInPrepareHeader(handle, ptr.cast(), HEADER_SIZE) != 0 {
                return Err("device");
            }
            input.frames.push(frame);
            if waveInAddBuffer(handle, ptr.cast(), HEADER_SIZE) != 0 {
                return Err("device");
            }
        }
    }
    if !capture.live() {
        return Ok(());
    }
    if unsafe { waveInStart(handle) } != 0 {
        return Err("device");
    }
    let mut next = 0;
    while capture.live() {
        // PM_REMOVE on the worker only. A short bounded wait also observes
        // cancellation if the device stalls before the next frame.
        if unsafe { PeekMessageW(msg, null_mut(), MM_WIM_CLOSE, MM_WIM_DATA, 1) } == 0 {
            thread::sleep(Duration::from_millis(5));
            continue;
        }
        let frame = input.frames[next].get();
        if msg.id != MM_WIM_DATA || msg.device != handle as usize || msg.header != frame as usize {
            return Err("interrupted");
        }
        // Read only our own returned allocation, never a pointer from a message.
        unsafe {
            let bytes = (*frame).header.recorded;
            if bytes == 0 || bytes > BYTES || !bytes.is_multiple_of(2) {
                return Err("interrupted");
            }
            let pcm = &(*frame).pcm;
            if !capture.push(&pcm[..bytes as usize / 2]) {
                break;
            }
            (*frame).header.recorded = 0;
            if waveInAddBuffer(handle, frame.cast(), HEADER_SIZE) != 0 {
                return Err("interrupted");
            }
        }
        next = (next + 1) % input.frames.len();
    }
    Ok(())
}
