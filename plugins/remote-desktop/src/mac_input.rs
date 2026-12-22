//! Which events a viewer's keys, clicks and text become on macOS.

#![allow(dead_code)]

use crate::keymap::{macos_modifier_flags, w3c_code_to_macos_keycode};
use rd_protocol::{KeyAction, ModifierKey, MouseButton, MouseButtonAction};

/// One key event to post, with the `CGEventFlags` it carries.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct MacKeyEvent {
    pub keycode: u16,
    pub is_up: bool,
    pub flags: Option<u64>,
}

/// The flags a click or a text carries, with the keys to post before and after it.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct MacPlan {
    pub before: Vec<MacKeyEvent>,
    pub flags: Option<u64>,
    pub after: Vec<MacKeyEvent>,
}

#[derive(Debug, Default)]
pub struct MacInput {
    held_button: Option<MouseButton>,
}

impl MacInput {
    pub fn key(
        &mut self,
        code: &str,
        action: KeyAction,
        modifiers: &[ModifierKey],
        map_primary_modifier: bool,
    ) -> Vec<MacKeyEvent> {
        let Some(keycode) = w3c_code_to_macos_keycode(code) else {
            return Vec::new();
        };
        let flags = flags_of(modifiers, map_primary_modifier);
        let event = |is_up| MacKeyEvent {
            keycode,
            is_up,
            flags,
        };
        match action {
            KeyAction::Down => vec![event(false)],
            KeyAction::Up => vec![event(true)],
            KeyAction::Press => vec![event(false), event(true)],
        }
    }

    pub fn mouse_button(
        &mut self,
        button: MouseButton,
        action: MouseButtonAction,
        modifiers: &[ModifierKey],
        map_primary_modifier: bool,
    ) -> MacPlan {
        match action {
            MouseButtonAction::Down => self.held_button = Some(button),
            _ if self.held_button == Some(button) => self.held_button = None,
            _ => {}
        }
        MacPlan {
            flags: flags_of(modifiers, map_primary_modifier),
            ..MacPlan::default()
        }
    }

    pub fn text(&mut self) -> MacPlan {
        MacPlan::default()
    }

    /// The button a pointer move drags with.
    pub fn held_button(&self) -> Option<MouseButton> {
        self.held_button
    }

    /// The key events that let go of every key, and the mouse buttons to let go of.
    pub fn release_all(&mut self) -> (Vec<MacKeyEvent>, Vec<MouseButton>) {
        (Vec::new(), Vec::new())
    }
}

fn flags_of(modifiers: &[ModifierKey], map_primary_modifier: bool) -> Option<u64> {
    match macos_modifier_flags(modifiers, map_primary_modifier) {
        0 => None,
        flags => Some(flags),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use KeyAction::{Down, Press, Up};
    use ModifierKey::{Ctrl, Meta, Shift};

    const SHIFT: u64 = 0x2_0000;
    const CONTROL: u64 = 0x4_0000;
    const OPTION: u64 = 0x8_0000;
    const COMMAND: u64 = 0x10_0000;
    const KEYPAD: u64 = 0x20_0000;
    const FN: u64 = 0x80_0000;

    const KEY_A: u16 = 0;
    const KEY_C: u16 = 8;
    const ENTER: u16 = 36;
    const COMMAND_LEFT: u16 = 55;
    const CONTROL_LEFT: u16 = 59;
    const F11: u16 = 103;
    const ARROW_UP: u16 = 126;

    /// What macOS makes of the events, as measured on macOS 27: the flags of the last event posted
    /// are the modifiers it takes for held, and an event whose own flags are left alone starts
    /// from those.
    #[derive(Default)]
    struct FakeMac {
        held: u64,
        keys: Vec<(u16, bool, u64)>,
    }

    impl FakeMac {
        fn post(&mut self, flags: impl Into<Option<u64>>, left_alone: u64) -> u64 {
            self.held = flags.into().unwrap_or(left_alone);
            self.held
        }

        fn keys(&mut self, events: &[MacKeyEvent]) {
            for event in events {
                let modifier = match event.keycode {
                    54 | COMMAND_LEFT => COMMAND,
                    56 | 60 => SHIFT,
                    58 | 61 => OPTION,
                    CONTROL_LEFT | 62 => CONTROL,
                    _ => 0,
                };
                let own = match event.keycode {
                    F11 => FN,
                    123..=126 => FN | KEYPAD,
                    _ => modifier,
                };
                let left_alone = if event.is_up {
                    self.held & !modifier
                } else {
                    self.held | own
                };
                let carried = self.post(event.flags, left_alone);
                self.keys.push((event.keycode, event.is_up, carried));
            }
        }

        /// The flags the click or the text itself carries.
        fn plan(&mut self, plan: &MacPlan) -> u64 {
            self.keys(&plan.before);
            let carried = self.post(plan.flags, self.held);
            self.keys(&plan.after);
            carried
        }

        /// The flags `keycode` went down with last.
        fn down(&self, keycode: u16) -> Option<u64> {
            let pressed = |key: &&(u16, bool, u64)| key.0 == keycode && !key.1;
            self.keys.iter().rev().find(pressed).map(|key| key.2)
        }
    }

    fn click(
        input: &mut MacInput,
        action: MouseButtonAction,
        modifiers: &[ModifierKey],
    ) -> MacPlan {
        input.mouse_button(MouseButton::Left, action, modifiers, false)
    }

    #[test]
    fn a_shortcut_is_over_once_it_is_sent() {
        let (mut input, mut mac) = (MacInput::default(), FakeMac::default());

        mac.keys(&input.key("KeyA", Press, &[Meta], false));
        assert_eq!(mac.down(KEY_A), Some(COMMAND));
        assert_eq!(mac.held, 0, "Command stays down after Command+A");

        assert_eq!(mac.plan(&input.text()), 0);
        mac.keys(&input.key("Enter", Press, &[], false));
        assert_eq!(mac.down(ENTER), Some(0));
        assert_eq!(
            mac.plan(&click(&mut input, MouseButtonAction::Click, &[])),
            0
        );
    }

    #[test]
    fn a_click_with_command_is_over_once_it_is_sent() {
        let (mut input, mut mac) = (MacInput::default(), FakeMac::default());

        assert_eq!(
            mac.plan(&click(&mut input, MouseButtonAction::Click, &[Meta])),
            COMMAND
        );
        assert_eq!(mac.held, 0, "Command stays down after a click with it");
        assert_eq!(
            mac.plan(&click(&mut input, MouseButtonAction::Click, &[])),
            0
        );
    }

    // Mission Control answers to Control+Up only when the arrow carries its fn flag.
    #[test]
    fn a_shortcut_keeps_the_flags_the_key_carries_itself() {
        let (mut input, mut mac) = (MacInput::default(), FakeMac::default());

        mac.keys(&input.key("ArrowUp", Press, &[Ctrl], false));
        assert_eq!(mac.down(ARROW_UP), Some(CONTROL | FN | KEYPAD));
        assert_eq!(mac.held, 0);

        mac.keys(&input.key("F11", Press, &[], false));
        assert_eq!(mac.down(F11), Some(FN));
        assert_eq!(mac.held, 0, "fn stays down after F11");
        assert_eq!(mac.plan(&input.text()), 0);
    }

    #[test]
    fn releasing_everything_lets_go_of_keys_and_buttons() {
        let (mut input, mut mac) = (MacInput::default(), FakeMac::default());
        mac.keys(&input.key("MetaLeft", Down, &[Meta], false));
        mac.keys(&input.key("KeyC", Down, &[Meta], false));
        mac.plan(&click(&mut input, MouseButtonAction::Down, &[Meta]));
        assert_eq!(input.held_button(), Some(MouseButton::Left));

        let (keys, buttons) = input.release_all();
        mac.keys(&keys);
        let released: Vec<u16> = keys
            .iter()
            .filter(|key| key.is_up)
            .map(|key| key.keycode)
            .collect();
        assert_eq!(released, [KEY_C, COMMAND_LEFT]);
        assert_eq!(buttons, [MouseButton::Left]);
        assert_eq!(mac.held, 0);

        assert_eq!(input.held_button(), None);
        assert_eq!(input.release_all(), (Vec::new(), Vec::new()));
    }

    #[test]
    fn a_modifier_the_viewer_holds_stays_down_until_it_lets_go() {
        let (mut input, mut mac) = (MacInput::default(), FakeMac::default());

        mac.keys(&input.key("ShiftLeft", Down, &[Shift], false));
        assert_eq!(
            mac.plan(&click(&mut input, MouseButtonAction::Click, &[Shift])),
            SHIFT
        );
        assert_eq!(mac.held, SHIFT);
        mac.keys(&input.key("KeyA", Down, &[Shift], false));
        mac.keys(&input.key("KeyA", Up, &[Shift], false));
        assert_eq!(mac.down(KEY_A), Some(SHIFT));
        assert_eq!(mac.held, SHIFT);
        mac.keys(&input.key("ShiftLeft", Up, &[], false));
        assert_eq!(mac.held, 0);
        assert_eq!(mac.keys.len(), 4, "a held modifier is not pressed again");
    }

    // The smart map gives someone on a Windows keyboard Command for Control.
    #[test]
    fn control_turned_into_command_is_let_go_as_command() {
        let (mut input, mut mac) = (MacInput::default(), FakeMac::default());

        mac.keys(&input.key("ControlLeft", Down, &[Ctrl], true));
        mac.keys(&input.key("KeyC", Down, &[Ctrl], true));
        mac.keys(&input.key("KeyC", Up, &[Ctrl], true));
        assert_eq!(mac.down(KEY_C), Some(COMMAND));
        mac.keys(&input.key("ControlLeft", Up, &[], true));
        assert_eq!(mac.held, 0, "Command stays down after Control goes up");

        // With Command named as well, Control stays itself.
        mac.keys(&input.key("KeyC", Press, &[Ctrl, Meta], true));
        assert_eq!(mac.down(KEY_C), Some(CONTROL | COMMAND));
        mac.keys(&input.key("KeyC", Press, &[Ctrl], false));
        assert_eq!(mac.down(KEY_C), Some(CONTROL));
        assert_eq!(mac.held, 0);
    }
}
