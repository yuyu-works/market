---
handle: oct1atjoe
author: Oct1AtJoe
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/dhbpqg6u65/versions/1.0.13
version: 1.0.13
snapshot: f67369c55ba6c17432cd5458faffbae9d70c78826f76bc7d57cf19cdbaaedcc6
---

# Source

- Author: Oct1AtJoe, @oct1atjoe on the Kettu Marketplace, where the item is called "Ink & Paper".
- License: MIT, as the author says in `license` in `theme.json`. The package has no license text, so `LICENSE` is the standard one.
- Source: the author names no repository. A theme package is its own full source; this is version 1.0.13 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- The preview picture is gone: it was a screenshot of Kettu with its name.
- `theme.json` has a `notice` with the license and copyright holder, because a theme package cannot hold a license file.
- Comments in `theme.css` no longer name Kettu. The rules are as they were.

# Review

- A theme runs no code, uses no network and reads no data. Its `theme.css` passes the client's style check and links to nothing outside.
