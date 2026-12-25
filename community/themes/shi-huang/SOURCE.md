---
handle: lamb-yang
author: Lamb-Yang
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/4mewujss4i/versions/2.0.2
version: 2.0.2
snapshot: 32b61da437d58979921789dd8b289a300051e3f5a6ed8f030303ce5b15c45c16
---

# Source

- Author: Lamb-Yang, @lamb-yang on the Kettu Marketplace, where the item is called "石黄 · Shi Huang".
- License: MIT, as the author says in `license` in `theme.json`. The package has no license text, so `LICENSE` is the standard one.
- Source: the author names no repository. A theme package is its own full source; this is version 2.0.2 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- `theme.json` has a `notice` with the license and copyright holder, because a theme package cannot hold a license file.

# Review

- A theme runs no code, uses no network and reads no data. Its `theme.css` passes the client's style check and links to nothing outside.
