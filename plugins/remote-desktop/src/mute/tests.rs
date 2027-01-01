use super::*;
use std::sync::atomic::AtomicUsize;

#[derive(Default)]
struct Fake {
    default: String,
    devices: BTreeMap<String, Snapshot>,
    writes: Vec<(String, u32, bool)>,
    fail_restore: bool,
    local: bool,
    press_after_save: bool,
    path: PathBuf,
}
fn output(muted: bool) -> Snapshot {
    Snapshot {
        mute: vec![(0, muted)],
        volume: vec![42],
    }
}
impl Output for Fake {
    fn current(&mut self) -> Option<String> {
        (!self.default.is_empty()).then(|| self.default.clone())
    }
    fn read(&mut self, id: &str, _watch: bool) -> Option<Snapshot> {
        if self.press_after_save && self.path.exists() {
            self.press_after_save = false;
            self.devices.insert(id.into(), output(true));
        }
        self.devices.get(id).cloned()
    }
    fn write(&mut self, id: &str, channel: u32, on: bool) -> bool {
        let saved: Records = serde_json::from_slice(&std::fs::read(&self.path).unwrap()).unwrap();
        assert!(saved[id].applied.mute.contains(&(channel, true)));
        self.writes.push((id.into(), channel, on));
        if !on && self.fail_restore {
            return false;
        }
        self.devices
            .get_mut(id)
            .unwrap()
            .mute
            .iter_mut()
            .find(|v| v.0 == channel)
            .unwrap()
            .1 = on;
        true
    }
    fn events(&mut self) -> u32 {
        std::mem::take(&mut self.local) as u32
    }
    fn detach(&mut self) {}
}
fn setup() -> Controller<Fake> {
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let path = std::env::temp_dir().join(format!(
        "rd-mute-{}-{}.json",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    let fake = Fake {
        default: "a".into(),
        devices: BTreeMap::from([("a".into(), output(false)), ("b".into(), output(false))]),
        path: path.clone(),
        ..Default::default()
    };
    Controller::new(fake, path, false).unwrap()
}
fn start(c: &mut Controller<Fake>) -> Arc<Signal> {
    let s = Arc::new(Signal::default());
    c.request(Some(s.clone()));
    s
}
fn restart(c: Controller<Fake>) -> Controller<Fake> {
    Controller::new(c.output, c.path, false).unwrap()
}
#[test]
fn shared_stream_restores_after_last_listener_or_capture_exit() {
    let mut c = setup();
    assert_eq!(c.state, State::Off);
    let stream = start(&mut c);
    c.request(Some(stream.clone()));
    assert_eq!(c.output.writes.len(), 1);
    assert_eq!(c.state, State::On);
    stream.closed.store(true, Ordering::Release);
    c.tick();
    assert_eq!(c.output.devices["a"], output(false));
    assert_eq!(c.state, State::Off);
    assert!(!c.path.exists());
}
#[test]
fn local_volume_mute_or_transient_key_wins_even_at_shutdown() {
    for kind in 0..3 {
        let mut c = setup();
        start(&mut c);
        match kind {
            0 => c.output.devices.get_mut("a").unwrap().volume[0] += 1,
            1 => c.output.devices.get_mut("a").unwrap().mute[0].1 = false,
            _ => c.output.local = true,
        }
        c.tick();
        assert_eq!(c.state, State::Local);
        c.output.default = "b".into();
        c.tick();
        c.request(None);
        assert_eq!(c.output.writes.len(), 1);
        assert!(!c.path.exists());
        start(&mut c);
        assert_eq!(c.output.devices["b"], output(true));
        c.request(None);
    }
}
#[test]
fn preserve_existing_mutes_including_per_channel() {
    let mut c = setup();
    c.output.devices.insert("a".into(), output(true));
    start(&mut c);
    c.request(None);
    assert!(c.output.writes.is_empty());
    let mut pair = output(false);
    pair.mute = vec![(1, true), (2, false)];
    c.output.devices.insert("a".into(), pair.clone());
    start(&mut c);
    c.request(None);
    assert_eq!(c.output.devices["a"], pair);
    assert_eq!(
        c.output.writes,
        [("a".into(), 2, true), ("a".into(), 2, false)]
    );
}
#[test]
fn switch_restores_before_muting_and_replug_repairs_even_while_idle() {
    for missing in [false, true] {
        let mut c = setup();
        start(&mut c);
        if missing {
            c.output.devices.remove("a");
        }
        c.output.default = "b".into();
        c.tick();
        if !missing {
            assert_eq!(
                &c.output.writes[1..],
                [("a".into(), 0, false), ("b".into(), 0, true)]
            );
        }
        assert_eq!(c.output.devices["b"], output(true));
        c.request(None);
        assert_eq!(c.path.exists(), missing);
        if missing {
            c.output.devices.insert("a".into(), output(true));
        }
        c.tick();
        assert_eq!(c.output.devices["a"], output(false));
        assert!(!c.path.exists());
    }
}
#[test]
fn failed_journal_never_mutates_and_failed_restore_survives() {
    let mut c = setup();
    c.path = c.path.join("missing");
    start(&mut c);
    assert_eq!(c.state, State::Unsupported);
    assert!(c.output.writes.is_empty());
    let mut c = setup();
    start(&mut c);
    c.output.fail_restore = true;
    c.request(None);
    assert!(c.path.exists());
    c.output.fail_restore = false;
    let c = restart(c);
    assert_eq!(c.output.devices["a"], output(false));
    assert!(!c.path.exists());
}
#[test]
fn startup_compares_every_setting_and_discards_corruption() {
    for changed in [false, true] {
        let mut c = setup();
        start(&mut c);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(
                std::fs::metadata(&c.path).unwrap().permissions().mode() & 0o777,
                0o600
            );
        }
        if changed {
            c.output.devices.get_mut("a").unwrap().volume[0] += 1;
        }
        let c = restart(c);
        assert_eq!(c.output.devices["a"].mute[0].1, changed);
        assert!(!c.path.exists());
        std::fs::write(&c.path, b"{").unwrap();
        assert!(!restart(c).path.exists());
    }
}
#[test]
fn loopback_requires_sound_before_testing_and_rolls_back_if_lost() {
    for audible in [false, true] {
        let mut c = setup();
        c.check_loopback = true;
        let signal = start(&mut c);
        c.tick();
        assert!(c.output.writes.is_empty());
        signal.frame(true);
        c.tick();
        assert_eq!(c.output.devices["a"], output(true));
        for _ in 0..15 {
            signal.frame(audible);
        }
        std::thread::sleep(Duration::from_millis(300));
        c.tick();
        assert_eq!(
            c.state,
            if audible {
                State::On
            } else {
                State::Unsupported
            }
        );
        assert_eq!(c.output.devices["a"], output(audible));
        c.request(None);
    }
}

#[test]
fn replug_repairs_old_device_during_new_lease() {
    let mut c = setup();
    start(&mut c);
    c.output.devices.remove("a");
    c.output.default = "b".into();
    c.tick();
    c.output.devices.insert("a".into(), output(true));
    c.tick();
    assert_eq!(c.output.devices["a"], output(false));
    assert_eq!(c.output.devices["b"], output(true));
    c.request(None);
}

#[test]
fn no_output_refuses_a_new_request() {
    let mut c = setup();
    c.output.default.clear();
    start(&mut c);
    assert_eq!(c.state, State::Unsupported);
    assert!(c.output.writes.is_empty());
}

#[test]
fn local_mute_between_save_and_write_is_not_ours() {
    let mut c = setup();
    c.output.press_after_save = true;
    start(&mut c);
    assert_eq!(c.output.devices["a"], output(true));
    assert!(c.output.writes.is_empty());
    assert_eq!(c.state, State::Local);
    assert!(!c.path.exists());
}
