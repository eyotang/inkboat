//! Encoded clips are borrowed only for the blocking worker call. There is
//! no pathname to reopen, replace or remove. A token cannot target a successor.
use super::{Arc, AtomicU32, Instant, Mutex, NEXT, Ordering};
use std::sync::atomic::{AtomicBool, AtomicI32};

// Only Linux shares the cancellation bit with a streaming thread.
#[cfg(target_os = "linux")]
type StopFlag = Arc<AtomicBool>;
#[cfg(not(target_os = "linux"))]
type StopFlag = AtomicBool;

struct Session {
    start: Instant,
    heartbeat: AtomicU32,
    stop: StopFlag,
    status: AtomicI32,
}
static CURRENT: Mutex<Option<(u32, Arc<Session>)>> = Mutex::new(None);

impl Session {
    fn elapsed(&self) -> u32 {
        self.start.elapsed().as_millis().min(u32::MAX as u128) as u32
    }
}

extern "C" fn advance(ctx: *const Session, milliseconds: u32) -> bool {
    // Only the synchronous call below uses this callback; platform events
    // never hold a pointer to Rust state.
    let session = unsafe { &*ctx };
    session
        .status
        .fetch_max(milliseconds.min(i32::MAX as u32) as i32, Ordering::Relaxed);
    !session.stop.load(Ordering::Acquire)
        && session
            .elapsed()
            .saturating_sub(session.heartbeat.load(Ordering::Acquire))
            < 5000
}

#[cfg(not(target_os = "linux"))]
unsafe extern "C" {
    fn inkboat_memory_play(
        bytes: *const u8,
        size: usize,
        speed: u32,
        gain: u32,
        ctx: *const std::ffi::c_void,
        advance: extern "C" fn(*const Session, u32) -> bool,
    ) -> i32;
}

pub(super) fn begin(bytes: Vec<u8>, speed: u32, gain: u32) -> Result<u32, String> {
    if bytes.is_empty() || bytes.len() > 8 << 20 || !(500..=2000).contains(&speed) || gain > 1000 {
        return Err("invalid clip".into());
    }
    let mut slot = CURRENT.lock().map_err(|_| "busy")?;
    // Do not let a new request consume the previous owner's receipt,
    // even when the decoder has already returned on its worker.
    if slot.is_some() {
        return Err("busy".into());
    }
    #[cfg(target_os = "linux")]
    let lease = super::stream::Lease::acquire()?;
    let token = NEXT.fetch_add(1, Ordering::Relaxed);
    // Keep the shared allocator, but fail closed on re-use. CURRENT
    // serializes reservations so the high-water mark can never regress.
    #[cfg(target_os = "linux")]
    {
        static LAST_ID: AtomicU32 = AtomicU32::new(0);
        if token <= LAST_ID.fetch_max(token, Ordering::Relaxed) {
            return Err("busy".into());
        }
    }
    let session = Arc::new(Session {
        start: Instant::now(),
        heartbeat: AtomicU32::new(0),
        stop: StopFlag::default(),
        status: AtomicI32::new(0),
    });
    let worker = session.clone();
    std::thread::Builder::new()
        .name("inkboat-memory".into())
        .spawn(move || {
            #[cfg(target_os = "linux")]
            let mut deferred = None;
            let result = if advance(&*worker, 0) {
                #[cfg(target_os = "linux")]
                {
                    super::stream::play(
                        token,
                        &bytes,
                        speed,
                        gain,
                        &worker.stop,
                        |ms| advance(&*worker, ms),
                        &mut deferred,
                    )
                }
                #[cfg(not(target_os = "linux"))]
                unsafe {
                    inkboat_memory_play(
                        bytes.as_ptr(),
                        bytes.len(),
                        speed,
                        gain,
                        Arc::as_ptr(&worker).cast(),
                        advance,
                    )
                }
            } else {
                -2
            };
            drop(bytes);
            let receipt = match result {
                -3..=-1 => result,
                #[cfg(target_os = "linux")]
                super::stream::CLOSED_END | super::stream::CLOSED_STOP => result,
                _ => -5,
            };
            #[cfg(target_os = "linux")]
            lease.complete(receipt);
            worker.status.store(receipt, Ordering::Release);
            #[cfg(target_os = "linux")]
            if let Some(graph) = deferred {
                // The terminal receipt and output fence must precede any wait.
                graph.wait_until_stopped();
            }
        })
        .map_err(|_| "unavailable")?;
    *slot = Some((token, session));
    Ok(token)
}

pub(super) fn poll(token: u32, stop: bool) -> i32 {
    if let Ok(mut slot) = CURRENT.lock()
        && let Some((id, session)) = slot.as_mut()
        && *id == token
    {
        if stop {
            session.stop.store(true, Ordering::Release);
        }
        session
            .heartbeat
            .store(session.elapsed(), Ordering::Release);
        let status = session.status.load(Ordering::Acquire);
        #[cfg(target_os = "linux")]
        if matches!(
            status,
            super::stream::CLOSED_END | super::stream::CLOSED_STOP
        ) {
            // Lease drop precedes publication. Only consume once the worker
            // has also relinquished its last Session reference. Never join here.
            if Arc::get_mut(session).is_none() {
                return 0;
            }
            *slot = None;
            return match (stop, status) {
                (true, _) => status,
                (_, super::stream::CLOSED_END) => -1,
                _ => -2,
            };
        }
        if matches!(status, -3..=-1) {
            *slot = None;
        }
        return status;
    }
    -5
}
