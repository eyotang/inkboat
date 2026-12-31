//! Linux encoded audio, on the SpeechMemory worker. Only a fixed pipeline
//! description is parsed. Media reaches the source as a seekable GInputStream.
use std::{
    ffi::{CStr, c_char, c_ulong, c_void},
    ptr::{null, null_mut},
    sync::{
        Arc, Mutex, OnceLock,
        atomic::{AtomicBool, Ordering},
    },
    time::{Duration, Instant},
};

#[cfg(inkboat_pw)]
#[path = "owned.rs"]
mod owned;
#[path = "route.rs"]
mod route;

pub(super) fn silent_route(token: u32) -> bool {
    route::empty(token)
}

const END: i32 = -1;
const STOP: i32 = -2;
pub(super) const CLOSED_STOP: i32 = -9;
pub(super) const CLOSED_END: i32 = -10;
const FAILED: i32 = -3;
const UNCERTAIN: i32 = -5;
static BUSY: AtomicBool = AtomicBool::new(false);

// Only fixed codes cross the bridge. No GError text, filenames or media.
// Read immediately after the terminal poll (which consumes the session), or
// on a cleanup timeout. One worker owns the lease and reports at most once.
#[derive(Clone, Copy)]
#[repr(u32)]
enum Failure {
    Init = 1,
    Pipeline = 2,
    AutoSink = 3,
    Component = 4,
    Input = 5,
    Preroll = 6,
    Playback = 7,
    Decoder = 8,
    Decode = 9,
    Output = 10,
    Plugin = 11,
    WriteInterrupted = 12,
    ClockLost = 13,
    Disconnected = 14,
    OwnedRequired = 15,
    Observation = 16,
}
static LAST: Mutex<Option<(u32, Failure)>> = Mutex::new(None);

pub(super) fn failure(token: u32) -> u32 {
    match LAST.lock().ok().and_then(|last| *last) {
        Some((id, reason)) if id == token => reason as u32,
        _ => 0,
    }
}

// Even independent consumers (reader and voice notes) share one output.
// Dropping the closure on spawn failure frees the reservation. An unknown
// teardown fences both routes, regardless of which JS owner is still alive.
pub(super) struct Lease(());
impl Lease {
    pub(super) fn acquire() -> Result<Self, String> {
        BUSY.compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
            .map(|_| Self(()))
            .map_err(|_| "busy".into())
    }
    pub(super) fn complete(self, status: i32) {
        if status == UNCERTAIN {
            std::mem::forget(self);
        }
    }
}
impl Drop for Lease {
    fn drop(&mut self) {
        BUSY.store(false, Ordering::Release);
    }
}

type Ptr = *mut c_void;
type Name = *const c_char;
#[link(name = "glib-2.0")]
#[link(name = "gobject-2.0")]
#[link(name = "gio-2.0")]
#[link(name = "dl")]
unsafe extern "C" {
    fn g_bytes_new(data: *const u8, size: usize) -> Ptr;
    fn g_bytes_unref(bytes: Ptr);
    fn g_memory_input_stream_new_from_bytes(bytes: Ptr) -> Ptr;
    fn g_object_set(object: Ptr, key: Name, ...);
    fn g_object_unref(object: Ptr);
    fn g_object_set_data_full(object: Ptr, key: Name, data: Ptr, destroy: Destroy);
    fn g_error_free(error: Ptr);
    fn g_error_matches(error: Ptr, domain: u32, code: i32) -> i32;
    fn g_strfreev(names: *mut Name);
    fn dlopen(filename: Name, flags: i32) -> Ptr;
    fn dlsym(handle: Ptr, symbol: Name) -> Ptr;
}

// GTK already links GIO. Resolve optional GStreamer 1.x only on first use;
// a missing decoder runtime must not prevent startup or direct ALSA playback.
macro_rules! api {
    ($($name:ident($($arg:ty),*) -> $out:ty;)*) => {
        struct Gst { $($name: unsafe extern "C" fn($($arg),*) -> $out,)* }
        impl Gst {
            unsafe fn load() -> Option<Self> {
                // Keep the module loaded for the lifetime of its registered GTypes.
                let handle = unsafe { dlopen(c"libgstreamer-1.0.so.0".as_ptr(), 2) };
                if handle.is_null() { return None; }
                Some(Self { $($name: {
                    let ptr = unsafe { dlsym(handle, concat!("gst_",stringify!($name),"\0").as_ptr().cast()) };
                    if ptr.is_null() { return None; }
                    unsafe { std::mem::transmute::<Ptr, unsafe extern "C" fn($($arg),*) -> $out>(ptr) }
                },)* })
            }
        }
    }
}
type BufferProbe = unsafe extern "C" fn(Ptr, Ptr, Ptr) -> i32;
type Destroy = unsafe extern "C" fn(Ptr);

api! {
    element_get_static_pad(Ptr, Name) -> Ptr;
    pad_add_probe(Ptr, u32, BufferProbe, Ptr, Option<Destroy>) -> c_ulong;
    event_new_flush_start() -> Ptr;
    pad_push_event(Ptr, Ptr) -> i32;
    init_check(Ptr, Ptr, Ptr) -> i32;
    parse_context_new() -> Ptr;
    parse_context_free(Ptr) -> ();
    parse_context_get_missing_elements(Ptr) -> *mut Name;
    parse_launch_full(Name, Ptr, i32, *mut Ptr) -> Ptr;
    parse_error_quark() -> u32;
    message_parse_error(Ptr, *mut Ptr, Ptr) -> ();
    stream_error_quark() -> u32;
    resource_error_quark() -> u32;
    core_error_quark() -> u32;
    bin_get_by_name(Ptr, Name) -> Ptr;
    element_get_bus(Ptr) -> Ptr;
    element_set_state(Ptr, i32) -> i32;
    element_get_state(Ptr, *mut i32, *mut i32, u64) -> i32;
    element_query_position(Ptr, i32, *mut i64) -> i32;
    element_seek(Ptr, f64, i32, i32, i32, i64, i32, i64) -> i32;
    bus_timed_pop_filtered(Ptr, u64, u32) -> Ptr;
    message_get_structure(Ptr) -> Ptr;
    message_has_name(Ptr, Name) -> i32;
    mini_object_unref(Ptr) -> ();
}

struct Object(Ptr);
impl Drop for Object {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { g_object_unref(self.0) };
        }
    }
}

// The last source pad before autoaudiosink sees both individual buffers and
// lists. Keep events (notably EOS and flush) out of the data probe.
const BUFFER_OR_LIST: u32 = (1 << 4) | (1 << 5);

unsafe extern "C" fn filter_audio(_: Ptr, _: Ptr, data: Ptr) -> i32 {
    // The private source pad owns a strong reference for its lifetime.
    // No worker, driver or UI locks on the streaming thread.
    let stop = unsafe { &*data.cast::<AtomicBool>() };
    if stop.load(Ordering::Acquire) {
        0 // GST_PAD_PROBE_DROP
    } else {
        1 // GST_PAD_PROBE_OK
    }
}

unsafe extern "C" fn free_filter(data: Ptr) {
    unsafe { drop(Arc::from_raw(data.cast::<AtomicBool>())) };
}

// Each private GObject owns a witness until finalisation. A lingering
// external reference cannot be turned into a release by dropping ours.
#[cfg(inkboat_pw)]
unsafe extern "C" fn retired_object(data: Ptr) {
    unsafe { drop(Arc::from_raw(data.cast::<()>())) };
}

fn input(bytes: &[u8]) -> Object {
    unsafe {
        // GBytes owns a copy independent of the request and worker lifetimes.
        let blob = g_bytes_new(bytes.as_ptr(), bytes.len());
        let stream = Object(g_memory_input_stream_new_from_bytes(blob));
        g_bytes_unref(blob);
        stream
    }
}

const NULL: i32 = 1;
const PAUSED: i32 = 3;
const PLAYING: i32 = 4;
const TIME: i32 = 3;
const SLICE: u64 = 15_000_000; // nanoseconds
// Losing the selected pipeline clock is a reason to interrupt playback.
// A server-side link disappearing need not generate any GStreamer message.
const EOS_ERROR_OR_CLOCK_LOST: u32 = 1 | 2 | (1 << 10);

// Keep exactly the pipeline reference on its original worker. The permanent
// output fence limits this to one graph, even across independent consumers.
pub(super) struct Closing {
    pipeline: Object,
    gst: &'static Gst,
    #[cfg(inkboat_pw)]
    retired: Option<owned::Retired>,
}

fn settled(result: i32, state: i32, pending: i32) -> bool {
    // GST_STATE_CHANGE_SUCCESS, GST_STATE_NULL, GST_STATE_VOID_PENDING.
    result == 1 && state == NULL && pending == 0
}

impl Closing {
    fn stopped(&self, timeout: u64) -> bool {
        let (mut state, mut pending) = (0, 0);
        let result = unsafe {
            (self.gst.element_get_state)(self.pipeline.0, &mut state, &mut pending, timeout)
        };
        settled(result, state, pending)
    }

    pub(super) fn wait_until_stopped(self) {
        // No further state changes, replay or UI callbacks. Never unref an
        // active graph. Back off to two nonblocking observations per minute.
        let mut delay = Duration::from_millis(100);
        #[cfg(inkboat_pw)]
        if let Some(ref retired) = self.retired {
            while retired.pending() {
                std::thread::sleep(delay);
            }
        }
        while !self.stopped(0) {
            std::thread::sleep(delay);
            delay = (delay * 2).min(Duration::from_secs(30));
        }
    }
}

pub(super) fn play(
    token: u32,
    bytes: &[u8],
    speed: u32,
    gain: u32,
    stop: &Arc<AtomicBool>,
    live: impl Fn(u32) -> bool,
    deferred: &mut Option<Closing>,
) -> i32 {
    static API: OnceLock<Option<Gst>> = OnceLock::new();
    let fail = |reason| {
        if let Ok(mut last) = LAST.lock() {
            *last = Some((token, reason));
        }
        FAILED
    };
    let Some(gst) = API.get_or_init(|| unsafe { Gst::load() }) else {
        return fail(Failure::Init);
    };
    unsafe {
        if (gst.init_check)(null_mut(), null_mut(), null_mut()) == 0 {
            return fail(Failure::Init);
        }
        // Select once, before input or PLAYING. Keep non-unit-rate cloud
        // speech on the clocked sink. Never retry an admitted sample.
        // Opt-in acceptance applies to normal-speed encoded playback.
        // Neither headers nor successful sample delivery imply visibility.
        let strict = speed == 1000
            && (cfg!(inkboat_require_pw) || std::env::var_os("INKBOAT_REQUIRE_PIPEWIRE").is_some());
        #[cfg(inkboat_pw)]
        let mut owned = if speed == 1000 {
            owned::Output::open()
        } else {
            None
        };
        #[cfg(inkboat_pw)]
        let available = owned.is_some();
        #[cfg(not(inkboat_pw))]
        let available = false;
        if strict && !available {
            return fail(Failure::OwnedRequired);
        }
        #[cfg(inkboat_pw)]
        let graph = if strict {
            gst.pipeline(true)
        } else if owned.is_some() {
            gst.pipeline(true).or_else(|_| {
                owned = None;
                gst.pipeline(false)
            })
        } else {
            gst.pipeline(false)
        };
        #[cfg(not(inkboat_pw))]
        let graph = gst.pipeline(false);
        let pipeline = match graph {
            Ok(graph) => graph,
            Err(reason) => return fail(reason),
        };
        let source = Object((gst.bin_get_by_name)(pipeline.0, c"input".as_ptr()));
        let volume = Object((gst.bin_get_by_name)(pipeline.0, c"gain".as_ptr()));
        let bus = Object((gst.element_get_bus)(pipeline.0));
        if source.0.is_null() || volume.0.is_null() || bus.0.is_null() {
            return fail(Failure::Pipeline);
        }

        // Install before preroll. poll(token, true) closes this generation's
        // gate even when the playback worker has not returned from a bus call.
        let output = Object((gst.element_get_static_pad)(volume.0, c"src".as_ptr()));
        if output.0.is_null() {
            return fail(Failure::Pipeline);
        }
        let flag = Arc::into_raw(Arc::clone(stop)).cast_mut().cast();
        // One private pad per pipeline. Tie the flag to the pad itself so
        // even a refused probe or a late streaming thread has a single owner.
        g_object_set_data_full(output.0, c"inkboat-stop".as_ptr(), flag, free_filter);
        if (gst.pad_add_probe)(output.0, BUFFER_OR_LIST, filter_audio, flag, None) == 0 {
            return fail(Failure::Pipeline);
        }
        let route = route::Route::attach(output.0, token);
        let stream = input(bytes);
        if stream.0.is_null() {
            return fail(Failure::Input);
        }
        g_object_set(source.0, c"stream".as_ptr(), stream.0, null::<c_char>());
        g_object_set(
            volume.0,
            c"volume".as_ptr(),
            gain as f64 / 1000.,
            null::<c_char>(),
        );
        // Publish the cause before attempting shutdown, even if NULL stalls.
        #[cfg(inkboat_pw)]
        let mut retired = None;
        #[cfg(inkboat_pw)]
        if let Some(out) = &mut owned {
            if let Err(reason) = out.start(
                Object((gst.bin_get_by_name)(pipeline.0, c"owned".as_ptr())),
                &route,
                stop,
                strict,
            ) {
                fail(reason);
                if !out.close(&mut retired) {
                    *deferred = Some(Closing {
                        pipeline,
                        gst,
                        retired,
                    });
                    return UNCERTAIN;
                }
                return FAILED;
            }
        }
        let mut playing = false;
        let result = gst
            .run(
                pipeline.0,
                bus.0,
                speed,
                &live,
                &mut playing,
                &route,
                #[cfg(inkboat_pw)]
                owned.as_mut(),
            )
            .unwrap_or_else(fail);
        if result != END {
            // Also close the gate on worker-side failures and lost heartbeat.
            stop.store(true, Ordering::Release);
        }
        #[cfg(inkboat_pw)]
        let started = playing && owned.is_some() && matches!(result, END | STOP) && {
            let (mut state, mut pending) = (0, 0);
            (gst.element_get_state)(pipeline.0, &mut state, &mut pending, 0) == 1
                && state == PLAYING
                && pending == 0
        };
        #[cfg(inkboat_pw)]
        let detached = owned.as_mut().is_none_or(|out| out.close(&mut retired));
        #[cfg(not(inkboat_pw))]
        let detached = true;
        let flushed = if playing && result != END {
            // Ask downstream to discard already admitted buffers before any
            // state change. push_event takes ownership even on refusal. This
            // terminal flush has no matching resume. Hardware may still have
            // samples in flight, so only confirmed NULL can clear the fence.
            let flush = (gst.event_new_flush_start)();
            let accepted = !flush.is_null() && (gst.pad_push_event)(output.0, flush) != 0;
            g_object_set(volume.0, c"mute".as_ptr(), 1i32, null::<c_char>());
            (gst.element_set_state)(pipeline.0, PAUSED) != 0 && accepted
        } else {
            true
        };
        let graph = Closing {
            pipeline,
            gst,
            #[cfg(inkboat_pw)]
            retired,
        };
        if (gst.element_set_state)(graph.pipeline.0, NULL) != 1
            || !graph.stopped(500_000_000)
            || !detached
        {
            *deferred = Some(graph);
            return UNCERTAIN;
        }
        #[cfg(not(inkboat_pw))]
        let _ = flushed;
        #[cfg(inkboat_pw)]
        if owned.is_some() && !flushed {
            return UNCERTAIN;
        }
        #[cfg(inkboat_pw)]
        if let Some(out) = owned
            && started
            && out.played_and_closed
            && !route.lost()
        {
            let refs = Arc::new(());
            for ptr in [
                graph.pipeline.0,
                source.0,
                volume.0,
                bus.0,
                output.0,
                stream.0,
                out.sink.0,
            ] {
                g_object_set_data_full(
                    ptr,
                    c"inkboat-retirement".as_ptr(),
                    Arc::into_raw(refs.clone()).cast_mut().cast(),
                    retired_object,
                );
            }
            drop((out, source, volume, bus, output, stream, graph));
            if Arc::try_unwrap(refs).is_err()
                || Arc::try_unwrap(route).is_err()
                || Arc::strong_count(stop) != 1
            {
                return UNCERTAIN;
            }
            return if result == END {
                CLOSED_END
            } else {
                CLOSED_STOP
            };
        }
        result
    }
}

impl Gst {
    unsafe fn pipeline(&self, owned: bool) -> Result<Object, Failure> {
        unsafe {
            let context = (self.parse_context_new)();
            if context.is_null() {
                return Err(Failure::Pipeline);
            }
            let mut error = null_mut();
            let graph = Object((self.parse_launch_full)(
                if owned {
                    c"giostreamsrc name=input ! decodebin ! audioconvert ! audioresample ! audio/x-raw,format=S16LE,channels=2,rate=48000,layout=interleaved ! volume name=gain ! appsink name=owned max-buffers=2 drop=false sync=false wait-on-eos=true"
                } else {c"giostreamsrc name=input ! decodebin ! audioconvert ! audioresample ! volume name=gain ! autoaudiosink"}.as_ptr(),
                context, 0, &mut error,
            ));
            // Even a non-null partial graph can carry an error. Only the
            // actual parser's missing-element list can identify autoaudiosink.
            let failed = !error.is_null() || graph.0.is_null();
            let mut reason = Failure::Pipeline;
            if !error.is_null() {
                // GST_PARSE_ERROR_NO_SUCH_ELEMENT
                if g_error_matches(error, (self.parse_error_quark)(), 1) != 0 {
                    reason = Failure::Component;
                    let names = (self.parse_context_get_missing_elements)(context);
                    if !names.is_null() {
                        let mut p = names;
                        while !(*p).is_null() {
                            if CStr::from_ptr(*p) == c"autoaudiosink" {
                                reason = Failure::AutoSink;
                                break;
                            }
                            p = p.add(1);
                        }
                        g_strfreev(names);
                    }
                }
                g_error_free(error);
            }
            (self.parse_context_free)(context);
            if failed { Err(reason) } else { Ok(graph) }
        }
    }

    // On a failed state transition take the first queued ERROR, if any, before
    // NULL flushes the bus. Never infer a missing plugin from a state failure.
    unsafe fn transition(&self, bus: Ptr, stage: Failure) -> Failure {
        unsafe {
            let event = (self.bus_timed_pop_filtered)(bus, 0, 2);
            if event.is_null() {
                return stage;
            }
            let reason = self.classify(event, stage);
            (self.mini_object_unref)(event);
            reason
        }
    }

    unsafe fn classify(&self, event: Ptr, stage: Failure) -> Failure {
        unsafe {
            let mut error = null_mut();
            (self.message_parse_error)(event, &mut error, null_mut());
            if error.is_null() {
                return stage;
            }
            let matches = |domain, code| g_error_matches(error, domain, code) != 0;
            // GStreamer 1.x public error enums: STREAM CODEC_NOT_FOUND / DECODE,
            // RESOURCE OPEN_WRITE / WRITE and CORE MISSING_PLUGIN.
            let reason = if matches((self.stream_error_quark)(), 6) {
                Failure::Decoder
            } else if matches((self.stream_error_quark)(), 7) {
                Failure::Decode
            } else if matches((self.resource_error_quark)(), 6) {
                Failure::Output
            } else if matches((self.resource_error_quark)(), 10) {
                Failure::WriteInterrupted
            } else if matches((self.core_error_quark)(), 12) {
                Failure::Plugin
            } else {
                stage
            };
            g_error_free(error);
            reason
        }
    }

    unsafe fn run(
        &self,
        graph: Ptr,
        bus: Ptr,
        speed: u32,
        live: impl Fn(u32) -> bool,
        playing: &mut bool,
        route: &route::Route,
        #[cfg(inkboat_pw)] mut owned: Option<&mut owned::Output>,
    ) -> Result<i32, Failure> {
        if !live(0) {
            return Ok(STOP);
        }
        unsafe {
            if (self.element_set_state)(graph, PAUSED) == 0 {
                return Err(self.transition(bus, Failure::Preroll));
            }
            let start = Instant::now();
            loop {
                if !live(0) {
                    return Ok(STOP);
                }
                let mut state = 0;
                match (self.element_get_state)(graph, &mut state, null_mut(), SLICE) {
                    1 if state == PAUSED => break,
                    2 if start.elapsed() < Duration::from_secs(5) => continue,
                    _ => return Err(self.transition(bus, Failure::Preroll)),
                }
            }
            // Only cloud speech requests a non-unit rate. Flush and seek from zero.
            if !live(0) {
                return Ok(STOP);
            }
            if speed != 1000
                && (self.element_seek)(graph, speed as f64 / 1000., TIME, 3, 1, 0, 0, -1) == 0
            {
                return Err(self.transition(bus, Failure::Playback));
            }
            if !live(0) {
                return Ok(STOP);
            }
            if (self.element_set_state)(graph, PLAYING) == 0 {
                return Err(self.transition(bus, Failure::Playback));
            }
            *playing = true;
            let mut ms = 0;
            while live(ms) {
                #[cfg(inkboat_pw)]
                let slice = if owned.is_some() { 2_000_000 } else { SLICE };
                #[cfg(not(inkboat_pw))]
                let slice = SLICE;
                let event = (self.bus_timed_pop_filtered)(bus, slice, EOS_ERROR_OR_CLOCK_LOST);
                if !event.is_null() {
                    // Standard EOS has no structure. ERROR always owns error
                    // details. Never format, forward or log decoder diagnostics.
                    let result = if (self.message_get_structure)(event).is_null() {
                        Ok(END)
                    } else if (self.message_has_name)(event, c"GstMessageClockLost".as_ptr()) != 0 {
                        Err(Failure::ClockLost)
                    } else {
                        Err(self.classify(event, Failure::Playback))
                    };
                    (self.mini_object_unref)(event);
                    #[cfg(inkboat_pw)]
                    if matches!(result, Ok(END))
                        && let Some(out) = owned.as_mut()
                    {
                        out.eos = true;
                    } else {
                        return result;
                    }
                    #[cfg(not(inkboat_pw))]
                    return result;
                }
                #[cfg(inkboat_pw)]
                if let Some(out) = owned.as_mut() {
                    if !live(ms) {
                        return Ok(STOP);
                    }
                    let ended = out.step()?;
                    if !live(ms) {
                        return Ok(STOP);
                    }
                    if ended {
                        return Ok(END);
                    }
                }
                // Terminal bus messages and explicit cancellation take precedence.
                // Route loss is not proof that the graph has released its output.
                if route.lost() {
                    return if live(ms) {
                        Err(Failure::Disconnected)
                    } else {
                        Ok(STOP)
                    };
                }
                let mut ns = 0;
                if (self.element_query_position)(graph, TIME, &mut ns) != 0 && ns > 0 {
                    ms = (ns / 1_000_000).min(i32::MAX as i64) as u32;
                }
            }
            Ok(STOP)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn late_buffers_follow_their_own_stop_flag_until_pad_destruction() {
        let old = Arc::new(AtomicBool::new(false));
        let new = Arc::new(AtomicBool::new(false));
        let weak = Arc::downgrade(&old);
        let a = Arc::into_raw(old.clone()).cast_mut().cast();
        let b = Arc::into_raw(new.clone()).cast_mut().cast();
        unsafe {
            assert_eq!(filter_audio(null_mut(), null_mut(), a), 1);
            old.store(true, Ordering::Release);
            drop(old);
            assert_eq!(filter_audio(null_mut(), null_mut(), a), 0);
            assert_eq!(filter_audio(null_mut(), null_mut(), b), 1);
            free_filter(a);
            assert!(weak.upgrade().is_none());
            free_filter(b);
        }
        assert_eq!(Arc::strong_count(&new), 1);
    }

    #[test]
    fn only_a_stable_null_allows_final_unref() {
        assert!(settled(1, NULL, 0));
        for status in [0, 2, 3] {
            assert!(!settled(status, NULL, 0));
        }
        for state in [0, 2, PAUSED, PLAYING] {
            assert!(!settled(1, state, 0));
        }
        for pending in [NULL, 2, PAUSED, PLAYING] {
            assert!(!settled(1, NULL, pending));
        }
    }

    #[test]
    fn stream_owns_every_byte_after_the_request_is_gone() {
        unsafe extern "C" {
            fn g_input_stream_read_all(
                stream: Ptr,
                data: *mut u8,
                size: usize,
                read: *mut usize,
                cancel: Ptr,
                error: Ptr,
            ) -> i32;
        }
        for len in [105120, 416770] {
            let pattern = |i: usize| (i.wrapping_mul(131) ^ (i >> 9)) as u8;
            let stream = input(&(0..len).map(pattern).collect::<Vec<_>>());
            let mut got = vec![0; len + 1];
            let mut count = 0;
            let ok = unsafe {
                g_input_stream_read_all(
                    stream.0,
                    got.as_mut_ptr(),
                    got.len(),
                    &mut count,
                    null_mut(),
                    null_mut(),
                )
            };
            assert_ne!(ok, 0);
            assert_eq!(count, len);
            assert!(got[..len].iter().copied().eq((0..len).map(pattern)));
        }
    }

    #[test]
    fn both_routes_share_one_output_until_release() {
        for status in [END, STOP, FAILED] {
            let lease = Lease::acquire().unwrap();
            assert!(Lease::acquire().is_err());
            lease.complete(status);
        }
        drop(Lease::acquire().unwrap());
    }
}
