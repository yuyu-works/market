---
handle: eddiepeng
author: Edidie
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/bmm72uzd3z/versions/1.0.0
version: 1.0.0
snapshot: 52ad762b990a9d802db35e1d7d853715fe2af006a5eb648c7ba72441af230c86
---

# Source

- Author: Edidie, @eddiepeng on the Kettu Marketplace, where the item is called "Claude Warm".
- License: MIT, as the author says in `license` in `theme.json`. The package has no license text, so `LICENSE` is the standard one.
- Source: the author names no repository. A theme package is its own full source; this is version 1.0.0 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- The description ends with a line that says it is not official.
- `theme.json` has a `notice` with the license and copyright holder, because a theme package cannot hold a license file.

# Review

- A theme runs no code, uses no network and reads no data. Its `theme.css` passes the client's style check and links to nothing outside.
