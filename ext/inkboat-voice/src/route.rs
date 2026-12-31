//! Optional, generation-local path for an output adapter that owns the
//! actual stream. See route.h. Without that capability the state stays
//! unknown; a moving or empty graph snapshot cannot establish failure.
use super::{Arc, AtomicBool, Mutex, Ordering, Ptr, g_object_set_data_full};

const SNAPSHOT: u32 = 1;
const MOVING: u32 = 2;
#[cfg(test)]
const COMMITTED: u32 = 3;
const TERMINATED: u32 = 4;

#[repr(C)]
#[derive(Clone, Copy, Default)]
struct Port {
    id: u32,
    targets: u32,
    serial: u64,
}

#[repr(C)]
#[derive(Clone, Default)]
struct View {
    token: u32,
    phase: u32,
    sequence: u64,
    service: u64,
    stream: u64,
    node: u32,
    count: u32,
    ports: [Port; 32],
}

impl View {
    fn complete(&self) -> bool {
        if self.service == 0 || self.stream == 0 || !(1..=32).contains(&self.count) {
            return false;
        }
        self.outputs().iter().enumerate().all(|(i, p)| {
            p.serial != 0
                && !self.ports[..i]
                    .iter()
                    .any(|q| q.id == p.id || q.serial == p.serial)
        })
    }

    fn outputs(&self) -> &[Port] {
        &self.ports[..self.count as usize]
    }

    fn same_output(&self, other: &Self) -> bool {
        (self.service, self.stream, self.node, self.count)
            == (other.service, other.stream, other.node, other.count)
            && self.outputs().iter().all(|p| {
                other
                    .outputs()
                    .iter()
                    .any(|q| p.id == q.id && p.serial == q.serial)
            })
    }
}

#[derive(Default)]
struct State {
    sequence: u64,
    established: Option<View>,
    empty: Option<std::time::Instant>,
}

impl State {
    fn observe(&mut self, view: &View) -> bool {
        if view.sequence <= self.sequence {
            return false;
        }
        self.empty = None;
        let contiguous = view.sequence == self.sequence + 1;
        self.sequence = view.sequence;
        if !view.complete() || !matches!(view.phase, SNAPSHOT..=TERMINATED) {
            self.established = None;
            return false;
        }
        if !contiguous {
            // Require a new full binding, never infer across a missing report.
            self.established = None;
        }
        let active = view.outputs().iter().any(|p| p.targets != 0);
        if view.phase == SNAPSHOT && active {
            self.established = Some(view.clone());
            return false;
        }
        let Some(previous) = &self.established else {
            return false;
        };
        if !view.same_output(previous) {
            self.established = None;
            return false;
        }
        self.empty = (!active && view.phase == SNAPSHOT).then(std::time::Instant::now);
        !active && view.phase == TERMINATED
    }
}

#[repr(C)]
struct Endpoint {
    token: u32,
    report: unsafe extern "C" fn(*const Endpoint, *const View),
}

#[repr(C)]
pub(super) struct Route {
    // C sees only this first field. The private pad and worker each own a ref.
    endpoint: Endpoint,
    state: Mutex<State>,
    lost: AtomicBool,
}

unsafe extern "C" fn report(endpoint: *const Endpoint, view: *const View) {
    // The adapter retains the pad and passes an initialized view for this call.
    let route = unsafe { &*endpoint.cast::<Route>() };
    let view = unsafe { &*view };
    if route.endpoint.token == view.token
        && let Ok(mut state) = route.state.lock()
        && state.observe(view)
    {
        route.lost.store(true, Ordering::Release);
    }
}

unsafe extern "C" fn release(ptr: Ptr) {
    unsafe { drop(Arc::from_raw(ptr.cast::<Route>())) };
}

static CURRENT: Mutex<Option<std::sync::Weak<Route>>> = Mutex::new(None);

pub(super) fn empty(token: u32) -> bool {
    CURRENT
        .lock()
        .ok()
        .and_then(|slot| slot.as_ref()?.upgrade())
        .is_some_and(|route| {
            route.endpoint.token == token
                && !route.lost()
                // Do not depend on the worker waking up to withdraw stale UI.
                && route.state.lock().is_ok_and(|s| {
                    s.empty.is_some_and(|at| at.elapsed() < std::time::Duration::from_millis(350))
                })
        })
}

impl Route {
    #[cfg(inkboat_pw)]
    pub(super) fn endpoint(&self) -> Ptr {
        std::ptr::from_ref(&self.endpoint).cast_mut().cast()
    }

    pub(super) unsafe fn attach(pad: Ptr, token: u32) -> Arc<Self> {
        let route = Arc::new(Self {
            endpoint: Endpoint { token, report },
            state: Mutex::default(),
            lost: AtomicBool::new(false),
        });
        if let Ok(mut slot) = CURRENT.lock() {
            *slot = Some(Arc::downgrade(&route));
        }
        let data = Arc::into_raw(route.clone()).cast_mut().cast();
        unsafe { g_object_set_data_full(pad, c"inkboat-output-route-v1".as_ptr(), data, release) };
        route
    }

    pub(super) fn lost(&self) -> bool {
        self.lost.load(Ordering::Acquire)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn view(sequence: u64, phase: u32, targets: u32) -> View {
        let mut v = View {
            service: 1,
            stream: 7,
            node: 3,
            sequence,
            phase,
            count: 2,
            ..View::default()
        };
        v.ports[0] = Port {
            id: 4,
            serial: 8,
            targets,
        };
        v.ports[1] = Port {
            id: 5,
            serial: 9,
            targets: 0,
        };
        v
    }

    #[test]
    fn absence_is_revocable_and_cannot_outlive_the_binding() {
        let mut s = State::default();
        for (i, (phase, count, empty)) in [
            (SNAPSHOT, 0, false),
            (SNAPSHOT, 1, false),
            (SNAPSHOT, 0, true),
            (SNAPSHOT, 0, true),
            (MOVING, 0, false),
            (SNAPSHOT, 1, false),
            (SNAPSHOT, 0, true),
            (0, 0, false),
            (SNAPSHOT, 0, false),
            (TERMINATED, 0, false),
        ]
        .into_iter()
        .enumerate()
        {
            assert!(!s.observe(&view(i as u64 + 1, phase, count)));
            assert_eq!(s.empty.is_some(), empty);
        }
    }

    #[test]
    fn complete_loss_requires_prior_output_and_authority() {
        let mut state = State::default();
        assert!(!state.observe(&view(1, COMMITTED, 0)));
        assert!(!state.observe(&view(2, SNAPSHOT, 2)));
        assert!(!state.observe(&view(3, MOVING, 0)));
        let mut partial = view(4, COMMITTED, 1);
        partial.ports.swap(0, 1);
        assert!(!state.observe(&partial));
        assert!(!state.observe(&view(5, SNAPSHOT, 0)));
        assert!(!state.observe(&view(4, TERMINATED, 0)));
        assert!(!state.observe(&view(6, COMMITTED, 0)));
        assert!(state.observe(&view(7, TERMINATED, 0)));
    }

    #[test]
    fn a_gap_or_replacement_requires_fresh_positive_evidence() {
        let mut changes = vec![view(3, COMMITTED, 0), view(2, 0, 0), view(2, 999, 0)];
        for mutate in [
            |v: &mut View| v.service += 1,
            |v: &mut View| v.stream += 1,
            |v: &mut View| v.node += 1,
            |v: &mut View| v.count = 0,
            |v: &mut View| v.count = 33,
            |v: &mut View| v.ports[1].id = 4,
            |v: &mut View| v.ports[1].serial = 8,
            |v: &mut View| v.ports[1].serial += 1,
        ] {
            let mut changed = view(2, COMMITTED, 0);
            mutate(&mut changed);
            changes.push(changed);
        }
        for changed in changes {
            let mut state = State::default();
            assert!(!state.observe(&view(1, SNAPSHOT, 1)));
            assert!(!state.observe(&changed));
            assert!(!state.observe(&view(3, TERMINATED, 0)));
            assert!(!state.observe(&view(4, SNAPSHOT, 1)));
            assert!(state.observe(&view(5, TERMINATED, 0)));
        }
    }
}
