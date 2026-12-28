//! Low-level callbacks run on the installing thread. No cross-thread lock,
//! window calls or output in a callback. Drain activity on the panel thread.
use super::super::{key_input, VIEWER_KEYS};
use super::{pump, wait_messages};
use crate::keymap::{w3c_code_to_windows_vk, windows_modifier_vks};
use crate::platform::windows_cover_rules::{modifier, packet_tag, Event, Rules};
use rd_protocol::stdio::CoverRequest;
use std::cell::RefCell;
use std::hash::{BuildHasher, RandomState};
use std::sync::{
    atomic::{AtomicBool, AtomicU8, Ordering},
    mpsc, Arc, OnceLock,
};
use std::thread;
use std::time::{Duration, Instant};
use windows::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::Threading::{
    GetCurrentThread, SetThreadPriority, THREAD_PRIORITY_HIGHEST,
};
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::*;

pub(crate) fn tag() -> usize {
    static TAG: OnceLock<usize> = OnceLock::new();
    *TAG.get_or_init(|| packet_tag(RandomState::new().hash_one(std::process::id())))
}

#[derive(Default)]
pub(super) struct Status {
    pub installed: AtomicBool,
    pub activity: AtomicU8,
}

struct Filter {
    rules: Rules,
    status: Arc<Status>,
    marker: usize,
    last: u32,
    chords: Vec<(u8, u8)>,
    replayed: [[bool; 256]; 2],
}

thread_local! {static FILTER:RefCell<Option<Filter>>=const { RefCell::new(None) };}

fn allow(event: Event, injected: bool, extra: usize, time: u32) -> bool {
    FILTER.with_borrow_mut(|slot| {
        let Some(f) = slot else { return true };
        f.last = time;
        let (pass, kind) = f.rules.decide(event, injected, extra, f.marker);
        if let Some(kind) = kind {
            f.status
                .activity
                .fetch_or(1 << kind as u8, Ordering::Relaxed);
            // Swallowed modifiers are absent from Windows' async state.
            // Queue the complete permitted chord as one SendInput batch.
            if let Event::Key(vk, false) = event {
                if std::mem::take(&mut f.replayed[injected as usize][vk as usize]) {
                    return false;
                }
            }
            if let Event::Key(vk, true) = event {
                let flags = f.rules.flags(injected);
                if pass && flags != 0 && !(173..=175).contains(&vk) {
                    if f.chords.len() < f.chords.capacity() {
                        f.chords.push((vk, flags));
                        f.replayed[injected as usize][vk as usize] = true;
                    }
                    return false;
                }
            }
        }
        pass
    })
}

unsafe extern "system" fn keyboard(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if code == 0 {
        let k = &*(l.0 as *const KBDLLHOOKSTRUCT);
        if !allow(
            Event::Key(k.vkCode as u8, !k.flags.contains(LLKHF_UP)),
            k.flags.contains(LLKHF_INJECTED),
            k.dwExtraInfo,
            k.time,
        ) {
            return LRESULT(1);
        }
    }
    CallNextHookEx(None, code, w, l)
}

#[cfg(test)]
pub(crate) static VIEWER_CLICK: AtomicBool = AtomicBool::new(false);

unsafe extern "system" fn mouse(code: i32, w: WPARAM, l: LPARAM) -> LRESULT {
    if code == 0 {
        let m = &*(l.0 as *const MSLLHOOKSTRUCT);
        let button = |i, down| Event::Button(i, down, m.pt.x, m.pt.y);
        let event = match w.0 as u32 {
            WM_MOUSEMOVE => Event::Motion,
            WM_LBUTTONDOWN | WM_LBUTTONUP => button(0, w.0 as u32 == WM_LBUTTONDOWN),
            WM_RBUTTONDOWN | WM_RBUTTONUP => button(1, w.0 as u32 == WM_RBUTTONDOWN),
            WM_MBUTTONDOWN | WM_MBUTTONUP => button(2, w.0 as u32 == WM_MBUTTONDOWN),
            WM_XBUTTONDOWN | WM_XBUTTONUP => button(
                if m.mouseData >> 16 == 1 { 3 } else { 4 },
                w.0 as u32 == WM_XBUTTONDOWN,
            ),
            _ => Event::Wheel,
        };
        let injected = m.flags & LLMHF_INJECTED != 0;
        #[cfg(test)]
        if matches!(event, Event::Button(0, true, ..)) && injected && m.dwExtraInfo == tag() {
            VIEWER_CLICK.store(true, Ordering::Relaxed);
        }
        if !allow(event, injected, m.dwExtraInfo, m.time) {
            return LRESULT(1);
        }
    }
    CallNextHookEx(None, code, w, l)
}

fn send_chord(vk: u8, flags: u8) {
    let mut batch = Vec::with_capacity(10);
    let mut mods = Vec::new();
    for (key, generic) in [(162, 17), (160, 16), (164, 18), (91, 91)] {
        if flags & modifier(key) != 0
            && unsafe { GetAsyncKeyState(generic) } >= 0
            && (key != 91 || unsafe { GetAsyncKeyState(92) } >= 0)
        {
            mods.push(key);
        }
    }
    for &k in &mods {
        batch.push(key_input(k.into(), 0, KEYBD_EVENT_FLAGS(0)));
    }
    batch.push(key_input(vk.into(), 0, KEYBD_EVENT_FLAGS(0)));
    batch.push(key_input(vk.into(), 0, KEYEVENTF_KEYUP));
    for &k in mods.iter().rev() {
        batch.push(key_input(k.into(), 0, KEYEVENTF_KEYUP));
    }
    // A complete local shortcut runs on the snapshot thread. It must
    // never release the viewer's record of a separately held modifier.
    unsafe {
        SendInput(&batch, std::mem::size_of::<INPUT>() as i32);
    }
}

struct Hooks(HHOOK, HHOOK);
impl Drop for Hooks {
    fn drop(&mut self) {
        unsafe {
            let _ = UnhookWindowsHookEx(self.0);
            let _ = UnhookWindowsHookEx(self.1);
        }
    }
}
impl Hooks {
    unsafe fn install() -> Option<Self> {
        let module = GetModuleHandleW(None).ok()?;
        let key = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard), module, 0).ok()?;
        match SetWindowsHookExW(WH_MOUSE_LL, Some(mouse), module, 0) {
            Ok(mouse) => Some(Self(key, mouse)),
            Err(_) => {
                let _ = UnhookWindowsHookEx(key);
                None
            }
        }
    }
}

fn last_input() -> Option<u32> {
    let mut info = LASTINPUTINFO {
        cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
        ..Default::default()
    };
    unsafe { GetLastInputInfo(&mut info) }
        .as_bool()
        .then_some(info.dwTime)
}

type Update = (Rules, mpsc::Sender<()>);
#[derive(Default)]
pub(super) struct Input {
    pub status: Arc<Status>,
    worker: Option<(mpsc::Sender<Update>, thread::JoinHandle<()>)>,
}

impl Input {
    pub fn configure(&mut self, request: &CoverRequest) {
        let mut rules = Rules::default();
        rules.rects = request
            .pass_rects
            .iter()
            .map(|r| [r.x, r.y, r.width, r.height])
            .collect();
        rules.keys = request
            .pass_keys
            .iter()
            .filter_map(|k| {
                let vk = w3c_code_to_windows_vk(&k.code)?.vk as u8;
                let flags = windows_modifier_vks(&k.modifiers, false)
                    .iter()
                    .fold(0, |f, &m| f | modifier(m as u8));
                Some((vk, flags))
            })
            .collect();
        if self.worker.is_none() {
            let status = self.status.clone();
            let (tx, rx) = mpsc::channel();
            let Ok(handle) = thread::Builder::new()
                .name("rd-cover-input".into())
                .spawn(move || run(rx, status))
            else {
                return;
            };
            self.worker = Some((tx, handle));
        }
        let (tx, rx) = mpsc::channel();
        let _ = self.worker.as_ref().unwrap().0.send((rules, tx));
        let _ = rx.recv();
    }
}

impl Drop for Input {
    fn drop(&mut self) {
        if let Some((tx, handle)) = self.worker.take() {
            drop(tx);
            let _ = handle.join();
        }
    }
}

#[cfg(test)]
pub(crate) static LOCAL_DRAG: AtomicBool = AtomicBool::new(false);

fn snapshot_held(rules: &mut Rules) {
    let read_viewer = || *VIEWER_KEYS.lock().unwrap_or_else(|e| e.into_inner());
    let before = read_viewer();
    let system = std::array::from_fn(|vk| vk != 0 && unsafe { GetAsyncKeyState(vk as i32) } < 0);
    let after = read_viewer();
    let viewer = std::array::from_fn(|vk| before[vk] & 1 != 0 || before[vk] != after[vk]);
    rules.snapshot(
        system,
        viewer,
        unsafe { GetSystemMetrics(SM_SWAPBUTTON) } != 0,
    );
    #[cfg(test)]
    LOCAL_DRAG.store(rules.held[1] || rules.held[2], Ordering::Release);
}

fn run(rx: mpsc::Receiver<Update>, status: Arc<Status>) {
    unsafe {
        let _ = SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_HIGHEST);
        let _ = windows::Win32::UI::HiDpi::SetThreadDpiAwarenessContext(
            windows::Win32::UI::HiDpi::DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2,
        );
    }
    let Ok((mut rules, ready)) = rx.recv() else {
        return;
    };
    // Snapshot only once both hooks are installed, before pumping messages.
    let mut hooks = unsafe { Hooks::install() };
    snapshot_held(&mut rules);
    FILTER.with_borrow_mut(|slot| {
        *slot = Some(Filter {
            rules,
            marker: tag(),
            status: status.clone(),
            last: last_input().unwrap_or(0),
            chords: Vec::with_capacity(32),
            replayed: [[false; 256]; 2],
        })
    });
    status.installed.store(hooks.is_some(), Ordering::Release);
    let _ = ready.send(());
    let mut check = Instant::now();
    let mut suspect = None;
    let mut pending = Vec::with_capacity(32);
    loop {
        pump();
        match rx.try_recv() {
            Ok((rules, ack)) => {
                FILTER.with_borrow_mut(|slot| {
                    let current = &mut slot.as_mut().unwrap().rules;
                    current.rects = rules.rects;
                    current.keys = rules.keys;
                });
                let _ = ack.send(());
            }
            Err(mpsc::TryRecvError::Disconnected) => break,
            Err(_) => {}
        }
        FILTER.with_borrow_mut(|slot| {
            std::mem::swap(&mut pending, &mut slot.as_mut().unwrap().chords)
        });
        for (vk, flags) in pending.drain(..) {
            if vk == b'L' && flags == modifier(91) {
                unsafe {
                    let _ = windows::Win32::System::Shutdown::LockWorkStation();
                }
            } else {
                send_chord(vk, flags);
            }
        }
        if check.elapsed() >= Duration::from_millis(400) {
            check = Instant::now();
            let last = FILTER.with_borrow(|slot| slot.as_ref().unwrap().last);
            let missed = last_input().is_some_and(|now| now.wrapping_sub(last) as i32 > 0);
            if hooks.is_none() || (missed && suspect == Some(last)) {
                let replacement = unsafe { Hooks::install() };
                if hooks.is_none() && replacement.is_some() {
                    FILTER.with_borrow_mut(|slot| snapshot_held(&mut slot.as_mut().unwrap().rules));
                }
                // Drop the old handles only after the installation attempt.
                hooks = replacement;
                status.installed.store(hooks.is_some(), Ordering::Release);
                let now = last_input().unwrap_or(last);
                FILTER.with_borrow_mut(|slot| slot.as_mut().unwrap().last = now);
                suspect = None;
            } else {
                suspect = missed.then_some(last);
            }
        }
        wait_messages(10);
    }
    drop(hooks);
    status.installed.store(false, Ordering::Release);
}
