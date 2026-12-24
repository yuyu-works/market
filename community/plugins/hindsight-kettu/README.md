<div align="center">

<img src="./assets/icon.png" alt="hindsight-kettu icon" width="112" height="112" />

# hindsight-kettu

**Pluggable semantic & graph long-term memory backend, reflection tool, and Constellation Atlas studio for [Kettu](https://www.kettu.sh), powered by [Hindsight](https://github.com/hindsightai/hindsight).**

[![License: MIT](https://img.shields.io/badge/License-MIT-6366f1.svg)](./LICENSE)
[![Kettu Plugin](https://img.shields.io/badge/Kettu-Plugin%20API%20v1-8b5cf6.svg)](https://www.kettu.sh/docs/plugins/)
[![Hindsight](https://img.shields.io/badge/Backend-Hindsight%20Cloud%20%26%20Self--Hosted-ec4899.svg)](https://github.com/hindsightai/hindsight)
[![Runtime: mise](https://img.shields.io/badge/Toolchain-mise%20%7C%20Node%2024-0ea5e9.svg)](./mise.toml)

English | [简体中文](./README.zh-CN.md)

</div>

---

## Highlights

- **Full Kettu Memory Backend (`memoryBackend`)** — Implements all 7 Kettu `memory.*` hooks (`getStatus`, `getSessionContext`, `list`, `get`, `create`, `update`, `delete`) across `global`, `project`, and `bot` layers.
- **Cloud & Self-Hosted Ready** — Works with [Hindsight Cloud](https://api.hindsight.ai) and self-hosted Hindsight servers (including reverse-proxy sub-paths like `/serve` and automatic `/mcp` URL normalization).
- **Cross-Agent Memory Interoperability** — Native untagged global memories, dual-tagged project memories (`project:<projectKey>` + `project:<projectName>`), and customizable `botTagMap` aliases so Kettu seamlessly shares memory with Claude Code, Codex, Hermes, Grok, and other Hindsight clients.
- **Agent Reflection Tool (`hindsight_kettu__reflect`)** — Lets Kettu agents invoke Hindsight's `/reflect` synthesis endpoint with configurable depth (`low` / `mid` / `high`), bank override, tags filter, and grounded supporting evidence.
- **Hindsight Atlas (`sidebar.page` Custom View)** — Built-in interactive studio right inside Kettu:
  - **Memory & Entity Constellation**: Interactive HTML5 Canvas star-map with fact-type filtering (`Facts`, `Experiences`, `Observations`, `All`), Archimedean cluster nebulae, hover signal beads, zoom/pan, and a node detail inspector.
  - **Mental Models Studio**: Browse, create, edit, refresh, and delete Hindsight Mental Models with Markdown rendering and live staleness indicators.
  - **Reflect Studio**: Run multi-memory synthesis queries and inspect both `mental_models` and `memories` evidence.
  - Includes a declarative `overview` fallback view for clients without custom view rendering.
- **Safe QuickJS Sandbox & Streaming Transport** — Zero external runtime dependencies, pure-JS streaming reads via `network.open` for >256 KB graph payloads, read-only protection on derived `observation` units, and soft invalidation (`state: "invalidated"`) on delete.

---

## Architecture

```mermaid
flowchart LR
    Kettu["Kettu Core & Agents"] -->|memory.* hooks & tools| Sandbox["hindsight-kettu\n(QuickJS Wasm Sandbox)"]
    Atlas["Hindsight Atlas UI\n(Constellation / Mental Models / Reflect)"] <-->|ui.postMessage| Sandbox
    Sandbox -->|network.fetch / network.open\nBearer Keychain Auth| Hindsight["Hindsight Server\n(Cloud or Self-Hosted REST API)"]
    Hindsight --> Graph["Memory & Entity Graph"]
    Hindsight --> MM["Mental Models & Observations"]
    Hindsight --> Recall["Multi-path Recall & Reflect"]
```

---

## Cross-Agent Scope & Tag Strategy

By default (`bankStrategy = single_bank_tagged`), `hindsight-kettu` shares one primary Hindsight bank (e.g. `default`) across all your AI tools while keeping Kettu's three memory layers cleanly scoped and interoperable:

| Kettu Layer | Written `tags` | Query / Recall Match | Interoperability Behavior |
| --- | --- | --- | --- |
| **Global (`global`)** | *(none / untagged)* | Untagged & legacy global (excludes `project:*`, `bot:*`, and mapped bot tags) | Matches Hindsight's native `untagged = global` convention — external agents querying with `tags_match: "any"` automatically inherit Kettu global memories. |
| **Project (`project`)** | `project:<projectKey>`, `project:<projectName>` | `tags_match: "any_strict"` on both tags | Bidirectional: external agents can read/write via `project:<projectName>` while Kettu remains portable without exposing local filesystem paths. |
| **Bot (`bot`)** | `bot:<botId>`, `bot:<botName>`, + `botTagMap` aliases | `tags_match: "any_strict"` on all tags | Bidirectional: share a Kettu Bot's memory with external bots (e.g. `Assistant=hermes\|grok:ops`). |

Prefer full physical isolation (including separate graphs and mental models)? Switch **Bank isolation strategy** to `per_scope_bank` to route each project and bot to its own bank via `bankIdTemplate` (default `kettu-{layer}-{scope}`).

---

## Installation

### Option 1: Kettu Marketplace (Recommended)

1. Open **Kettu → Marketplace** and search for **`hindsight-kettu`**.
2. Click **Install** and approve its minimal permissions (`network.custom`, `tools`).
3. Configure your **Hindsight Endpoint URL** (and **API Key** if required) on the plugin settings page, then click **Test connection**.
4. Go to **Settings → Memory** and choose **Hindsight** for your preferred layers (`Global`, `Project`, `Bot`).

### Option 2: Install from GitHub or Local Folder

Install directly in Kettu from this repository URL (`https://github.com/LastNever/hindsight-kettu`) or clone locally and load the folder in Kettu.

---

## Configuration

| Setting | Default | Description |
| --- | --- | --- |
| `endpoint` | `https://api.hindsight.ai` | Hindsight Cloud or self-hosted server root URL (sub-paths supported; trailing `/mcp` is normalized automatically). |
| `apiKey` | *(optional for self-hosted)* | Bearer token stored encrypted in your OS keychain via Kettu `secret` storage. Required for Hindsight Cloud. |
| `bankStrategy` | `single_bank_tagged` | `single_bank_tagged` (shared bank + scope tags) or `per_scope_bank` (isolated bank per project/bot). |
| `bankId` | `default` | Primary Hindsight `bank_id` used in single-bank mode and for the global layer. |
| `bankIdTemplate` | `kettu-{layer}-{scope}` | Derived bank naming template when `bankStrategy = per_scope_bank`. |
| `botTagMap` | `""` | Optional comma/newline rules mapping Kettu bot name or ID to external tags (e.g. `Assistant=hermes\|grok:ops`). |
| `recallBudget` | `mid` | Multi-path retrieval depth: `low`, `mid`, or `high`. |
| `recallTypes` | `all` | `all`, `observation` (consolidated insights only), or `world,experience` (raw facts only). |
| `contextLimit` | `20` | Maximum recent memories injected into new session starting context (`10` / `20` / `30` / `50`). |
| `recallMinScore` | `0.2` | Minimum semantic recall score threshold (`0`–`1`; set `0` to disable). |

---

## Permissions & Privacy

- **`network.custom`**: Requests are sent **only** to the Hindsight origin explicitly configured in `endpoint`. Zero telemetry, zero analytics, zero third-party calls.
- **`tools`**: Exposes the `hindsight_kettu__reflect` tool to Kettu agents.
- **Keychain Secrets**: Your API key is stored via Kettu's encrypted `secret` setting and redacted from all error messages.
- **No Local Paths**: Project scopes strictly validate portable `projectKey` identifiers and reject local filesystem paths.

---

## Development

This repository uses [mise](https://mise.jdx.dev) for toolchain management.

```bash
# Trust and install Node 24 via mise
mise trust
mise install

# Run syntax check and unit tests
node --check sh.kettu/main.js
node --check sh.kettu/ui/app.js
mise run test
```

> **Note**: `@kettuai/plugin-api` (types and test harness in `node_modules/`) is generated locally by Kettu (`create_plugin`) for the installed Kettu version.

---

## License

[MIT](./LICENSE) © 2026 LastNever
