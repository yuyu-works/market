---
handle: zhengru
author: Kettu Hybrid Memory contributors
license: MIT
source: https://github.com/Rladmsrl/kettu-hybrid-memory/tree/v0.2.1/plugin
version: 0.2.1
listing: ffsduvlrti
commit: 42b7e4baaccc7910fdca9a05272363e541f4dce3
---

# Source

- Author: Kettu Hybrid Memory contributors, @zhengru on the Kettu Marketplace, where the item is called "Hybrid Memory (FTS5 + Vector)".
- License: MIT. `LICENSE` is the one in the author's package.
- Source: https://github.com/Rladmsrl/kettu-hybrid-memory, tag v0.2.1. Its `plugin/` folder is the same as the Marketplace package, file by file.

# Changes

- Where Kettu meant the client it is now Yuyu Code (鱼鱼 Code). Kettu Hybrid Memory is the author's name for the plugin and its server, so it stays, and so do the links.
- The `kettu` version range has `|| 0.0.0` added, so that Yuyu Code can install it.
- Chinese texts are under `zh-CN` instead of `zh`, as in the other items.

# Review

All of the code (`script.js`) was read.

- Network: `network.custom` only. It connects to the memory server the user fills in and nothing else, over HTTPS or on this computer.
- Credentials: it reads only the `apiToken` the user gives it, and sends it only to that server, in a request header.
- What it sends: once the user picks it as the memory backend, the text of memories and searches goes to the user's own server. That server can be set up to use a cloud model, which is off by default.
- Running code: no `eval`, `Function` or code fetched from elsewhere.
- The server is not in this package. The user downloads it from the author's releases and runs it; it was not reviewed here.
