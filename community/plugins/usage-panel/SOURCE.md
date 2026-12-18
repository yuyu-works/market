---
handle: yangxiaomian
author: yangxiaomian
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/wmix2i4gti/versions/1.0.0
version: 1.0.0
snapshot: 8b3a106fd7ef848b3071f07aa9f7e5aeaf27ea5ec05c7ca8934c7b4f5d6e1139
---

# Source

- Author: @yangxiaomian on the Kettu Marketplace, where the item is called "Usage Panel".
- License: MIT, as the author says in `license` in `plugin.json`. The package has no license text, so `LICENSE` is the standard one.
- Source: the author names no repository. The plugin's script is not minified, so the package is its own source; this is version 1.0.0 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- Where Kettu meant the client it is now Yuyu Code (鱼鱼 Code), and `kettu` is gone from the keywords.
- The `kettu` version range has `|| 0.0.0` added, so that Yuyu Code can install it.

# Review

All of the code (`sh.kettu/main.js`) was read.

- Network: none, and it asks for no network permission.
- Permissions: `usage.read` reads the plan limits the client has cached, and `sessions.summary` reads sessions' titles, projects, agents, states and times. Both are only shown; nothing is kept or sent.
- Credentials: it reads no keys, tokens or settings.
- Running code: no `eval`, `Function` or code fetched from elsewhere.
