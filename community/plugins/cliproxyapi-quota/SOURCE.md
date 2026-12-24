---
handle: song-supre
author: songxff
license: MIT
source: https://www.kettu.sh/api/v1/marketplace/listings/2e2iuzhof4/versions/0.2.0
version: 0.2.0
snapshot: 579ba7d3dca2c0456b227eb809b7e8a38110179a2c0757ba1b86acf205681602
---

# Source

- Author: songxff, @song-supre on the Kettu Marketplace, where the item is called "CLIProxyAPI Usage Display".
- License: MIT, as the author says in `license` in `plugin.json` and on the listing. The package has no license text, so `LICENSE` is the standard one.
- Source: the author names no repository for the plugin; the home page in `plugin.json` is another program of theirs. The script is not minified, so the package is its own source; this is version 0.2.0 from the Kettu Marketplace's public API. With no commit to name, `snapshot` pins it: one line a file, "SHA-256, two spaces, path", sorted by path, and the SHA-256 of that.

# Changes

- None to the plugin itself. It is in `HELD` in `scripts/pack.mjs`, with what it waits for. Where Kettu means the client, the name changes when it opens.
- Left out: the author's tests and development files, `.kettu/listing.json`, and three pictures of Kettu with the part of the READMEs that shows them.

# Review

All of the code (`sh.kettu/main.js`) was read.

- Network: `network.custom` only. It connects to the CLIProxyAPI server the user saves and nothing else, over HTTPS or HTTP as the address says. Through that server's management API it asks chatgpt.com, api.anthropic.com and cloudcode-pa.googleapis.com how much of each account's plan is used. The server adds the accounts' tokens; the plugin never sees them.
- What it sends: account and project ids, and for ChatGPT a User-Agent that names OpenAI's terminal client unless the user sets another.
- Credentials: it reads only the management key the user gives it, and sends it only to that server, in a request header.
- What it keeps: account names, which can be email addresses, and their last usage, in the plugin's own storage on the computer.
- Permissions besides the network: `providers.read` finds the model provider with the same address, and `sessions.summary` the agent and model of the session in front. Neither is sent.
- Running code: no `eval`, `Function` or code fetched from elsewhere. It runs no commands and touches no files.
