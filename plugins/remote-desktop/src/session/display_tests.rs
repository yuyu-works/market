//! One command slot per viewer makes the order of display polls and queue drains explicit.
use super::*;
use crate::display_switch_tests::Desk;
use rd_ipc::StreamBusClient;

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
        input_state: Arc::new(Mutex::new(InputRoutingState {
            mode: SessionMode::View,
            displays: displays.to_vec(),
            active_display_index: 0,
            pending_display_id: None,
            map_primary_modifier: true,
        })),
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
    assert_eq!(state.lock().unwrap().active_display_id(), a[1].id);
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
    assert_eq!(state.lock().unwrap().active_display_id(), c[1].id);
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
    assert_eq!(state.lock().unwrap().active_display_id(), displays[0].id);
    assert_eq!(take_list(&mut rx), displays);
    manager.notify_displays_changed(&displays).await;
    assert!(matches!(
        rx.try_recv(),
        Ok(SessionCommand::Control(
            HostControlMessage::SessionSelectDisplay { display_index: 1 }
        ))
    ));
    assert_eq!(state.lock().unwrap().active_display_id(), displays[1].id);
    manager.notify_displays_changed(&displays).await;
    assert!(rx.try_recv().is_err());
}
