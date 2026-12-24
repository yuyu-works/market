# CLIProxyAPI Usage Display

Read real-time **Codex**, **Claude**, and **Gemini CLI** account quotas directly from your self-hosted **CLIProxyAPI (CPA)** server inside Kettu. Aggregate multiple accounts per channel (**Average**, **Sum**, or **Single**) and surface them natively in Kettu's **Plan Ring**, **Composer quota bar & wave cards**, and **Usage page**.

No CPAMP server or separate desktop helper is required—everything runs inside Kettu's sandbox directly against your CPA management endpoints.

---

## Supported Channels

- **Codex** (`codex`): 5-hour (`five_hour`) and weekly (`seven_day`) quotas plus plan tier.
- **Claude** (`claude` / `anthropic`): 5-hour, weekly, and per-model weekly windows (e.g. Sonnet / Opus).
- **Gemini CLI** (`gemini` / `gemini-cli`): per-model quota buckets (e.g. `gemini-2.5-pro`, `gemini-2.5-flash`) with reset countdowns (requires `project_id` in CPA).
- **Zero clutter**: Only channels present in your CPA server are shown.

---

## Features

- **Per-channel aggregation**: Switch between **Average**, **Sum**, and **Single account** modes with earliest reset countdowns.
- **Smart filtering**: Automatically skips disabled accounts, expired cached windows, and `Free` / unsubscribed accounts so averages stay accurate.
- **Interactive account checkboxes**: Select or deselect accounts per channel directly on the plugin page; excluded accounts are not polled.
- **Unambiguous multi-channel routing**: Auto-links your same-origin `CLIProxyAPI` model provider in Kettu and scopes each channel by model family, so switching between GPT/Codex, Claude, and Gemini models under one `CLIProxyAPI` provider automatically displays the matching channel's quota.
- **Rate-limit & ban protection**: Backs off 5 minutes per account on upstream HTTP 429 and cools down 5 minutes on CPA HTTP 401/403 to prevent IP bans.

---

## Setup Guide

### Step 1: Connect to CPA
1. Open **Marketplace → Installed → Plugins → CLIProxyAPI Usage Display** in Kettu.
2. Under **CPA Connection**, fill in:
   - **CPA server URL** including scheme and port (e.g. `http://127.0.0.1:8317` or `https://cpa.example.com`).
   - **CPA management key** from `remote-management.secret-key` in CPA's `config.yaml` (not an `sk-...` model API key).
3. Save your settings. Status turns **Connected**, and any same-origin `CLIProxyAPI` provider configured in Kettu is linked automatically.

### Step 2: Pick Accounts Per Channel
1. In **Select accounts** at the top of the plugin page, review the discovered Codex, Claude, and Gemini accounts with their live remaining percentages.
2. Uncheck idle, unsubscribed, or unauthorized accounts and click **Save selection**.

### Step 3: Enable the Bottom-Left Plan Ring (One-Time)
1. Open Kettu's **Usage** page (pie chart icon in the left rail).
2. Find **CLIProxyAPI Usage Display** and toggle **Include in ring** on once.
3. Return to any session routed through `CLIProxyAPI` to see live quotas in both the bottom-left Plan Ring and the composer footer.

---

## Settings Reference

| Section | Setting | Description |
| --- | --- | --- |
| **CPA Connection** | CPA server URL / Management key / Refresh interval | Connects directly to CPA management endpoints (60s, 120s recommended, 5m, 10m) |
| **Aggregation Rules** | Aggregation mode | **Average** (default), **Sum**, or **Single account**, computed per channel |
| **Aggregation Rules** | Auto-exclude Free / Ignore expired cache | Skips unsubscribed accounts and stale windows past their reset time |
| **Display** | Plan Ring & Usage cards | **Summary cards only** or **Summary + per-account cards** |
| **Display** | Composer bottom bar | **Auto** (hides when native quota is shown), **Always show in matching sessions**, or **Off**, with Compact / Full styles |
| **Display** | Advanced: Codex User-Agent | Optional custom client header for Codex usage requests |

---

## Privacy & Permissions

Runs in Kettu's QuickJS Wasm sandbox with no filesystem, shell, or conversation-content access:

- **`network.custom`**: Strictly locked to your configured CPA origin with `redirect: 'manual'`. Management key is stored encrypted in the OS keychain and redacted from errors.
- **`providers.read`**: Reads sanitized provider summaries (name and endpoint URLs, never API keys) to auto-link your same-origin `CLIProxyAPI` provider.
- **`sessions.summary`**: Reads only active session agent and model ID to match the right channel and avoid duplicate status bars.
