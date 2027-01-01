//! A bounded, single-worker bridge from the selected decoder's appsink to
//! the application's PipeWire stream. Never run two output graphs.
use super::{Arc, AtomicBool, Failure, Object, Ordering, Ptr, dlopen, dlsym, null_mut, route};
use std::sync::OnceLock;

unsafe extern "C" {
    fn ib_pw_open() -> Ptr;
    fn ib_pw_start(
        p: Ptr,
        ep: Ptr,
        flag: Ptr,
        stopped: unsafe extern "C" fn(Ptr) -> bool,
        strict: bool,
    ) -> i32;
    fn ib_pw_space(p: Ptr) -> u32;
    fn ib_pw_push(p: Ptr, data: *const u8, size: u32);
    fn ib_pw_pump(p: Ptr, eos: bool) -> i32;
    fn ib_pw_close(p: Ptr) -> i32;
    fn ib_pw_retire(p: Ptr) -> i32;
}

unsafe extern "C" fn cancelled(flag: Ptr) -> bool {
    unsafe { &*flag.cast::<AtomicBool>() }.load(Ordering::Acquire)
}

struct Sink {
    pull: unsafe extern "C" fn(Ptr, u64) -> Ptr,
    buffer: unsafe extern "C" fn(Ptr) -> Ptr,
    size: unsafe extern "C" fn(Ptr) -> usize,
    extract: unsafe extern "C" fn(Ptr, usize, *mut u8, usize) -> usize,
    unref: unsafe extern "C" fn(Ptr),
}
impl Sink {
    unsafe fn load() -> Option<Self> {
        // dlsym includes libgstapp's GStreamer dependencies.
        let h = unsafe { dlopen(c"libgstapp-1.0.so.0".as_ptr(), 2) };
        if h.is_null() {
            return None;
        }
        macro_rules! sym {
            ($name:expr,$ty:ty) => {{
                let f = unsafe { dlsym(h, $name.as_ptr()) };
                if f.is_null() {
                    return None;
                }
                unsafe { std::mem::transmute::<Ptr, $ty>(f) }
            }};
        }
        Some(Self {
            pull: sym!(
                c"gst_app_sink_try_pull_sample",
                unsafe extern "C" fn(Ptr, u64) -> Ptr
            ),
            buffer: sym!(c"gst_sample_get_buffer", unsafe extern "C" fn(Ptr) -> Ptr),
            size: sym!(c"gst_buffer_get_size", unsafe extern "C" fn(Ptr) -> usize),
            extract: sym!(
                c"gst_buffer_extract",
                unsafe extern "C" fn(Ptr, usize, *mut u8, usize) -> usize
            ),
            unref: sym!(c"gst_mini_object_unref", unsafe extern "C" fn(Ptr)),
        })
    }
}

pub(super) struct Output {
    client: Ptr,
    api: &'static Sink,
    pub(super) sink: Object,
    pub(super) played_and_closed: bool,
    sample: Ptr,
    offset: usize,
    pub(super) eos: bool,
}

pub(super) struct Retired(Ptr);
impl Retired {
    pub(super) fn pending(&self) -> bool {
        unsafe { ib_pw_retire(self.0) == 0 }
    }
}

impl Output {
    pub(super) fn open() -> Option<Self> {
        static API: OnceLock<Option<Sink>> = OnceLock::new();
        let api = API.get_or_init(|| unsafe { Sink::load() }).as_ref()?;
        let client = unsafe { ib_pw_open() };
        if client.is_null() {
            return None;
        }
        Some(Self {
            client,
            api,
            sink: Object(null_mut()),
            played_and_closed: false,
            sample: null_mut(),
            offset: 0,
            eos: false,
        })
    }

    pub(super) fn start(
        &mut self,
        sink: Object,
        route: &route::Route,
        stop: &Arc<AtomicBool>,
        strict: bool,
    ) -> Result<(), Failure> {
        self.sink = sink;
        if self.sink.0.is_null() {
            return Err(Failure::Output);
        }
        match unsafe {
            ib_pw_start(
                self.client,
                route.endpoint(),
                Arc::as_ptr(stop).cast_mut().cast(),
                cancelled,
                strict,
            )
        } {
            1 => Ok(()),
            -1 => Err(Failure::Observation),
            _ => Err(Failure::Output),
        }
    }

    // wait-on-eos keeps EOS behind the last appsink pull. A sample may still
    // span several queue windows, so also finish that sample before draining.
    pub(super) fn step(&mut self) -> Result<bool, Failure> {
        unsafe {
            let mut block = [0u8; 8192];
            for _ in 0..8 {
                let room = ib_pw_space(self.client) as usize;
                if room == 0 {
                    break;
                }
                if self.sample.is_null() {
                    if self.eos {
                        break;
                    }
                    self.sample = (self.api.pull)(self.sink.0, 0);
                    if self.sample.is_null() {
                        break;
                    }
                }
                let buf = (self.api.buffer)(self.sample);
                if buf.is_null() {
                    return Err(Failure::Decode);
                }
                let size = (self.api.size)(buf);
                if size % 4 != 0 || size < self.offset {
                    return Err(Failure::Decode);
                }
                let take = (size - self.offset).min(room).min(block.len());
                if take > 0 {
                    if (self.api.extract)(buf, self.offset, block.as_mut_ptr(), take) != take {
                        return Err(Failure::Decode);
                    }
                    ib_pw_push(self.client, block.as_ptr(), take as u32);
                    self.offset += take;
                }
                if self.offset == size {
                    (self.api.unref)(self.sample);
                    self.sample = null_mut();
                    self.offset = 0;
                }
            }
            match ib_pw_pump(self.client, self.eos && self.sample.is_null()) {
                -3 => Err(Failure::Observation),
                -2 => Err(Failure::Disconnected),
                -1 => Err(Failure::Output),
                n => Ok(n == 1),
            }
        }
    }
    pub(super) fn close(&mut self, retired: &mut Option<Retired>) -> bool {
        let client = std::mem::replace(&mut self.client, null_mut());
        if client.is_null() {
            return true;
        }
        let rc = unsafe { ib_pw_close(client) };
        if rc < 0 {
            *retired = Some(Retired(client));
        }
        self.played_and_closed = rc == 2;
        matches!(rc, 1 | 2)
    }
}
impl Drop for Output {
    fn drop(&mut self) {
        unsafe {
            if !self.sample.is_null() {
                (self.api.unref)(self.sample);
            }
            if !self.client.is_null() {
                ib_pw_close(self.client);
            }
        }
    }
}
