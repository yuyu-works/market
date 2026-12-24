---
handle: junyi
author: junyi
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/oe3oclilxt/versions/0.4.0
version: 0.4.0
snapshot: 2f559befb4358614e270077f4173e5810d41908b5a6bcc82ee04001af0496c0d
---

# Source

- Author: @junyi on the Kettu Marketplace, where the item is called "待办跟进台".
- License: MIT. `LICENSE` is the one in the author's package.
- Source: the author names no repository. The script is not minified, so the package is its own source; this is version 0.4.0 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- None to the plugin itself. It is in `HELD` in `scripts/pack.mjs`, with what it waits for. Where Kettu means the client, the name changes when it opens.
- Left out: the author's tests and development files, which the plugin does not use.

# Review

All of the code (`sh.kettu/main.js`) was read.

- Network: none, and it asks for no network permission.
- Permissions: `tools` only, for three tools with which an agent lists, saves and completes follow-ups. Only the user can delete one, and it asks first.
- What it keeps: the follow-ups, in the plugin's own storage on the computer. A list an agent asks for goes to that agent's model, like anything else it reads.
- Credentials: it reads no keys, tokens or settings.
- Running code: no `eval`, `Function` or code fetched from elsewhere. It runs no commands and touches no files.
