---
handle: lamb-yang
author: Lamb-Yang
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/76eu4fcbg4/versions/2.0.3
version: 2.0.3
snapshot: 6670b73bb869b183593bf9e00a7d87d2968dc674cf0e0533b5b7baeb2b624ed5
---

# Source

- Author: Lamb-Yang, @lamb-yang on the Kettu Marketplace, where the item is called "霓虹 · Neon".
- License: MIT, as the author says in `license` in `theme.json`. The package has no license text, so `LICENSE` is the standard one.
- Source: the author names no repository. A theme package is its own full source; this is version 2.0.3 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- `theme.json` has a `notice` with the license and copyright holder, because a theme package cannot hold a license file.

# Review

- A theme runs no code, uses no network and reads no data. Its `theme.css` passes the client's style check and links to nothing outside.
