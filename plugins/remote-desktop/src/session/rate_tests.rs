//! Rate control tests with a synthetic capture source and an observable encoder queue.
use super::*;
use rd_ipc::StreamBusClient;

fn pipeline() -> (
    ViewerPipeline,
    mpsc::Receiver<EncoderWorkerCmd>,
    mpsc::Receiver<PluginControlMessage>,
) {
    let backend = crate::platform::create_backend(true);
    let displays = backend.list_displays();
    let (client, _peer) = tokio::io::duplex(1024);
    let (tx, commands) = mpsc::channel(8);
    let (ctrl_out_tx, controls) = mpsc::channel(8);
    let target = CaptureTarget {
        display_id: displays[0].id,
        width: 32,
        height: 32,
        fps: 60,
        local_cursor: true,
        cursor_images: false,
    };
    let pipeline = ViewerPipeline {
        bus: StreamBusClient::from_async_stream(client).handle,
        video_stream_id: 4,
        ctrl_out_tx,
        codec: VideoCodec::H264,
        hardware_used: false,
        local_cursor: true,
        cursor_images: false,
        displays,
        active_display_index: 0,
        target_w: target.width,
        target_h: target.height,
        abr: AbrController::new(QualityPreset::Auto),
        dirty: FrameDirtyDetector::new(),
        encoder_worker: EncoderWorkerHandle {
            tx,
            in_flight: Arc::new(AtomicU32::new(0)),
        },
        last_sent_avcc: None,
        next_encoder_fps: None,
        pending_frame: None,
        last_frame: None,
        feed: CaptureFeed::new(backend, target),
        shown_since: Instant::now(),
        next_due: Instant::now(),
        tail_timer_deadline: None,
        static_refine_deadline: None,
        refined_since_last_motion: false,
        telemetry: TelemetryTracker::default(),
    };
    (pipeline, commands, controls)
}

fn picture(timestamp_us: u64) -> Arc<CapturedFrame> {
    CapturedFrame::from_bgra(
        1,
        vec![0; 4096],
        32,
        32,
        128,
        timestamp_us,
        false,
        Some(true),
    )
}

#[tokio::test]
async fn app_limits_survive_preset_display_and_pause_changes() {
    let (mut p, mut queue, _) = pipeline();
    p.set_video_rate(Some((9_000_000, 48)));
    p.abr.set_preset(QualityPreset::Smooth);
    assert_eq!(
        (p.abr.target_bitrate_bps(), p.abr.target_fps()),
        (2_500_000, 30)
    );
    p.abr.set_preset(QualityPreset::Auto);
    p.abr.set_paused(true);
    p.active_display_index = 1;
    p.apply_capture_target(p.active_display().id);
    p.abr.set_paused(false);
    assert_eq!(
        (p.abr.target_bitrate_bps(), p.abr.target_fps()),
        (9_000_000, 48)
    );
    p.set_video_rate(Some((1, 0)));
    p.on_captured_frame(picture(1), true);
    p.on_captured_frame(picture(2), false);
    p.trigger_static_refinement();
    assert!(queue.try_recv().is_err());
    p.set_video_rate(Some((0, 5)));
    assert_eq!(p.abr.frame_interval(), Duration::from_millis(200));
    let EncoderWorkerCmd::Encode {
        frame,
        bitrate_bps,
        fps,
        ..
    } = queue.try_recv().unwrap()
    else {
        panic!()
    };
    assert_eq!((frame.timestamp_us, bitrate_bps), (2, 200_000));
    assert_eq!(fps, Some(5));
    p.abr.set_paused(true);
    p.set_video_rate(Some((1_000_000, 30)));
    assert!(p.abr.is_paused());
}

#[test]
fn app_rate_uses_only_decode_feedback_and_needs_no_acks() {
    let mut abr = AbrController::new(QualityPreset::Auto);
    let t = Instant::now();
    abr.on_media_frame_sent(1, 100_000, true, true, t);
    abr.set_video_rate(Some((3_000_000, 30)), t);
    for seq in 2..102 {
        let now = t + Duration::from_millis(40 * seq as u64);
        assert!(matches!(
            abr.on_dirty_frame(now),
            FrameDecision::Encode { .. }
        ));
        abr.on_media_frame_sent(seq, 12_000, false, false, now);
        assert_eq!((abr.in_flight_count(), abr.in_flight_bytes()), (0, 0));
    }
    for i in 0..70 {
        abr.on_ack_sample(
            AckSample {
                seq: 1,
                decode_ms: Some(if i < 6 { 60.0 } else { 1.0 }),
                recv_at_us: Some(1),
                bytes: Some(1),
            },
            t + Duration::from_millis(5000 + 150 * i),
        );
        if i == 5 {
            assert_eq!(abr.recommended_max_height(), Some(1080));
        }
    }
    assert_eq!(abr.recommended_max_height(), None);
    assert_eq!(abr.min_rtt_ms(), 0.0);
    assert_eq!(abr.target_bitrate_bps(), 3_000_000);
    assert_eq!(abr.stats().sent_frames, 101);
}
