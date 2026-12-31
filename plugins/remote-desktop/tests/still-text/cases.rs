// Appended to the rate-test fixture by prepare.py. The driver advances a
// per-viewer clock in microseconds. A timestamp identifies the source pixels
// held by the caller, so a pending frame or replay uses the correct sample.
pub(crate) struct StillPipeline {
    p: ViewerPipeline,
    start: Instant,
    queue: mpsc::Receiver<EncoderWorkerCmd>,
    input: Mutex<InputRoutingState>,
    _controls: mpsc::Receiver<PluginControlMessage>,
}

#[derive(Clone, Copy, Debug)]
pub(crate) struct StillJob {
    pub timestamp_us: u64,
    pub bitrate_bps: u32,
    pub fps: Option<u32>,
    pub options: EncodeOptions,
    pub refine: bool,
    meta: FrameEncodeMeta,
}

impl StillPipeline {
    pub fn new(width: u32, height: u32, rate: Option<(u32, u32)>) -> Self {
        let (mut p, queue, controls) = pipeline();
        let start = p.clock;
        p.next_due = start;
        p.shown_since = start;
        p.target_w = width;
        p.target_h = height;
        p.set_video_rate(rate);
        let input = Mutex::new(InputRoutingState::new(
            SessionMode::Control,
            p.displays.clone(),
            0,
            false,
        ));
        Self {
            p,
            start,
            queue,
            input,
            _controls: controls,
        }
    }

    pub fn at(&mut self, us: u64) {
        let time = self.start + Duration::from_micros(us);
        assert!(time >= self.p.clock);
        self.p.clock = time;
    }

    pub fn rate(&mut self, rate: Option<(u32, u32)>) {
        self.p.set_video_rate(rate);
    }

    pub fn fps(&self) -> u32 {
        self.p.abr.target_fps()
    }

    pub fn ack(&mut self, seq: u32) {
        self.p.abr.on_ack(seq, None, self.p.clock);
        if !self.p.abr.app_controls_rate() && self.p.pending_frame.is_some() {
            self.p.flush_pending_frame();
        }
    }

    pub fn capture(&mut self, timestamp_us: u64) {
        let mut frame = picture(timestamp_us);
        let sample = Arc::get_mut(&mut frame).unwrap();
        sample.display_id = self.p.feed.target().display_id;
        sample.captured_at = self.p.clock;
        self.p.on_captured_frame(frame, false);
    }

    pub fn next_deadline(&self) -> Option<u64> {
        let p = &self.p;
        [p.tail_timer_deadline, p.static_refine_deadline]
            .into_iter()
            .flatten()
            .min()
            .map(|t| (t.max(p.clock) - self.start).as_nanos().div_ceil(1000) as u64)
    }

    pub fn fire(&mut self) {
        let p = &mut self.p;
        if p.tail_timer_deadline.is_some_and(|t| t <= p.clock) {
            p.flush_pending_frame();
        }
        if p.static_refine_deadline.is_some_and(|t| t <= p.clock) {
            p.trigger_static_refinement();
        }
    }

    // Control run only. Cancel before any work enters the prediction chain.
    pub fn skip_refine(&mut self) {
        self.p.static_refine_deadline = None;
    }

    pub fn take(&mut self) -> Option<StillJob> {
        let EncoderWorkerCmd::Encode {
            frame,
            meta,
            options,
            fps,
            bitrate_bps,
            ..
        } = self.queue.try_recv().ok()?
        else {
            panic!("unexpected worker command")
        };
        Some(StillJob {
            timestamp_us: frame.timestamp_us,
            bitrate_bps,
            fps,
            options,
            refine: meta.is_refinement,
            meta,
        })
    }

    pub async fn finish(
        &mut self,
        job: StillJob,
        frame: Option<EncodedFrame>,
    ) -> Vec<bytes::Bytes> {
        let out = AsyncEncodedOutput {
            frame,
            meta: job.meta,
            encoded_at: self.p.clock,
        };
        assert!(self.p.handle_encoded_output(out, &self.input).await);
        std::mem::take(&mut self.p.bus)
    }
}

// The guards model byte counts only. The measurement supplies OpenH264 output.
fn unit(job: StillJob, wire: usize) -> Option<EncodedFrame> {
    Some(EncodedFrame {
        avcc_config: job.options.force_keyframe.then(|| vec![1]),
        payload: vec![2; wire - rd_protocol::VIDEO_HEADER_BYTES],
        is_keyframe: job.options.force_keyframe,
        hardware_encoded: false,
    })
}

const RATE: Option<(u32, u32)> = Some((1_000_000, 30));

async fn sent(bytes: usize) -> StillPipeline {
    let mut p = StillPipeline::new(32, 32, RATE);
    p.capture(1);
    let first = p.take().unwrap();
    assert!(first.options.force_keyframe && !first.refine);
    assert_eq!(p.finish(first, unit(first, bytes)).await.len(), 2);
    assert_eq!(p.next_deadline(), Some(300_000));
    p
}

#[tokio::test]
async fn still_guard_motion_at_290_or_310_ms() {
    for t in [290_000, 310_000] {
        let mut p = sent(1000).await;
        if t > 300_000 {
            p.at(300_000);
            p.fire();
            let extra = p.take().unwrap();
            assert!(extra.refine && !extra.options.force_keyframe && !extra.options.quality_refine);
            assert_eq!((extra.timestamp_us, extra.bitrate_bps), (1, 1_000_000));
            assert_eq!(p.finish(extra, unit(extra, 1000)).await.len(), 1);
        }
        p.at(t);
        p.capture(2);
        let motion = p.take().unwrap();
        assert!(!motion.refine && !motion.options.force_keyframe);
        assert_eq!(motion.timestamp_us, 2);
        assert_eq!(p.next_deadline(), None);
        p.finish(motion, unit(motion, 1000)).await;
        assert_eq!(p.next_deadline(), Some(t + 300_000));
    }
}

#[tokio::test]
async fn still_guard_debt_delays_one_refinement_over_four_idle_seconds() {
    let mut p = sent(100_000).await;
    p.at(300_000);
    p.fire();
    assert!(p.take().is_none());
    assert_eq!(p.next_deadline(), Some(740_000));
    p.at(740_000);
    p.fire();
    let job = p.take().unwrap();
    assert!(job.refine);
    p.finish(job, unit(job, 1000)).await;
    assert_eq!(p.next_deadline(), None);
    p.at(4_000_000);
    p.fire();
    assert!(p.take().is_none());
}

#[tokio::test]
async fn still_guard_zero_fps_replays_only_latest_after_resume() {
    let mut p = sent(1000).await;
    p.at(299_000);
    p.rate(Some((1_000_000, 0)));
    p.capture(2);
    p.at(4_000_000);
    p.fire();
    assert!(p.take().is_none() && p.next_deadline().is_none());
    p.rate(RATE);
    let job = p.take().unwrap();
    assert!(!job.refine);
    assert_eq!((job.timestamp_us, job.fps), (2, Some(30)));
}

#[tokio::test]
async fn still_guard_keyframe_request_at_deadline_takes_priority() {
    let mut p = sent(100_000).await;
    p.at(300_000);
    p.p.request_keyframe();
    p.fire();
    let job = p.take().unwrap();
    assert!(job.options.force_keyframe && job.meta.emit_config && !job.refine);
    assert!(p.take().is_none() && p.next_deadline().is_none());
}

#[tokio::test]
async fn still_guard_motion_while_busy_uses_latest_rate_and_sample() {
    let mut p = sent(1000).await;
    p.at(300_000);
    p.fire();
    let extra = p.take().unwrap();
    assert!(extra.refine && extra.fps.is_none());
    p.at(310_000);
    p.capture(2);
    p.rate(Some((4_000_000, 25)));
    p.capture(3);
    assert!(p.take().is_none());
    p.finish(extra, unit(extra, 1000)).await;
    let job = p.take().unwrap();
    assert_eq!(
        (job.timestamp_us, job.fps, job.bitrate_bps),
        (3, Some(25), 4_000_000)
    );
    assert!(!job.refine);
}

#[tokio::test]
async fn still_guard_late_callback_after_display_switch_or_source_restart() {
    for index in [0, 1] {
        let mut p = sent(1000).await;
        p.at(300_000);
        p.fire();
        let old = p.take().unwrap();
        assert!(old.refine);
        p.at(301_000);
        p.p.active_display_index = index;
        p.p.apply_capture_target(u32::from(index) + 1);
        p.p.invalidate_picture();
        assert!(p.finish(old, unit(old, 1000)).await.is_empty());
        assert!(p.next_deadline().is_none() && p.take().is_none());
        p.capture(2);
        let fresh = p.take().unwrap();
        assert!(fresh.options.force_keyframe && fresh.meta.emit_config && !fresh.refine);
        assert_eq!(fresh.meta.display_index, index);
        assert_eq!(p.finish(fresh, unit(fresh, 1000)).await.len(), 2);
    }
}
