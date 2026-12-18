---
handle: boboo
author: boboo
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/pptw7mnibu/versions/1.0.0
version: 1.0.0
snapshot: a3cf441842261a934f53716bc073030a61fc9a8a717d3373c63351517b140d7a
---

# Source

- Author: boboo, @boboo on the Kettu Marketplace, where the item is called "Atelier".
- License: MIT, as the author says in `license` in `theme.json`. The package has no license text, so `LICENSE` is the standard one.
- Source: the author names no repository. A theme package is its own full source; this is version 1.0.0 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- The preview picture is gone: it was a screenshot of Kettu with its name.
- `theme.json` has a `notice` with the license and copyright holder, because a theme package cannot hold a license file.
- Comments in `theme.css` no longer name Kettu. The rules are as they were.

# Review

- A theme runs no code, uses no network and reads no data. Its `theme.css` passes the client's style check and links to nothing outside.
