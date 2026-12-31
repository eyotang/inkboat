use super::Capture;
use std::ffi::c_void;

unsafe extern "C" {
    fn inkboat_authorize(capture: *const c_void, live: extern "C" fn(*const c_void) -> bool)
    -> i32;
    fn inkboat_record(
        capture: *const c_void,
        live: extern "C" fn(*const c_void) -> bool,
        push: extern "C" fn(*const c_void, *const i16, usize) -> bool,
    ) -> i32;
}

// AudioQueueDispose is synchronous on the owner thread. The borrowed capture
// stays fenced on disposal failure. Push copies samples before buffer reuse.
extern "C" fn live(context: *const c_void) -> bool {
    unsafe { &*context.cast::<Capture>() }.live()
}

extern "C" fn push(context: *const c_void, data: *const i16, n: usize) -> bool {
    unsafe { (&*context.cast::<Capture>()).push(std::slice::from_raw_parts(data, n)) }
}

pub(super) fn authorize(capture: &Capture) -> Result<(), &'static str> {
    match unsafe { inkboat_authorize(std::ptr::from_ref(capture).cast(), live) } {
        0 => Ok(()),
        2 => Err("denied"),
        _ => Err("device"),
    }
}

pub(super) fn record(capture: &Capture) -> Result<(), &'static str> {
    match unsafe { inkboat_record(std::ptr::from_ref(capture).cast(), live, push) } {
        0 => Ok(()),
        3 => Err("device"),
        5 => Err("release"),
        6 => Err("reset"),
        _ => Err("interrupted"),
    }
}
