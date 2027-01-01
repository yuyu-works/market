//! The host aggregates viewer requests. This worker owns the one output lease for
//! the shared tap, including recovery when neither a viewer nor a tap exists.
use rd_protocol::{stdio::MuteState as State, PluginStdioMessage};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    fs,
    io::{self, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Arc, Mutex,
    },
    time::Duration,
};
mod native;
#[cfg(test)]
mod tests;

#[derive(Default)]
pub struct Signal {
    pub closed: AtomicBool,
    source: Mutex<Source>,
}
#[derive(Default)]
struct Source {
    endpoint: String,
    since: u64,
    level: Level,
}
#[derive(Clone, Copy, Default)]
pub(crate) struct Level {
    generation: u64,
    pub(crate) audible: Option<u64>,
}
impl Signal {
    #[cfg(any(windows, test))]
    pub fn route(&self, endpoint: String, since: u64) {
        let mut s = self.source.lock().unwrap();
        s.endpoint = endpoint;
        s.since = since;
        s.level.generation = s.level.generation.wrapping_add(1);
        s.level.audible = None;
    }
    pub fn frame(&self, first: u64) {
        let mut s = self.source.lock().unwrap();
        if first > s.since {
            s.level.audible = Some(first);
        }
    }
    pub(crate) fn latest(&self, id: &str) -> Option<Level> {
        let s = self.source.lock().unwrap();
        (s.endpoint == id).then_some(s.level)
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
struct Snapshot {
    mute: Vec<(u32, bool)>,
    // Exact scalar bits. They are compared, never written.
    volume: Vec<u32>,
}
#[derive(Clone, Serialize, Deserialize)]
struct Entry {
    before: Snapshot,
    // Old journals contain only the original and the last applied value.
    applied: Snapshot,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pending: Option<Snapshot>,
    #[serde(skip)]
    awaiting_change: bool,
}
impl Entry {
    fn valid(&self) -> bool {
        let matches = |s: &Snapshot| {
            self.before.volume == s.volume
                && !self.before.mute.is_empty()
                && self.before.mute.len() == s.mute.len()
                && self
                    .before
                    .mute
                    .iter()
                    .zip(&s.mute)
                    .all(|((a, was), (b, now))| a == b && (!was || *now))
        };
        matches(&self.applied)
            && self.pending.as_ref().is_none_or(|next| {
                matches(next)
                    && next
                        .mute
                        .iter()
                        .zip(&self.applied.mute)
                        .filter(|(a, b)| a != b)
                        .count()
                        == 1
            })
    }
}
type Records = BTreeMap<String, Entry>;

trait Output {
    fn now_us(&self) -> u64 {
        crate::platform::capture_clock_us()
    }
    fn current(&mut self) -> Option<String>;
    fn read(&mut self, id: &str, watch: bool) -> Option<Snapshot>;
    fn write(&mut self, id: &str, channel: u32, on: bool) -> bool;
    fn wait_for_write(&mut self) -> bool {
        true
    }
    fn persist(&mut self, path: &Path, records: &Records) -> io::Result<()> {
        save(path, records)
    }
    fn events(&mut self) -> u32;
    fn detach(&mut self);
}

fn save(path: &Path, records: &Records) -> io::Result<()> {
    if records.is_empty() {
        return match fs::remove_file(path) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
            result => result,
        };
    }
    let temp = path.with_extension(format!("{}.tmp", std::process::id()));
    let mut options = fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.access_mode(0x40000000 | 0x40000); // GENERIC_WRITE | WRITE_DAC
    }
    let mut file = options.open(&temp)?;
    let result = (|| {
        #[cfg(windows)]
        native::private(&file)?;
        file.write_all(&serde_json::to_vec(records)?)?;
        file.sync_all()?;
        drop(file);
        fs::rename(&temp, path)?;
        #[cfg(unix)]
        fs::File::open(path.parent().unwrap())?.sync_all()?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(temp);
    }
    result
}

struct Controller<T> {
    output: T,
    path: PathBuf,
    records: Records,
    active: Option<(String, Snapshot)>,
    stream: Option<Arc<Signal>>,
    state: State,
    check_loopback: bool,
    verify: Option<(u64, u64)>,
}
impl<T: Output> Controller<T> {
    fn new(output: T, path: PathBuf, check_loopback: bool) -> io::Result<Self> {
        let records = match fs::read(&path) {
            Ok(bytes) => match serde_json::from_slice::<Records>(&bytes) {
                Ok(r) if r.values().all(Entry::valid) => r,
                _ => {
                    fs::remove_file(&path)?;
                    Records::new()
                }
            },
            Err(e) if e.kind() == io::ErrorKind::NotFound => Records::new(),
            Err(e) => return Err(e),
        };
        let mut c = Self {
            output,
            path,
            records,
            active: None,
            stream: None,
            state: State::Off,
            check_loopback,
            verify: None,
        };
        c.recover();
        Ok(c)
    }

    fn journal(&mut self, id: &str, entry: Option<Entry>) -> Result<(), State> {
        let previous = match entry {
            Some(value) => self.records.insert(id.into(), value),
            None => self.records.remove(id),
        };
        if self.output.persist(&self.path, &self.records).is_err() {
            self.records.remove(id);
            if let Some(old) = previous {
                self.records.insert(id.into(), old);
            }
            return Err(State::Unsupported);
        }
        Ok(())
    }

    fn forget(&mut self, id: &str) {
        if self.records.contains_key(id) {
            let _ = self.journal(id, None);
        }
    }

    // Journal the two possible crash images on both the forward and reverse paths.
    // Nothing else can start a write while this worker is waiting for HAL.
    fn change(
        &mut self,
        id: &str,
        before: &Snapshot,
        actual: &mut Snapshot,
        index: usize,
        on: bool,
    ) -> Result<u64, State> {
        let mut next = actual.clone();
        next.mute[index].1 = on;
        let mut entry = Entry {
            before: before.clone(),
            applied: actual.clone(),
            pending: Some(next.clone()),
            awaiting_change: false,
        };
        self.journal(id, Some(entry.clone()))?;
        let current = self.output.read(id, false).ok_or(State::Unsupported)?;
        if current != *actual || (on && self.output.events() & 1 != 0) {
            // A local key may have produced the exact value we intended to set.
            return Err(State::Local);
        }
        if !self.output.write(id, next.mute[index].0, on) {
            return Err(State::Unsupported);
        }
        let notified = self.output.wait_for_write();
        let written = self.output.now_us();
        let readback = self.output.read(id, false);
        if !notified || readback.is_none() || readback.as_ref() == Some(&*actual) {
            // A late write may still land. Never discard the intent just because
            // a queued close or idle retry still sees the old value.
            self.records.get_mut(id).unwrap().awaiting_change = true;
            return Err(State::Unsupported);
        }
        if readback.as_ref() != Some(&next) || (on && self.output.events() & 1 != 0) {
            return Err(State::Local);
        }
        *actual = next;
        entry.applied = actual.clone();
        entry.pending = None;
        self.journal(id, Some(entry))?;
        Ok(written)
    }

    fn recover(&mut self) {
        for id in self.records.keys().cloned().collect::<Vec<_>>() {
            if self.active.as_ref().is_some_and(|a| a.0 == id) {
                continue;
            }
            let Some(mut actual) = self.output.read(&id, false) else {
                continue;
            };
            let entry = self.records[&id].clone();
            if actual == entry.applied && entry.awaiting_change {
                continue;
            }
            if actual != entry.applied && entry.pending.as_ref() != Some(&actual) {
                self.forget(&id);
                continue;
            }
            let mut complete = true;
            for (i, &(_, was)) in entry.before.mute.iter().enumerate() {
                if actual.mute[i].1 == was {
                    continue;
                }
                if let Err(state) = self.change(&id, &entry.before, &mut actual, i, was) {
                    if state == State::Local {
                        self.forget(&id);
                    }
                    complete = false;
                    break;
                }
            }
            if complete {
                self.forget(&id);
            }
        }
    }

    fn release(&mut self, local: bool) {
        self.verify = None;
        if let Some((id, _)) = self.active.take() {
            if local || self.output.events() & 1 != 0 {
                self.forget(&id);
            }
            self.output.detach();
        }
        self.recover();
    }
    fn finish(&mut self, state: State) {
        self.stream = None;
        self.release(state == State::Local);
        self.state = state;
    }
    fn request(&mut self, stream: Option<Arc<Signal>>) {
        if stream.is_none() {
            self.finish(State::Off);
            return;
        }
        if self.stream.is_none() && self.output.current().is_none() {
            self.finish(State::Unsupported);
            return;
        }
        self.stream = stream;
        self.tick();
    }
    fn apply(&mut self, id: &str, mut snapshot: Snapshot) -> Result<u64, State> {
        let before = snapshot.clone();
        let mut written = 0;
        for i in 0..snapshot.mute.len() {
            if !snapshot.mute[i].1 {
                written = self.change(id, &before, &mut snapshot, i, true)?;
            }
        }
        self.active = Some((id.into(), snapshot));
        Ok(written)
    }
    fn tick(&mut self) {
        let Some(stream) = self.stream.clone() else {
            self.recover();
            return;
        };
        if stream.closed.load(Ordering::Acquire) {
            self.finish(State::Off);
            return;
        }
        if self
            .active
            .as_ref()
            .is_some_and(|(id, _)| self.records.keys().any(|key| key != id))
        {
            self.recover();
        }
        let events = self.output.events();
        let current = self.output.current();
        if let Some((id, expected)) = &self.active {
            let actual = self.output.read(id, false);
            if events & 1 != 0 || actual.as_ref().is_some_and(|v| v != expected) {
                self.finish(State::Local);
                return;
            }
            if current.as_ref() == Some(id) && actual.is_some() {
                if self.state == State::Off {
                    self.begin(id.clone(), expected.clone(), &stream);
                    return;
                }
                if let Some((since, generation)) = self.verify {
                    let level = stream.latest(id).filter(|l| l.generation == generation);
                    if level.is_none() {
                        self.release(false);
                        self.state = State::Off;
                    } else if level.is_some_and(|l| l.audible.is_some_and(|first| first > since)) {
                        self.verify = None;
                    } else if self.output.now_us().saturating_sub(since) >= 300_000 {
                        self.finish(State::Unsupported);
                    }
                }
                return;
            }
            self.release(false);
            self.state = State::Off;
        }
        self.recover();
        let Some(id) = current else { return };
        if self.records.contains_key(&id) {
            self.finish(State::Unsupported);
            return;
        }
        let Some(snapshot) = self.output.read(&id, true) else {
            self.output.detach();
            self.finish(State::Unsupported);
            return;
        };
        self.active = Some((id.clone(), snapshot.clone()));
        self.begin(id, snapshot, &stream);
    }

    fn begin(&mut self, id: String, snapshot: Snapshot, stream: &Signal) {
        let change = snapshot.mute.iter().any(|v| !v.1);
        let level = stream.latest(&id).filter(|l| {
            l.audible
                .is_some_and(|first| self.output.now_us().saturating_sub(first) < 100_000)
        });
        if self.check_loopback && change && level.is_none() {
            // A post-fader tap cannot tell "still quiet" from "muted by us".
            // Arm the request and wait for a baseline before touching the endpoint.
            self.state = State::Off;
            return;
        }
        let written = match self.apply(&id, snapshot) {
            Ok(written) => written,
            Err(state) => {
                if state == State::Local {
                    self.finish(state);
                } else {
                    // Stop this operation at the failed boundary. A later recovery
                    // can reconcile the last durable pair with the device.
                    self.output.detach();
                    self.active = None;
                    self.stream = None;
                    self.state = state;
                }
                return;
            }
        };
        if self.check_loopback && change {
            self.verify = Some((written, level.unwrap().generation));
        }
        self.state = State::On;
    }
}

enum Command {
    Set(Option<Arc<Signal>>),
    Stop,
}
pub struct Worker {
    tx: mpsc::Sender<Command>,
    join: std::thread::JoinHandle<()>,
}
impl Worker {
    pub fn start(writer: rd_ipc::StdioWriter) -> Option<Self> {
        let path = PathBuf::from(std::env::var_os("YUYU_RD_DATA_DIR")?).join("audio-mute.json");
        let (tx, rx) = mpsc::channel();
        let join = std::thread::spawn(move || {
            let Ok(mut c) = Controller::new(native::System::new(), path, cfg!(windows)) else {
                return;
            };
            loop {
                let old = c.state;
                let wait = if c.verify.is_some() || (c.stream.is_some() && c.state == State::Off) {
                    Duration::from_millis(20)
                } else if c.stream.is_some() {
                    Duration::from_millis(120)
                } else {
                    Duration::from_secs(1)
                };
                let reply = match rx.recv_timeout(wait) {
                    Ok(Command::Set(s)) => {
                        c.request(s);
                        true
                    }
                    Err(mpsc::RecvTimeoutError::Timeout) => {
                        c.tick();
                        false
                    }
                    _ => break,
                };
                if (reply || old != c.state)
                    && writer
                        .send(&PluginStdioMessage::RdAudioMuteState { state: c.state })
                        .is_err()
                {
                    break;
                }
            }
            c.finish(State::Off);
        });
        Some(Self { tx, join })
    }
    pub fn set(&self, stream: Option<Arc<Signal>>) -> bool {
        self.tx.send(Command::Set(stream)).is_ok()
    }
    pub fn stop(self) {
        let _ = self.tx.send(Command::Stop);
        let _ = self.join.join();
    }
}
