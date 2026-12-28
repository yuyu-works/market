---
handle: lastnever
author: LastNever
license: MIT
source: https://github.com/LastNever/hindsight-kettu
version: 0.1.3
listing: sslc4loftj
commit: d22cde740e57b89745b6dd9842e3e74828ac3195
---

# Source

- Author: LastNever, @lastnever on the Kettu Marketplace, where the item is called "hindsight-kettu".
- License: MIT. `LICENSE` is the one in the author's package and repository, with the license of Hindsight below it, because the star map follows Hindsight's own Control Plane.
- Source: https://github.com/LastNever/hindsight-kettu. The plugin follows version 0.1.3 of the repository.

# Changes

- Use the short name Hindsight, a constellation icon and bilingual descriptions for Yuyu Code. Bind the API key to its server origin.
- Left out: the author's tests and development files, which the plugin does not use.

# Review

All of the code (`sh.kettu/main.js` and `sh.kettu/ui`) was read.

- Network: `network.custom` only. It connects to the Hindsight server the user saves and nothing else, over HTTPS or HTTP as the address says. The address it suggests, https://api.hindsight.ai, is the one Hindsight gives for its cloud.
- What it sends: once the user picks it as the memory backend, the text of memories and searches, the names of projects and Bots, and the ids of the agent and session that wrote a memory.
- Credentials: it reads only the API key the user gives it, and sends it only to its saved origin, in a request header.
- On that server it can add, change, invalidate and delete memories, and its page can delete mental models after asking.
- Permissions besides the network: `tools`, for one tool, `reflect`, which lets an agent ask any bank on that server.
- Running code: no `eval`, `Function` or code fetched from elsewhere. It runs no commands and touches no files.
