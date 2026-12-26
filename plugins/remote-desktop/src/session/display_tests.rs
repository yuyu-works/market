//! One command slot per viewer makes the order of display polls and queue drains explicit.
use super::*;
use crate::display_switch_tests::Desk;
use rd_ipc::StreamBusClient;
use rd_protocol::{MouseButton, MouseButtonAction};

fn setup() -> (SessionManager, Vec<DisplayInfo>) {
    let desk = Desk::new(Duration::ZERO);
    let displays = desk.list_displays();
    let (io, _peer) = tokio::io::duplex(1024);
    let manager = SessionManager::new(desk, StreamBusClient::from_async_stream(io).handle);
    (manager, displays)
}

fn attach(
    manager: &mut SessionManager,
    key: &str,
    displays: &[DisplayInfo],
) -> mpsc::Receiver<SessionCommand> {
    let (cmd_tx, rx) = mpsc::channel(1);
    let viewer = RunningViewer {
        cmd_tx,
        ack_tx: mpsc::channel(1).0,
        input_tx: mpsc::channel(1).0,
        input_state: Arc::new(Mutex::new(InputRoutingState::new(
            SessionMode::View,
            displays.to_vec(),
            0,
            true,
        ))),
        control_stream_id: 2,
        video_stream_id: 4,
    };
    manager.running.insert(key.into(), viewer);
    rx
}

fn take_list(rx: &mut mpsc::Receiver<SessionCommand>) -> Vec<DisplayInfo> {
    let SessionCommand::DisplaysChanged(displays) = rx.try_recv().expect("missing display list")
    else {
        panic!("expected a display list");
    };
    displays
}

#[tokio::test]
async fn display_poll_retries_only_the_viewer_that_missed_the_list() {
    let (mut manager, displays) = setup();
    let mut busy = attach(&mut manager, "busy", &[]);
    let mut free = attach(&mut manager, "free", &[]);
    drop(attach(&mut manager, "closed", &[]));
    let blocked = &manager.running["busy"];
    let slot = blocked.cmd_tx.try_reserve().unwrap();
    tokio::time::timeout(
        Duration::from_secs(1),
        manager.notify_displays_changed(&displays),
    )
    .await
    .unwrap();
    assert_eq!(take_list(&mut free), displays);
    drop(slot);
    manager.notify_displays_changed(&displays).await;
    assert_eq!(take_list(&mut busy), displays);
    assert_eq!(blocked.input_state.lock().unwrap().displays, displays);
    let closed = &manager.running["closed"].input_state;
    assert!(closed.lock().unwrap().displays.is_empty());
    manager.notify_displays_changed(&displays).await;
    assert!(free.try_recv().is_err() && busy.try_recv().is_err());
}

#[tokio::test]
async fn display_poll_skips_obsolete_lists_and_preserves_the_selection() {
    let (mut manager, a) = setup();
    let b = &a[..1];
    let mut c = a.clone();
    c[0].width *= 2;
    let mut rx = attach(&mut manager, "v", &a);
    let select = HostControlMessage::SessionSelectDisplay { display_index: 1 };
    manager.dispatch_control_message("v", 2, select).await;
    let state = &manager.running["v"].input_state;

    // A -> B -> A while the selection occupies the only slot.
    manager.notify_displays_changed(b).await;
    assert_eq!(state.lock().unwrap().active_display_id(), Some(a[1].id));
    assert!(matches!(rx.try_recv(), Ok(SessionCommand::Control(_))));
    manager.notify_displays_changed(&a).await;
    assert!(rx.try_recv().is_err());

    // A -> B -> C, with repeated polls while full. Only C should get through.
    let slot = manager.running["v"].cmd_tx.try_reserve().unwrap();
    for list in [b, &c, &c] {
        manager.notify_displays_changed(list).await;
    }
    drop(slot);
    manager.notify_displays_changed(&c).await;
    assert_eq!(take_list(&mut rx), c);
    assert_eq!(state.lock().unwrap().active_display_id(), Some(c[1].id));
    manager.notify_displays_changed(&c).await;
    assert!(rx.try_recv().is_err());
}

#[tokio::test]
async fn display_poll_keeps_the_latest_selection_behind_a_queued_list() {
    let (mut manager, displays) = setup();
    let mut rx = attach(&mut manager, "v", &[]);
    manager.notify_displays_changed(&displays).await;
    for display_index in [0, 1] {
        let select = HostControlMessage::SessionSelectDisplay { display_index };
        manager.dispatch_control_message("v", 2, select).await;
    }
    let state = &manager.running["v"].input_state;
    assert_eq!(
        state.lock().unwrap().active_display_id(),
        Some(displays[0].id)
    );
    assert_eq!(take_list(&mut rx), displays);
    manager.notify_displays_changed(&displays).await;
    assert!(matches!(
        rx.try_recv(),
        Ok(SessionCommand::Control(
            HostControlMessage::SessionSelectDisplay { display_index: 1 }
        ))
    ));
    assert_eq!(
        state.lock().unwrap().active_display_id(),
        Some(displays[1].id)
    );
    manager.notify_displays_changed(&displays).await;
    assert!(rx.try_recv().is_err());
}

fn click(action: MouseButtonAction) -> HostControlMessage {
    HostControlMessage::Input {
        event: RemoteDesktopInputEvent::MouseButton {
            button: MouseButton::Left,
            action,
            x: Some(0.2),
            y: Some(0.4),
            modifiers: vec![],
            clicks: None,
        },
    }
}

fn select(display_index: u8) -> HostControlMessage {
    HostControlMessage::SessionSelectDisplay { display_index }
}

fn mode(mode: SessionMode) -> HostControlMessage {
    HostControlMessage::SessionSetMode { mode }
}

// Start either consumer only when its backlog is ready. The bus is in memory
// and the recording desk never calls the platform's input or capture APIs.
struct ViewerQueues {
    manager: SessionManager,
    desk: Arc<Desk>,
    displays: Vec<DisplayInfo>,
    commands: Option<mpsc::Receiver<SessionCommand>>,
    inputs: Option<mpsc::Receiver<InputTaskCommand>>,
    tx: mpsc::Sender<PluginControlMessage>,
    output: mpsc::Receiver<PluginControlMessage>,
    peer: tokio::io::DuplexStream,
}

impl ViewerQueues {
    async fn new() -> Self {
        let desk = Desk::new(Duration::ZERO);
        let displays = desk.list_displays();
        let (io, peer) = tokio::io::duplex(1 << 16);
        let bus = StreamBusClient::from_async_stream(io).handle;
        bus.accept_stream(4, VIDEO_RECV_WINDOW, VIDEO_RECV_WINDOW)
            .await
            .unwrap();
        let mut manager = SessionManager::new(desk.clone(), bus);
        let commands = attach(&mut manager, "v", &displays);
        let viewer = manager.running.get_mut("v").unwrap();
        let (input_tx, inputs) = mpsc::channel(8);
        viewer.input_tx = input_tx;
        viewer.input_state.lock().unwrap().mode = SessionMode::Control;
        let (tx, output) = mpsc::channel(1);
        Self {
            manager,
            desk,
            displays,
            commands: Some(commands),
            inputs: Some(inputs),
            tx,
            output,
            peer,
        }
    }

    async fn send(&mut self, msg: HostControlMessage) {
        self.manager.dispatch_control_message("v", 2, msg).await;
    }

    fn start_inputs(&mut self) {
        self.manager.start_input_thread(
            self.inputs.take().unwrap(),
            &self.manager.running["v"].input_state,
            false,
            &CursorSender::new(self.tx.clone(), false),
            &self.tx,
        );
    }

    async fn drain_inputs(&self) {
        let tx = &self.manager.running["v"].input_tx;
        // Taking the last item means every earlier item has been processed.
        tx.send(InputTaskCommand::CheckState).await.unwrap();
        drop(
            tokio::time::timeout(Duration::from_secs(5), tx.reserve_many(tx.max_capacity()))
                .await
                .unwrap()
                .unwrap(),
        );
    }

    fn start_video(&mut self) -> tokio::task::JoinHandle<()> {
        let viewer = self.manager.running.get_mut("v").unwrap();
        let (ack_tx, ack_rx) = mpsc::channel(1);
        viewer.ack_tx = ack_tx;
        tokio::spawn(run_viewer_loop(
            self.desk.clone(),
            self.manager.bus.clone(),
            4,
            self.displays.clone(),
            0,
            StartParams {
                viewer_id: "v".into(),
                mode: SessionMode::Control,
                quality: QualityPreset::Smooth,
                codec: VideoCodec::Jpeg,
                display_index: 0,
                map_primary_modifier: true,
                local_cursor: true,
                cursor_images: false,
                transport_hint: None,
            },
            self.commands.take().unwrap(),
            ack_rx,
            self.tx.clone(),
            CursorSender::new(self.tx.clone(), false),
            viewer.input_tx.clone(),
            viewer.input_state.clone(),
        ))
    }

    async fn drain_commands(&self) {
        let tx = &self.manager.running["v"].cmd_tx;
        tokio::time::timeout(Duration::from_secs(5), async {
            tx.send(SessionCommand::Control(mode(SessionMode::Control)))
                .await
                .unwrap();
            drop(tx.reserve().await.unwrap());
        })
        .await
        .expect("a full control output blocked the video loop");
    }

    async fn take_update(&mut self) -> Option<PluginControlMessage> {
        // Cross the command barrier again after freeing output capacity.
        self.drain_commands().await;
        self.output
            .try_recv()
            .ok()
            .filter(|msg| !matches!(msg, PluginControlMessage::SessionStats { .. }))
    }

    async fn read_picture(&mut self) {
        use tokio::io::AsyncReadExt;
        let mut buf = [0; 8192];
        let mut bus = rd_ipc::BusFrameDecoder::new();
        let mut video = rd_protocol::VideoPacketDecoder::new();
        tokio::time::timeout(Duration::from_secs(10), async {
            loop {
                let n = self.peer.read(&mut buf).await.unwrap();
                assert_ne!(n, 0);
                for frame in bus.push(&buf[..n]).unwrap() {
                    if frame.frame_type == rd_ipc::BusFrameType::Data
                        && !video.push(&frame.payload).unwrap().is_empty()
                    {
                        return;
                    }
                }
            }
        })
        .await
        .expect("no picture sent");
    }
}

#[tokio::test]
async fn rapid_return_does_not_click_the_intermediate_display() {
    let mut q = ViewerQueues::new().await;
    q.send(select(1)).await;
    q.send(select(0)).await;
    q.send(click(MouseButtonAction::Click)).await;
    q.start_inputs();
    q.drain_inputs().await;
    assert_eq!(*q.desk.inputs.lock().unwrap(), []);

    // Even a sent B picture cannot unblock a click while A is pending.
    q.start_video();
    q.read_picture().await;
    q.send(click(MouseButtonAction::Click)).await;
    q.drain_inputs().await;
    assert_eq!(*q.desk.inputs.lock().unwrap(), []);
    q.manager.notify_displays_changed(&q.displays).await;
    q.read_picture().await;
    q.send(click(MouseButtonAction::Click)).await;
    q.drain_inputs().await;
    assert_eq!(q.desk.inputs.lock().unwrap()[0].0, q.displays[0].id);
}

#[tokio::test]
async fn queued_click_is_not_redirected_or_replayed_after_switching_back() {
    let mut q = ViewerQueues::new().await;
    q.send(click(MouseButtonAction::Click)).await;
    q.send(select(1)).await;
    q.start_video();
    q.read_picture().await;
    q.send(select(0)).await;
    q.read_picture().await;
    q.start_inputs();
    q.drain_inputs().await;
    assert_eq!(*q.desk.inputs.lock().unwrap(), []);
    q.send(click(MouseButtonAction::Click)).await;
    q.drain_inputs().await;
    assert_eq!(q.desk.inputs.lock().unwrap()[0].0, q.displays[0].id);
}

#[tokio::test]
async fn revoking_and_restoring_control_invalidates_queued_input() {
    let mut q = ViewerQueues::new().await;
    q.send(click(MouseButtonAction::Click)).await;
    q.send(mode(SessionMode::View)).await;
    q.send(click(MouseButtonAction::Click)).await;
    q.send(mode(SessionMode::Control)).await;
    q.start_inputs();
    q.drain_inputs().await;
    assert_eq!(*q.desk.inputs.lock().unwrap(), []);
}

#[tokio::test]
async fn switching_releases_held_inputs_and_waits_for_the_target_picture() {
    let mut q = ViewerQueues::new().await;
    let target = q.displays[1].id;
    q.desk.keep_silent(target);
    q.start_inputs();
    q.send(HostControlMessage::Input {
        event: RemoteDesktopInputEvent::Key {
            code: "ShiftLeft".into(),
            action: rd_protocol::KeyAction::Down,
            modifiers: vec![],
        },
    })
    .await;
    q.send(click(MouseButtonAction::Down)).await;
    q.drain_inputs().await;
    q.send(select(1)).await;
    q.start_video();
    let capture = q.desk.capture(target, 1).await;
    q.send(click(MouseButtonAction::Up)).await;
    q.send(click(MouseButtonAction::Click)).await;
    q.drain_inputs().await;
    assert_eq!(q.desk.inputs.lock().unwrap().len(), 2);
    assert_eq!(q.desk.releases.load(Ordering::SeqCst), 1);
    capture
        .send(crate::display_switch_tests::picture(target, 1))
        .await
        .unwrap();
    q.read_picture().await;
    q.send(click(MouseButtonAction::Click)).await;
    q.drain_inputs().await;
    assert_eq!(q.desk.inputs.lock().unwrap()[2].0, target);
}

#[tokio::test]
async fn a_new_selection_uses_the_latest_poll_even_if_the_list_did_not_fit() {
    let (mut manager, mut list) = setup();
    let mut rx = attach(&mut manager, "v", &list);
    let tx = manager.running["v"].cmd_tx.clone();
    let full = tx.try_reserve().unwrap();
    manager.dispatch_control_message("v", 2, select(1)).await;
    list.push(DisplayInfo {
        index: 2,
        id: 33,
        ..list[0].clone()
    });
    manager.notify_displays_changed(&list).await;
    manager.dispatch_control_message("v", 2, select(2)).await;
    // Reuse the old index for B and move C before the queue drains.
    list[1].index = 2;
    list[2].index = 1;
    drop(full);
    manager.notify_displays_changed(&list).await;
    assert_eq!(take_list(&mut rx), list);
    manager.notify_displays_changed(&list).await;
    let SessionCommand::Control(sent) = rx.try_recv().unwrap() else {
        panic!("missing selection")
    };
    assert_eq!(sent, select(1));
    manager.notify_displays_changed(&list).await;
    assert!(rx.try_recv().is_err());
}

#[tokio::test]
async fn removed_or_invalid_selections_never_replay() {
    for remove in [true, false] {
        let (mut manager, list) = setup();
        let mut rx = attach(&mut manager, "v", &list);
        let tx = manager.running["v"].cmd_tx.clone();
        let full = tx.try_reserve().unwrap();
        manager.dispatch_control_message("v", 2, select(1)).await;
        if remove {
            manager.notify_displays_changed(&list[..1]).await;
        } else {
            manager.dispatch_control_message("v", 2, select(99)).await;
        }
        drop(full);
        manager.notify_displays_changed(&list).await;
        assert!(
            rx.try_recv().is_err(),
            "replayed obsolete selection, removed={remove}"
        );
    }
}

#[tokio::test]
async fn full_output_retries_only_the_latest_list_and_selection() {
    let mut q = ViewerQueues::new().await;
    q.start_video();
    q.drain_commands().await;
    // SessionReady occupies the only slot.
    let mut list = q.displays.clone();
    list.swap(0, 1);
    list[0].index = 0;
    list[1].index = 1;
    q.manager.notify_displays_changed(&list).await;
    q.drain_commands().await;
    q.send(select(0)).await;
    q.drain_commands().await;
    assert!(matches!(
        q.output.try_recv(),
        Ok(PluginControlMessage::SessionReady { .. })
    ));
    assert_eq!(
        q.take_update().await,
        Some(PluginControlMessage::DisplaysChanged {
            displays: list,
            active_display_index: 0,
        })
    );
    assert_eq!(q.take_update().await, None);
}

#[tokio::test]
async fn full_output_retries_waiting_without_another_probe() {
    let mut q = ViewerQueues::new().await;
    let id = q.displays[0].id;
    q.desk.keep_silent(id);
    q.start_video();
    // The second setup starts only after the one-shot wait, with SessionReady still queued.
    q.desk.capture(id, 2).await;
    q.drain_commands().await;
    assert!(matches!(
        q.output.try_recv(),
        Ok(PluginControlMessage::SessionReady { .. })
    ));
    let waiting = q.take_update().await;
    assert!(
        matches!(
            waiting,
            Some(PluginControlMessage::Notice {
                code: NoticeCode::DisplayWaiting,
                ..
            })
        ),
        "{waiting:?}"
    );
    assert_eq!(q.take_update().await, None);
}

#[tokio::test]
async fn full_output_retries_ready_even_on_a_static_desktop() {
    let mut q = ViewerQueues::new().await;
    let id = q.displays[0].id;
    q.desk.keep_silent(id);
    q.start_video();
    let waiting = tokio::time::timeout(Duration::from_secs(10), async {
        while let Some(msg) = q.output.recv().await {
            if let PluginControlMessage::Notice { code, .. } = msg {
                return code;
            }
        }
        panic!("control stream ended")
    })
    .await
    .unwrap();
    assert_eq!(waiting, NoticeCode::DisplayWaiting);
    // The current-thread runtime cannot refill this slot until we yield.
    let tx = q.tx.clone();
    let full = tx.try_reserve().unwrap();
    let capture = q.desk.capture(id, 2).await;
    capture
        .send(crate::display_switch_tests::picture(id, 1))
        .await
        .unwrap();
    q.read_picture().await;
    drop(full);
    let ready = q.take_update().await;
    assert!(
        matches!(
            ready,
            Some(PluginControlMessage::Notice {
                code: NoticeCode::DisplayReady,
                ..
            })
        ),
        "{ready:?}"
    );
    assert_eq!(q.take_update().await, None);
}

#[tokio::test]
async fn closed_output_ends_a_viewer_with_pending_updates() {
    let mut q = ViewerQueues::new().await;
    let task = q.start_video();
    q.send(select(1)).await;
    q.drain_commands().await;
    q.output.close();
    tokio::time::timeout(Duration::from_secs(5), task)
        .await
        .expect("viewer retried a closed output")
        .unwrap();
}

#[tokio::test]
async fn reused_index_targets_the_id_from_the_missed_poll() {
    let mut q = ViewerQueues::new().await;
    let mut list = q.displays.clone();
    list[1].index = 2;
    list.push(DisplayInfo {
        index: 1,
        id: 33,
        ..list[1].clone()
    });
    let tx = q.manager.running["v"].cmd_tx.clone();
    let full = tx.try_reserve().unwrap();
    q.manager.notify_displays_changed(&list).await;
    q.send(select(1)).await;
    drop(full);
    q.manager.notify_displays_changed(&list).await;
    q.start_video();
    q.read_picture().await;
    q.manager.notify_displays_changed(&list).await;
    q.read_picture().await;
    q.start_inputs();
    q.send(click(MouseButtonAction::Click)).await;
    q.drain_inputs().await;
    assert_eq!(q.desk.inputs.lock().unwrap()[0].0, 33);
}

#[tokio::test]
async fn empty_list_cannot_route_input_to_a_placeholder() {
    let mut q = ViewerQueues::new().await;
    q.start_video();
    q.manager.notify_displays_changed(&[]).await;
    q.drain_commands().await;
    q.send(click(MouseButtonAction::Click)).await;
    q.start_inputs();
    q.drain_inputs().await;
    assert_eq!(*q.desk.inputs.lock().unwrap(), []);
}

#[tokio::test]
async fn disconnect_revokes_input_ahead_of_queued_clicks() {
    let mut q = ViewerQueues::new().await;
    q.send(click(MouseButtonAction::Click)).await;
    let viewer = &q.manager.running["v"];
    let state = viewer.input_state.clone();
    let tx = viewer.input_tx.clone();
    q.manager.disconnect_all().await;
    q.manager.start_input_thread(
        q.inputs.take().unwrap(),
        &state,
        false,
        &CursorSender::new(q.tx.clone(), false),
        &q.tx,
    );
    tokio::time::timeout(Duration::from_secs(5), tx.closed())
        .await
        .unwrap();
    assert_eq!(*q.desk.inputs.lock().unwrap(), []);
}

#[tokio::test]
async fn an_unsent_wait_does_not_outlive_its_target() {
    let mut q = ViewerQueues::new().await;
    let id = q.displays[0].id;
    q.desk.keep_silent(id);
    q.start_video();
    q.desk.capture(id, 2).await;
    q.send(select(1)).await;
    q.read_picture().await;
    assert!(matches!(
        q.output.try_recv(),
        Ok(PluginControlMessage::SessionReady { .. })
    ));
    assert_eq!(
        q.take_update().await,
        Some(PluginControlMessage::DisplaysChanged {
            displays: q.displays.clone(),
            active_display_index: 1,
        })
    );
    assert_eq!(q.take_update().await, None);
}
