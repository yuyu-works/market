---
handle: john
author: kinhangliew
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/f7g2mkcu77/versions/1.0.5
version: 1.0.5
snapshot: c597a709cf008933692482a3e736b315855af31a75ba605ce7659d79dfd6f107
---

# Source

- Author: kinhangliew, @john on the Kettu Marketplace, where the item is called "Iridescence".
- License: MIT, as the author says in `license` in `theme.json`. The package has no license text, so `LICENSE` is the standard one.
- Source: the author names no repository. A theme package is its own full source; this is version 1.0.5 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- The preview picture is gone: it was a screenshot of Kettu with its name.
- `theme.json` has a `notice` with the license and copyright holder, because a theme package cannot hold a license file.
- Comments in `theme.css` no longer name Kettu. The rules are as they were.

# Review

- A theme runs no code, uses no network and reads no data. Its `theme.css` passes the client's style check and links to nothing outside.
