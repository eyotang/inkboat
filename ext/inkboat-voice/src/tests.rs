//! No call to begin() or to a device API. Supply PCM at the worker boundary.
use super::*;
use std::{thread, time::Duration};

#[test]
fn ordered_packets_and_release_barrier() {
    let session = Capture::new();
    session.run(|s| {
        assert_eq!(s.read(), [0]);
        assert!(s.push(&[-32768, 0, 32767]));
        assert_eq!(s.read(), [0, 0, 128, 0, 0, 255, 127]);
        assert_eq!(s.read(), [0]);
        assert!(s.push(&[1]));
        s.stop();
        assert!(!s.push(&[999]));
        assert_eq!(s.read(), [0, 1, 0]); // still waiting for device release
        Ok(())
    });
    assert_eq!(session.read(), [1]);
}

#[test]
fn rejects_denial_device_error_and_interruption_without_returning_pending_audio() {
    for (reason, code) in [
        ("denied", 2),
        ("device", 3),
        ("interrupted", 4),
        ("release", 5),
        ("reset", 6),
    ] {
        let session = Capture::new();
        session.run(|s| {
            s.push(&[456]);
            Err(reason)
        });
        assert!(!session.live());
        assert_eq!(session.read(), [code]);
    }
    let session = Capture::new();
    session.run(|_| Ok(())); // unexpected loss of the device
    assert_eq!(session.read(), [4]);
}

#[test]
fn lost_renderer_stalled_input_and_unanswered_permission_expire() {
    for mode in 0..4 {
        let s = Capture::new();
        if mode == 1 || mode == 3 {
            assert!(s.arm());
        }
        {
            let mut state = s.0.lock().unwrap();
            match mode {
                0 => state.last_poll -= STALL,
                3 => state.last_input -= STALL,
                1 => {
                    state.count = 640;
                    state.last_input -= STALL;
                }
                _ => state.last_input -= Duration::from_secs(61),
            }
        }
        assert!(!s.live());
        assert!(!s.arm());
        assert!(!s.push(&[12]));
        assert_eq!(s.read(), [4]);
    }
}

#[test]
fn stops_at_the_exact_wave_budget_even_when_the_last_buffer_straddles_it() {
    let session = Capture::new();
    let mut bytes = 0;
    session.run(|s| {
        while s.push(&[1234; 320]) {
            bytes += s.read().len() - 1;
        }
        assert!(!s.live());
        Ok(())
    });
    let last = session.read();
    assert_eq!(last[0], 1);
    assert_eq!(bytes + last.len() - 1, LIMIT);
}

#[test]
fn cancellation_rejects_late_permission_and_old_tokens_do_not_stop_the_next_worker() {
    use std::sync::atomic::AtomicBool;
    static GRANTED: AtomicBool = AtomicBool::new(false);
    static RELEASED: AtomicBool = AtomicBool::new(false);
    let a = start(|s| {
        while !GRANTED.load(Ordering::Acquire) {
            thread::yield_now();
        }
        assert!(!s.live());
        assert!(!s.push(&[100]));
        RELEASED.store(true, Ordering::Release);
        Ok(())
    })
    .unwrap();
    assert!(start(|_| Ok(())).is_err());
    assert_eq!(SparkMicrophone::cancel(a), 0);
    assert_eq!(SparkMicrophone::read(a), [4]);
    assert!(start(|_| Ok(())).is_err());
    GRANTED.store(true, Ordering::Release);
    let deadline = Instant::now() + Duration::from_secs(2);
    while SparkMicrophone::cancel(a) != 1 {
        assert!(Instant::now() < deadline);
        thread::sleep(Duration::from_millis(1));
    }
    let b = start(|s| {
        assert!(s.push(&[42]));
        while s.live() {
            thread::sleep(Duration::from_millis(1));
        }
        Ok(())
    })
    .unwrap();
    SparkMicrophone::stop(a);
    SparkMicrophone::cancel(a);
    assert_eq!(SparkMicrophone::read(a), [4]);
    let until = Instant::now() + Duration::from_secs(2);
    let mut pcm = Vec::new();
    loop {
        assert!(Instant::now() < until);
        let data = SparkMicrophone::read(b);
        pcm.extend_from_slice(&data[1..]);
        if data[0] == 1 {
            break;
        }
        if !pcm.is_empty() && RELEASED.load(Ordering::Acquire) {
            SparkMicrophone::stop(b);
        }
        thread::sleep(Duration::from_millis(1));
    }
    assert_eq!(pcm, [42, 0]);
    SparkMicrophone::cancel(b);
    assert_eq!(SparkMicrophone::read(b), [4]);
}

#[test]
fn only_unconfirmed_release_takes_priority_over_a_capture_error() {
    for (cleanup, expected) in [(Ok(()), 4), (Err("reset"), 4), (Err("release"), 5)] {
        let session = Capture::new();
        session.run(|s| {
            assert!(s.arm());
            s.0.lock().unwrap().last_input -= STALL;
            assert_eq!(s.read(), [4]);
            assert!(!s.0.lock().unwrap().released);
            s.stop();
            cleanup
        });
        assert_eq!(session.read(), [expected]);
        assert_eq!(session.0.lock().unwrap().released, expected != 5);
    }
}
