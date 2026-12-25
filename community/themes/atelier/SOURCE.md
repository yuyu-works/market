---
handle: boboo
author: boboo
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/pptw7mnibu/versions/3.5.1
version: 3.5.1
snapshot: bdb45e9d6b1401c6f822990b52259aa9276a4ff3ec68d6568ede9e90b3412ae1
---

# Source

- Author: boboo, @boboo on the Kettu Marketplace, where the item is called "Atelier".
- License: MIT, as the author says in `license` in `theme.json`. The package has no license text, so `LICENSE` is the standard one.
- Source: the author names no repository. A theme package is its own full source; this is version 3.5.1 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- The three preview pictures are gone: they show Kettu, like the one in 1.0.0. So is `assets/icon.png`, which only the Kettu Marketplace shows.
- `CLAUDE.md` has the icon of any other Markdown file: the theme's own, `claude-md.svg`, looked like Claude's mark.
- This is not the newest version. 3.6.0 and later are drawn with theme components, which Yuyu Code 0.2.9 does not have.
- `theme.json` has a `notice` with the license and copyright holder, because a theme package cannot hold a license file.

# Review

- A theme runs no code, uses no network and reads no data. Its `theme.css` passes the client's style check and links to nothing outside.
