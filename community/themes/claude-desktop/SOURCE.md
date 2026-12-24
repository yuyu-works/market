---
handle: yangxiaomian
author: yangxiaomian
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/h4odnkwcz6/versions/1.5.7
version: 1.5.7
snapshot: 088049013182a5525f7ea881b2af5e5aeefb4b84bfa84db6d2d9c596ff11e1c7
---

# Source

- Author: yangxiaomian, @yangxiaomian on the Kettu Marketplace, where the item is called "Claude Desktop".
- License: MIT, as the author says in `license` in `theme.json` and on the listing. The package has no license text, so `LICENSE` is the standard one.
- Source: the author names no repository. A theme package is its own full source; this is version 1.5.7 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- The usage panel is gone: `assets/usage-panel-light.png` and `assets/usage-panel-dark.png` were pictures of the author's own usage, which anyone else would take for theirs. The rules that drew it on the new session page and the ones that made room for it went too. The greeting still sits at the top and the composer at the bottom.
- Claude's mark is gone from the greeting: `assets/claude-icon.svg`, the rule that drew it and the flex row that held it.
- The name says "(unofficial)", and the description ends with a line that says the same. The description no longer names Kettu, the usage panel or the readings beside the stash control: Yuyu Code 0.2.9 keeps those readings in the tray, where the rules that move them do not apply.
- `author` in `theme.json` is the publisher's name. It was "Kettu community", which is not who made it.
- Four colors are easier to read in Yuyu Code 0.2.9. `text-disabled` is darker in light (`#928B8D`, was `#BDB6B4`) and lighter in dark (`#837D7F`, was `#5F5A5C`), because the app also writes counts, shortcuts and the label of the folded list of recent sessions in it. In dark, `attention-dot` (was `#F0A487`), `send` and `switch-on` (both were `#E89579`) are `#D97757`, the value `attention-dot` has in light, so that the white on them shows: the count in a badge, the arrow of the side chat's send button, the check in a checkbox.
- `theme.json` has a `notice` with the license and copyright holder, because a theme package cannot hold a license file.

# Review

- A theme runs no code, uses no network and reads no data. Its `theme.css` passes the client's style check and links to nothing outside.
