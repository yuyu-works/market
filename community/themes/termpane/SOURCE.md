---
handle: acecandy
author: AceCandy
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/2tg4ngnu2u/versions/1.0.0
version: 1.0.0
snapshot: 2071b6e1df6fc10d7fd81cf73ceefa0dfbd119fb478d1e13432dee083d7c46b2
---

# Source

- Author: AceCandy, @acecandy on the Kettu Marketplace, where the item is called "TermPane".
- License: MIT, as the author says in `license` in `theme.json` and on the listing. The package has no license text, so `LICENSE` is the standard one.
- Source: the author names no repository. A theme package is its own full source; this is version 1.0.0 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- The two preview pictures are gone: Kettu's name is in them.
- The falling characters are called "code rain" in the description and the options.
- `theme.json` has a `notice` with the license and copyright holder, because a theme package cannot hold a license file.
- Left out: the two READMEs, `.kettu/listing.json` and `assets/icon.png`, a second copy of the app icon, which only the Kettu Marketplace shows.

# Review

- A theme runs no code, uses no network and reads no data. Its `theme.css` passes the client's style check and links to nothing outside.
- The falling characters, the terminal icons and the five short sounds were made for the theme. Terminal programs are named in descriptions only; none of their marks is in it.
