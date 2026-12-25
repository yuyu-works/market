---
handle: lamb-yang
author: Lamb-Yang
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/5il5d6o4wq/versions/2.0.2
version: 2.0.2
snapshot: 1396f3b56d64767151a7adcd1e3b2cfced17f4e56ebd2c36ebddf142d94346cc
---

# Source

- Author: Lamb-Yang, @lamb-yang on the Kettu Marketplace, where the item is called "构成 · Bauhaus".
- License: MIT, as the author says in `license` in `theme.json`. The package has no license text, so `LICENSE` is the standard one.
- Source: the author names no repository. A theme package is its own full source; this is version 2.0.2 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- `theme.json` has a `notice` with the license and copyright holder, because a theme package cannot hold a license file.

# Review

- A theme runs no code, uses no network and reads no data. Its `theme.css` passes the client's style check and links to nothing outside.
