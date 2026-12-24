# Kettu Bot Avatar Pack Specification (`format: 1`)

> English · [简体中文](./SPEC.zh-CN.md)

This document defines the official specification for **Kettu Bot Avatar Packs** (`kind: "avatar-pack"`), pure static Tier 1 visual asset packages installable from the Kettu Marketplace, a GitHub repository, a local folder, or a `.zip` archive.

## 1. Design Philosophy

- **Zero-script, Tier 1 safe**: Avatar packs contain only `avatars.json`, optional docs (`README.md`, `LICENSE`), and static image assets (`.svg`, `.webp`, `.png`). No JavaScript, SMIL (`<animate>`), or remote URLs are allowed.
- **Two-tier progressive resident motion**: Kettu animates Bot avatars continuously at **32 px and above** (including sidebar Bot rows, Bot headers, and cards), while keeping **24 px and below** stationary and automatically pausing on window blur, page hidden, offscreen scroll, or reduced motion:
  1. **Static 5-state tier (zero friction)**: Ship 1–5 static state images (`idle`, `working`, `needs`, `paused`, `done`). Kettu automatically wraps them in smooth client-side spring breathing, active pulse, hop, and state-transition motion.
  2. **Declarative `rig` tier (optional, zero script)**: Add a pure-JSON `rig` field per character in `avatars.json` (plus optional transparent PNG/WebP/SVG sprite layers in `assets/`) to enable 60fps articulated bone, morphing eye/mouth, visor, and spring-prop motion while keeping static `states` as seamless fallbacks for older clients and tiny `≤ 24 px` badges.
- **Multi-pack stacking & safe removal**: Users can install multiple packs at once and mix characters across Bots. When a character is applied to a Bot, Kettu copies the character's 1–5 state images (plus a self-contained `avatar-rig.json` and any referenced sprite layers) into the Bot's own directory so removing a pack never breaks existing Bots.

## 2. Package Directory Structure

```text
my-avatar-pack/
├── avatars.json          # Required: pack manifest (format: 1)
├── README.md             # Optional: pack overview shown on Marketplace
├── LICENSE               # Optional: permissive license text (recommended)
└── assets/               # Required: all image assets live under assets/
    ├── hero-idle.svg
    ├── hero-working.svg
    ├── hero-needs.svg
    ├── hero-paused.svg
    └── hero-done.svg
```

Only top-level `avatars.json`, optional `README.md`, `LICENSE` / `LICENSE.txt`, and files under `assets/` are permitted. Symbolic links, absolute paths, and `..` traversal are rejected.

## 3. Manifest Schema (`avatars.json`)

```json
{
  "format": 1,
  "id": "my-pack",
  "version": "1.0.0",
  "name": "My Pack",
  "description": "One-line summary shown in Marketplace cards.",
  "locales": {
    "zh-CN": {
      "name": "我的头像包",
      "description": "展示在市场卡片上的一句话简介。"
    }
  },
  "license": "MIT",
  "avatars": [
    {
      "id": "hero",
      "name": { "en": "Hero", "zh-CN": "主角" },
      "mode": "tinted",
      "defaultPalette": "indigo",
      "states": {
        "idle": "assets/hero-idle.svg",
        "working": "assets/hero-working.svg",
        "needs": "assets/hero-needs.svg",
        "paused": "assets/hero-paused.svg",
        "done": "assets/hero-done.svg"
      }
    }
  ]
}
```

### Top-Level Fields

| Field | Required | Rules |
| --- | --- | --- |
| `format` | Yes | Must be `1`. |
| `id` | Yes | `^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$` (2–48 lowercase ASCII letters, digits, hyphens). Must match the pack folder name inside this repository. |
| `version` | Yes | SemVer string (e.g. `1.0.0`), matching the published Marketplace version. |
| `name` | Yes | Single-line string (≤ 80 chars) or locale map `{ "en": "...", "zh-CN": "..." }`. |
| `description` | Recommended | Single-line string (≤ 120 chars) or locale map. |
| `locales` | Optional | Map of BCP-47 locale codes (e.g. `"zh-CN"`) to `{ "name"?: string, "description"?: string }`. |
| `license` | Recommended | SPDX identifier (e.g. `MIT`, `Apache-2.0`, `CC0-1.0`, `CC-BY-4.0`). |
| `avatars` | Yes | Array of **1 to 24** character objects. The first 4 characters appear as the Marketplace Discover card preview strip. |

### Character Fields (`avatars[]`)

| Field | Required | Rules |
| --- | --- | --- |
| `id` | Yes | Unique within the pack. `^[a-z0-9](?:[a-z0-9_-]{0,46}[a-z0-9])?$`. |
| `name` | Yes | Single-line string (≤ 48 chars) or locale map `{ "en": "...", "zh-CN": "..." }`. |
| `mode` | Yes | `"tinted"` or `"fullBleed"` (see Section 5). |
| `defaultPalette` | Optional | Only for `"tinted"` mode. One of: `fox`, `slate`, `sage`, `indigo`, `amber`, `rose`, `cyan`, `plum`. |
| `states` | Yes | Object mapping state names to relative paths under `assets/`. `idle` is **required**; `working`, `needs`, `paused`, and `done` are optional. |
| `rig` | Optional | Pure-JSON zero-script declarative motion rig (`v: 1`, ≤ 28 KB per character) describing articulated `body` / `parts` pivots, continuous morphing `face` (`pill-morph`, `felt-morph`, `dual-arc`, `pixel-face`), and spring-popping `accents`. Any `sprite` shapes reference validated square PNG/WebP/SVG files under `assets/`. |

## 4. The 5 Bot States & Visual Guidelines

| State | Required | When Kettu Shows It | Fallback if Omitted | Recommended Static Visual Cue |
| --- | --- | --- | --- | --- |
| `idle` | **Yes** | Resting, picker thumbnail, fallback for older clients | — | Calm centered pose, clear silhouette, welcoming eyes |
| `working` | Recommended | Bot is actively running one or more tasks | Falls back to `idle` + native indicator | Active posture (wings spread, leaning in, focused eyes) + subtle top-right motion/thinking cue |
| `needs` | Recommended | Waiting on user approval or answer | Falls back to `idle` + native orange mark | Alert wide eyes, tilted/raised head or ears + crisp top-right attention accent |
| `paused` | Recommended | Bot is paused | Falls back to `idle` + grayscale + `z` mark | Relaxed/curled sleeping pose + closed eyes + subtle `z` (Kettu also applies grayscale on paused tiles) |
| `done` | Recommended | Brief celebratory state right after work finishes | Falls back to `idle` + green check mark | Joyful pose + happy curved eyes or wink + subtle sparkle/check accent |

### Safe-Zone & Legibility Rules

- **Squircle mask**: Kettu renders Bot avatars in a square tile with a **26% corner radius** (`border-radius: 26%`). Keep important facial features within the inner **12%–88%** safe area.
- **Top-left native mark clearance**: At **28 px and above** (outside the sidebar), Kettu overlays a compact native status mark in the **top-left corner (`7.5%–26.5%`)** so high-priority signals like approval requests are never obscured. Place any custom pack state accents (thinking dots, notify dot, `z`, sparkle) in the **top-right corner** instead.
- **3-scale readability test**: Always check every state at **56 px** (Bot profile header), **36–38 px** (stationary sidebar Bot row), and **22–24 px** (compact thread/list badge), on both Light and Dark surfaces.

## 5. Backdrop Modes (`tinted` vs `fullBleed`)

### `tinted` (Transparent Subject + Kettu 8-Palette Tile)

Use `tinted` when your artwork has a **transparent background** and sits cleanly on top of Kettu's 8 built-in Bot avatar palettes in both Light and Dark themes. Reference tile background tokens:

| Palette | Light Tile (`bg`) | Dark Tile (`bg`) | Signature Paper (`paper`) |
| --- | --- | --- | --- |
| `fox` | `#fff0e8` | `#362219` | `#fa5615` |
| `slate` | `#eff1f5` | `#252a32` | `#5d6e84` |
| `sage` | `#eaf4ee` | `#1c2e24` | `#2e9e64` |
| `indigo` | `#eef0ff` | `#22253a` | `#4f5be6` |
| `amber` | `#fdf5e4` | `#312819` | `#f2a516` |
| `rose` | `#fdeef2` | `#361f27` | `#e8457a` |
| `cyan` | `#e8f5f8` | `#192d33` | `#169cb8` |
| `plum` | `#f5effa` | `#2c2136` | `#9455d0` |

> Tip: For dark-line or dark-body illustrations in `tinted` mode, include a subtle paper fill or soft outer contrast halo so silhouettes remain crisp on dark tiles (`#192d33`–`#362219`). See [`packs/origami`](./packs/origami) and [`packs/linecraft`](./packs/linecraft) for reference.

### `fullBleed` (Self-Contained Square Canvas)

Use `fullBleed` when each image supplies its own complete background (pastel studio backdrop, gradient scene, pixel canvas, or textured plush card). Kettu fills the squircle tile edge-to-edge without applying a palette tint. See [`packs/pop-blobs`](./packs/pop-blobs), [`packs/plush-blobs`](./packs/plush-blobs), [`packs/pixel-bots`](./packs/pixel-bots), and [`packs/clay-buddies`](./packs/clay-buddies) for reference.

## 6. Hard Limits, Formats & Security Boundaries

| Constraint | Limit |
| --- | --- |
| Characters per pack | **1 – 24** |
| Total files per pack | **≤ 150** |
| Total pack size | **≤ 5 MiB** |
| `avatars.json` size | **≤ 128 KB** |
| Single image file size | **≤ 128 KB** |
| Allowed image formats | `.svg`, `.webp`, `.png` |
| Raster image dimensions (`.png` / `.webp`) | **Square (`width === height`), 128–1024 px** (recommended: **256×256 px**) |

### SVG Static Sanitization

Every `.svg` file is statically verified on both local install and Marketplace publish and **must not** contain:
- `<!DOCTYPE>` or `<!ENTITY>` declarations
- `<script>`, `<foreignObject>`, `<iframe>`, `<object>`, `<embed>`, `<audio>`, `<video>`, `<animate>`, `<set>`
- Inline event handlers (`onload=`, `onclick=`, etc.)
- `javascript:` or `vbscript:` URIs
- External network/file URLs in `href`, `xlink:href`, or `url(...)` (only local `#id` references and standard W3C SVG/XLink `xmlns` declarations are permitted)

### Brand & Licensing Policy

- **No Agent vendor logos**: Do not use AI model or CLI vendor trademarks/logos as Bot avatars; Bot identity stays distinct from execution agent identity.
- **Permissive, original licensing**: Artwork must be your own original work or properly attributed under a commercial-friendly permissive license (e.g., `MIT`, `Apache-2.0`, `CC0-1.0`, `CC-BY-4.0`). Noncommercial-only licenses or unlicensed third-party artwork cannot be accepted.

## 7. Local Validation

Validate any pack locally with Node.js 20+:

```bash
node scripts/validate.mjs path/to/your-pack
```

The validator checks manifest schema, ID formats, file/byte budgets, square PNG/WebP headers, and SVG static sanitization rules matching Kettu's own client and Marketplace checks.
