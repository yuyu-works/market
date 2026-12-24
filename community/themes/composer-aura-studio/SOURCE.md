---
handle: jasmine
author: Jasmine
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/6mrqmy53dw/versions/0.1.3
version: 0.1.3
snapshot: d024a160be171841f0a955439e846638e91d0a576914eebdc1b170612b39720e
---

# Source

- Author: Jasmine, @jasmine on the Kettu Marketplace, where the item is called "Composer Aura Studio".
- License: MIT, as the author says in `license` in `theme.json`. The package has no license text, so `LICENSE` is the standard one.
- Source: the author names no repository. A theme package is its own full source; this is version 0.1.3 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- The description says Yuyu Code where it said Kettu.
- The two preview pictures are gone: Kettu's name is written in them.
- `theme.json` has a `notice` with the license and copyright holder, because a theme package cannot hold a license file.
- Left out: `.kettu/listing.json`, which only the Kettu Marketplace shows, and the two `static-dot-matrix` backgrounds, which nothing uses.

# Review

- A theme runs no code, uses no network and reads no data. Its `theme.css` passes the client's style check and links to nothing outside.
- The scenes are drawn as SVG. The pixel fox, cat and cloud were drawn for this theme and are nobody's mascot.
