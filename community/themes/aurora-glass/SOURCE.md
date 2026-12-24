---
handle: zhuuuxc
author: 煮雪话河山
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/uxrabmjvf3/versions/1.1.0
version: 1.1.0
snapshot: c9014d910607662edac19c3e66909d16f89dbb03711133a51070dd5ab3f16817
---

# Source

- Author: 煮雪话河山, @zhuuuxc on the Kettu Marketplace, where the item is called "Aurora Glass".
- License: MIT, as the author says in `license` in `theme.json` and on the listing. The package has no license text, so `LICENSE` is the standard one.
- Source: the author names no repository. A theme package is its own full source; this is version 1.1.0 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- The Chinese description of the edge refraction option is shorter.
- `theme.json` has a `notice` with the license and copyright holder, because a theme package cannot hold a license file.
- Left out: the two READMEs, `.kettu/listing.json` and the three pictures in `assets/screenshots/`, which only the Kettu Marketplace shows. The theme itself uses none of them.

# Review

- A theme runs no code, uses no network and reads no data. Its `theme.css` passes the client's style check and links to nothing outside; `assets/filters/liquid-lens.svg` holds filters only.
- The aurora, the lens filter and the app icon are generic shapes. No other product's name, mark or artwork is in it.
