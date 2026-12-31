use super::*;
use crate::display_switch_tests::picture;
use crate::platform::InputResult;
use rd_protocol::{
    CursorShape, DisplayInfo, PermissionKind, PermissionsState, RemoteDesktopInputEvent,
};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};

const DISPLAY: u32 = 42;
const TARGET: CaptureTarget = CaptureTarget {
    display_id: DISPLAY,
    width: 640,
    height: 360,
    fps: 30,
    local_cursor: false,
    cursor_images: false,
};

#[test]
fn first_picture_deadlines_and_restarts_share_one_budget() {
    let mut now = Instant::now();
    let mut recovery = Recovery::new(now);
    for (index, seconds) in [1, 2, 4, 8, 8].into_iter().enumerate() {
        recovery.started(now);
        assert_eq!(recovery.due, now + Duration::from_secs(seconds));
        now = recovery.due;
        if index == 4 {
            assert!(!recovery.retry(now));
        } else {
            assert!(recovery.retry(now));
            now += Duration::from_millis(300 << index);
            assert_eq!(recovery.due, now);
        }
    }
}

#[test]
fn a_slow_setup_counts_towards_thirty_seconds() {
    let start = Instant::now();
    let mut recovery = Recovery::new(start);
    recovery.started(start + Duration::from_millis(29_800));
    assert_eq!(recovery.due, start + Duration::from_secs(30));
    assert!(!recovery.retry(recovery.due));
}

struct Attempt {
    frames: mpsc::Sender<CaptureEvent>,
    interrupted: Arc<Semaphore>,
    finish: std::sync::mpsc::Sender<()>,
}

struct Desk {
    state: AtomicU64,
    index: AtomicU8,
    permitted: AtomicBool,
    attempts: mpsc::UnboundedSender<Attempt>,
}

struct Stream;

impl CaptureStream for Stream {
    fn reconfigure(&mut self, _: u32, _: u32, _: u32, _: bool) -> Result<(), String> {
        Ok(())
    }
}

impl PlatformBackend for Desk {
    fn platform_name(&self) -> &'static str {
        "test"
    }
    fn hardware_encoder_available(&self) -> bool {
        false
    }
    fn probe_permissions(&self) -> PermissionsState {
        PermissionsState {
            screen_recording: self.permitted.load(Ordering::SeqCst),
            accessibility: true,
        }
    }
    fn request_permission(&self, _: PermissionKind) -> (bool, PermissionsState) {
        panic!("permission requests are not part of capture")
    }
    fn list_displays(&self) -> Vec<DisplayInfo> {
        vec![DisplayInfo {
            id: DISPLAY,
            index: self.index.load(Ordering::SeqCst),
            name: "Display".into(),
            width: TARGET.width,
            height: TARGET.height,
            scale_factor: 1.0,
            primary: true,
        }]
    }
    fn cursor_state(&self, _: u32) -> Option<(f64, f64, bool, CursorShape)> {
        None
    }
    fn release_all_inputs(&self) {}
    fn inject_input(&self, _: u32, _: &RemoteDesktopInputEvent, _: bool, _: bool) -> InputResult {
        unreachable!()
    }
    fn start_capture(
        &self,
        _: u32,
        _: u32,
        _: u32,
        _: u32,
        _: bool,
        _: bool,
    ) -> Result<Started, String> {
        panic!("this backend requires a state check")
    }
    fn capture_state(&self, display_id: u32) -> Option<u64> {
        assert_eq!(display_id, DISPLAY);
        Some(self.state.load(Ordering::SeqCst))
    }
    fn start_checked_capture(
        &self,
        target: CaptureTarget,
        _: u64,
        interrupted: Arc<Semaphore>,
    ) -> Result<Started, String> {
        assert_eq!(target, TARGET);
        let (frames, rx) = mpsc::channel(1);
        let (finish, done) = std::sync::mpsc::channel();
        self.attempts
            .send(Attempt {
                frames,
                interrupted,
                finish,
            })
            .unwrap();
        done.recv_timeout(Duration::from_secs(5))
            .map_err(|_| "cancelled")?;
        if self.probe_permissions().screen_recording {
            Ok((Box::new(Stream), rx))
        } else {
            Err("recording unavailable".into())
        }
    }
}

fn open(state: u64) -> (Arc<Desk>, CaptureFeed, mpsc::UnboundedReceiver<Attempt>) {
    let (attempts, rx) = mpsc::unbounded_channel();
    let desk = Arc::new(Desk {
        state: AtomicU64::new(state),
        index: AtomicU8::new(0),
        permitted: AtomicBool::new(true),
        attempts,
    });
    let feed = CaptureFeed::new(desk.clone(), TARGET);
    (desk, feed, rx)
}

async fn event(feed: &mut CaptureFeed) -> FeedEvent {
    tokio::time::timeout(Duration::from_secs(3), feed.next())
        .await
        .expect("capture event")
}

async fn pause(feed: &mut CaptureFeed, reason: &str) {
    let event = event(feed).await;
    assert!(
        matches!(event, FeedEvent::Paused(r) if r == reason),
        "expected {reason}, received {event:?}"
    );
}

async fn setup(feed: &mut CaptureFeed, attempts: &mut mpsc::UnboundedReceiver<Attempt>) -> Attempt {
    tokio::select! {
        attempt = attempts.recv() => attempt.expect("capture attempt"),
        other = event(feed) => panic!("unexpected event during setup: {other:?}"),
    }
}

async fn first_frame(feed: &mut CaptureFeed, attempt: &Attempt, stamp: u64) {
    attempt.frames.try_send(picture(DISPLAY, stamp)).unwrap();
    attempt.finish.send(()).unwrap();
    assert!(matches!(event(feed).await, FeedEvent::Frame(f) if f.timestamp_us == stamp));
    assert!(feed.is_current());
}

#[tokio::test]
async fn sleep_with_a_pending_start_retires_its_late_result_before_waking() {
    let (desk, mut feed, mut attempts) = open(0);
    pause(&mut feed, "unlocked").await;
    let old = setup(&mut feed, &mut attempts).await;
    desk.state.store(0x104, Ordering::SeqCst);
    pause(&mut feed, "sleep").await;
    assert!(old.interrupted.is_closed());
    assert!(!feed.is_current());
    desk.state.store(0x200, Ordering::SeqCst);
    pause(&mut feed, "unlocked").await;
    assert!(attempts.is_empty());
    old.frames.try_send(picture(DISPLAY, 1)).unwrap();
    old.finish.send(()).unwrap();
    let fresh = setup(&mut feed, &mut attempts).await;
    assert!(old.frames.is_closed());
    first_frame(&mut feed, &fresh, 2).await;
    old.interrupted.close();
    assert!(feed.is_current());
}

#[tokio::test]
async fn stream_end_precedes_a_full_queue_and_a_closed_channel_restarts() {
    let (_, mut feed, mut attempts) = open(0);
    pause(&mut feed, "unlocked").await;
    let old = setup(&mut feed, &mut attempts).await;
    first_frame(&mut feed, &old, 1).await;
    old.frames.try_send(picture(DISPLAY, 2)).unwrap();
    old.interrupted.close();
    assert!(!feed.is_current());
    pause(&mut feed, "interrupted").await;
    let fresh = setup(&mut feed, &mut attempts).await;
    first_frame(&mut feed, &fresh, 3).await;
    drop(fresh);
    pause(&mut feed, "interrupted").await;
    let final_attempt = setup(&mut feed, &mut attempts).await;
    first_frame(&mut feed, &final_attempt, 4).await;
}

#[tokio::test]
async fn lock_coverage_and_unlock_are_required_even_when_the_display_is_unchanged() {
    let (desk, mut feed, mut attempts) = open(2);
    pause(&mut feed, "locked").await;
    let later = Instant::now() + Duration::from_secs(60);
    assert!(feed.checked.as_mut().unwrap().advance(later).is_none());
    assert!(feed.checked.as_ref().unwrap().changes.is_none());
    assert!(!feed.is_current());
    assert!(attempts.is_empty());
    desk.state.store(0x101, Ordering::SeqCst);
    pause(&mut feed, "locked").await;
    let lock = setup(&mut feed, &mut attempts).await;
    first_frame(&mut feed, &lock, 1).await;
    assert!(feed.checked.as_mut().unwrap().advance(later).is_none());
    assert!(feed.is_current());
    assert!(attempts.is_empty());
    lock.frames.try_send(picture(DISPLAY, 2)).unwrap();
    desk.state.store(0x203, Ordering::SeqCst);
    assert!(!feed.is_current());
    pause(&mut feed, "unlocked").await;
    assert!(lock.frames.is_closed());
    desk.state.store(0x300, Ordering::SeqCst);
    pause(&mut feed, "unlocked").await;
    let desktop = setup(&mut feed, &mut attempts).await;
    first_frame(&mut feed, &desktop, 3).await;
}

#[tokio::test]
async fn recording_denial_stops_until_an_explicit_retry() {
    let (desk, mut feed, mut attempts) = open(0);
    pause(&mut feed, "unlocked").await;
    let denied = setup(&mut feed, &mut attempts).await;
    desk.permitted.store(false, Ordering::SeqCst);
    denied.finish.send(()).unwrap();
    assert!(matches!(event(&mut feed).await, FeedEvent::Lost(_)));
    let later = Instant::now() + Duration::from_secs(60);
    assert!(feed.checked.as_mut().unwrap().advance(later).is_none());
    assert!(attempts.is_empty());
    desk.permitted.store(true, Ordering::SeqCst);
    feed.retry();
    pause(&mut feed, "unlocked").await;
    let fresh = setup(&mut feed, &mut attempts).await;
    first_frame(&mut feed, &fresh, 1).await;
}

#[tokio::test]
async fn a_closed_source_discards_its_queued_frames() {
    let (_, mut feed, mut attempts) = open(1);
    pause(&mut feed, "locked").await;
    let capture = setup(&mut feed, &mut attempts).await;
    first_frame(&mut feed, &capture, 1).await;
    capture.frames.try_send(picture(DISPLAY, 2)).unwrap();
    drop(capture);
    assert!(!feed.is_current());
    pause(&mut feed, "interrupted").await;
}

#[tokio::test]
async fn no_restarts_during_sleep_and_a_new_stream_after_a_full_sleep_cycle() {
    let (desk, mut feed, mut attempts) = open(4);
    pause(&mut feed, "sleep").await;
    let later = Instant::now() + Duration::from_secs(60);
    feed.retry();
    assert!(feed.checked.as_mut().unwrap().advance(later).is_none());
    assert!(feed.checked.as_ref().unwrap().changes.is_none());
    assert!(attempts.is_empty());
    desk.state.store(0x100, Ordering::SeqCst);
    pause(&mut feed, "unlocked").await;
    let old = setup(&mut feed, &mut attempts).await;
    first_frame(&mut feed, &old, 1).await;
    // Sleep and wake between two reads can leave the same display ready.
    desk.state.store(0x300, Ordering::SeqCst);
    assert!(!feed.is_current());
    pause(&mut feed, "unlocked").await;
    let fresh = setup(&mut feed, &mut attempts).await;
    first_frame(&mut feed, &fresh, 2).await;
}

#[tokio::test]
async fn a_pending_start_expires_once_and_cannot_deliver_a_picture() {
    let (_, mut feed, mut attempts) = open(0);
    pause(&mut feed, "unlocked").await;
    let late = setup(&mut feed, &mut attempts).await;
    let capture = feed.checked.as_mut().unwrap();
    let now = Instant::now();
    assert!(matches!(
        capture.advance(now + Duration::from_secs(1)),
        Some(FeedEvent::Waiting)
    ));
    assert!(capture.advance(now + Duration::from_secs(29)).is_none());
    assert!(matches!(
        capture.advance(now + Duration::from_secs(30)),
        Some(FeedEvent::Paused("waiting"))
    ));
    late.frames.try_send(picture(DISPLAY, 1)).unwrap();
    late.finish.send(()).unwrap();
    assert!(capture.advance(now + Duration::from_secs(60)).is_none());
    assert!(late.interrupted.is_closed());
    assert!(attempts.is_empty());
    assert!(!feed.is_current());
}

#[tokio::test]
async fn an_interrupted_start_is_backed_off_even_after_a_duplicate_retry() {
    let (_, mut feed, mut attempts) = open(0);
    pause(&mut feed, "unlocked").await;
    let pending = setup(&mut feed, &mut attempts).await;
    let before = Instant::now();
    pending.interrupted.close();
    pause(&mut feed, "interrupted").await;
    pending.finish.send(()).unwrap();
    feed.retry();
    let capture = feed.checked.as_mut().unwrap();
    capture.worker.take().unwrap().join().unwrap();
    let due = capture.recovery.as_ref().unwrap().due;
    assert!(due >= before + Duration::from_millis(300));
    assert!(capture.advance(due - Duration::from_millis(1)).is_none());
    assert!(capture.changes.is_none());
    assert!(capture.advance(due).is_none());
    assert!(capture.changes.is_some());
    let fresh = setup(&mut feed, &mut attempts).await;
    first_frame(&mut feed, &fresh, 1).await;
}

#[tokio::test]
async fn a_matching_poll_during_setup_uses_the_same_start() {
    let (_, mut feed, mut attempts) = open(0);
    pause(&mut feed, "unlocked").await;
    let pending = setup(&mut feed, &mut attempts).await;
    feed.renumber(0);
    assert!(!pending.interrupted.is_closed());
    first_frame(&mut feed, &pending, 1).await;
    assert_eq!(feed.picture_index(1), 0);
    assert!(attempts.is_empty());
}

#[tokio::test]
async fn a_new_index_during_setup_retires_the_pending_result_under_one_pause() {
    let (desk, mut feed, mut attempts) = open(0);
    pause(&mut feed, "unlocked").await;
    let pending = setup(&mut feed, &mut attempts).await;
    desk.index.store(1, Ordering::SeqCst);
    feed.renumber(1);
    pending.frames.try_send(picture(DISPLAY, 1)).unwrap();
    pending.finish.send(()).unwrap();
    let fresh = setup(&mut feed, &mut attempts).await;
    assert!(pending.interrupted.is_closed());
    first_frame(&mut feed, &fresh, 2).await;
    assert_eq!(feed.picture_index(0), 1);
}
