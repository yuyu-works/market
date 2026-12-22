<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/lockup-horizontal-dark.svg">
    <img src="./assets/lockup-horizontal.svg" alt="Kettu" width="280">
  </picture>
  <br>
  Themes
</h1>

<p>
  <a href="#themes"><img src="https://img.shields.io/badge/themes-7%20curated-fa5615?style=flat-square&labelColor=3f3f46" alt="7 curated themes"></a>
  <a href="https://github.com/KettuAI/themes/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/KettuAI/themes/ci.yml?branch=main&label=CI&style=flat-square&labelColor=3f3f46" alt="CI status"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/KettuAI/themes?style=flat-square&labelColor=3f3f46&color=71717a" alt="MIT License"></a>
</p>

<h3>Curated color palettes for your Kettu workbench.</h3>

<p>
  Official color themes for <b>Kettu</b> — install in one click from<br>
  <b>Settings › Appearance › Browse themes</b>, with matched Shiki syntax themes.
</p>

<p>
  <a href="#themes"><b>Browse Themes</b></a> ·
  <a href="#making-a-theme">Make a Theme</a> ·
  <a href="https://github.com/KettuAI/Kettu">Desktop App</a> ·
  <a href="https://www.kettu.sh">Website</a> ·
  <a href="https://www.kettu.sh/docs/">Docs</a> ·
  <a href="https://kettu.sh/discord">Discord</a> ·
  <a href="https://t.me/KettuAI">Telegram</a> ·
  <a href="https://www.kettu.sh/community/">Community</a> ·
  <a href="./README.md">简体中文</a>
</p>

</div>

Color themes for [Kettu](https://github.com/KettuAI/Kettu). Kettu lists every theme here under **Settings › Appearance › Browse themes** and installs it in one click; any theme JSON file can also be loaded via **Install from file…**.

<a id="themes"></a>

## Themes

| Theme                                  | Variants        | Options                                           | Author                                                           | License |
| :------------------------------------- | :-------------- | :------------------------------------------------ | :--------------------------------------------------------------- | :------ |
| [Catppuccin](themes/catppuccin.json)   | Latte and Mocha | Dark flavor (Mocha / Macchiato / Frappé), Accent  | [Catppuccin](https://github.com/catppuccin/catppuccin)           | MIT     |
| [Gruvbox](themes/gruvbox.json)         | Light and dark  | Contrast (Soft / Medium / Hard), Accent           | [Pavel Pertsev](https://github.com/morhetz/gruvbox)              | MIT     |
| [Nord](themes/nord.json)               | Light and dark  | Accent (Frost / Glacier / Aurora / Amber), Deep Polar Night | [Arctic Ice Studio](https://github.com/nordtheme/nord) | MIT     |
| [Paper](themes/paper.json)             | Light and dark  | Paper tone, Ink accent, Generous line height      | [Kettu](https://github.com/KettuAI/Kettu)                        | MIT     |
| [Rosé Pine](themes/rose-pine.json)     | Dawn and Main   | Dark variant (Main / Moon), Accent                | [Rosé Pine](https://github.com/rose-pine/rose-pine-theme)        | MIT     |
| [Solarized](themes/solarized.json)     | Light and dark  | Higher text contrast, Accent                      | [Ethan Schoonover](https://github.com/altercation/solarized)     | MIT     |
| [Tokyo Night](themes/tokyo-night.json) | Light and Night | Dark variant (Night / Storm), Neon accent         | [enkia](https://github.com/tokyo-night/tokyo-night-vscode-theme) | MIT     |

Paper is Kettu's former built-in look: warm paper tones with Source Serif 4 for prose and headings and Inter for the interface. The others each preserve their palette's published colors. Where a token is too faint for text on its own surfaces (under 4.5:1 contrast), the theme uses a lighter or darker shade of the same hue for text. Solarized keeps its original body text tone by default (so Kettu marks its tile with a contrast warning) and provides a **Higher text contrast** toggle to reach WCAG AA contrast while keeping Solarized hues.

<a id="making-a-theme"></a>

## Making a Theme

1. In Kettu, open **Settings › Appearance** and choose **Export…** from a theme's menu. The exported file sets every color token Kettu uses.
2. Update `name`, `author`, `version`, `license`, `source`, and the colors of both variants. Each variant's `code` field names a [Shiki theme](https://shiki.style/themes) for syntax highlighting.
3. Test locally with **Install from file…**. Any text color below 4.5:1 contrast is flagged on the theme's tile.
4. Save it as `theme.json` in a GitHub repository of your own.
5. Publish it from your own GitHub repository: in Kettu, open **Marketplace › Publish**, choose **GitHub repo** and enter the address. This repository does not take new themes or outside pull requests; see [Contributing](./CONTRIBUTING.md).

A theme you publish must carry a license permitting use and redistribution and credit the palette's author in `author` and `source`. Bump `version` when updating it so Kettu offers the update to installed users.

## Theme Format

```json
{
  "kettuTheme": 2,
  "name": "Nord",
  "author": "Arctic Ice Studio",
  "version": "1.1.0",
  "license": "MIT",
  "source": "https://github.com/nordtheme/nord",
  "description": "Arctic, north-bluish color palette with Snow Storm light and Polar Night dark.",
  "options": [
    {
      "id": "deep-night",
      "type": "toggle",
      "label": { "en": "Deep Polar Night", "zh-CN": "更深的极夜背景" },
      "default": false,
      "whenTrue": { "dark": { "colors": { "bg-app": "#242933" } } }
    }
  ],
  "light": {
    "code": "github-light-default",
    "colors": { "bg-app": "#eceff4" }
  },
  "dark": { "code": "nord", "colors": { "bg-app": "#2e3440" } }
}
```

- Supports `kettuTheme: 1` (plain colors & fonts) and `kettuTheme: 2` (adds optional `description`, value `tokens`, and declarative `options`).
- `options` (up to 8 per theme) may declare `choice` (with optional `swatch`), `toggle`, or `range` controls that Kettu renders on the theme's page in **Marketplace › Installed › Themes**.
- Any color token omitted from a variant falls back to Kettu's default.
- `fonts` (shared by both variants) may set `ui`, `prose`, `heading` (format 2), and `code` to `system`, `inter`, `source-serif-4`, or `jetbrains-mono` (`code` allows `system` or `jetbrains-mono`).
- Colors must use hex, `rgb()`, `hsl()`, `oklch()`, `oklab()`, or `transparent` (no `var()` or named CSS colors).
- Maximum file size is 256 KB.

`index.json` records each theme's id, metadata, file path, SHA-256 digest, and preview swatch colors; Kettu verifies the SHA-256 digest before installing.

## Open-Source Ecosystem

| Repository                                                      | Description                                                                                    |
| :-------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| [**KettuAI/Kettu**](https://github.com/KettuAI/Kettu)           | Desktop workbench (macOS, Windows, Linux), headless daemon, and web client                     |
| [**KettuAI/ios**](https://github.com/KettuAI/ios)               | Native SwiftUI app for iPhone and iPad (iOS 18+)                                               |
| [**KettuAI/android**](https://github.com/KettuAI/android)       | Native Kotlin & Jetpack Compose app for Android (Android 8.0+)                                 |
| [**KettuAI/relay**](https://github.com/KettuAI/relay)           | Lightweight Go self-hosted relay server (`kettu-relay`) for end-to-end encrypted remote access |
| [**KettuAI/plugins**](https://github.com/KettuAI/plugins)       | Official sandboxed plugins published to the Kettu Marketplace (`@kettu-labs`)                  |
| [**KettuAI/workflows**](https://github.com/KettuAI/workflows)   | Official multi-agent workflow definitions for the Kettu Marketplace                            |
| [**KettuAI/themes**](https://github.com/KettuAI/themes)         | Community and official color themes catalog — _this repository_                                |

## Community & Contributing

- **Issues**: Report a problem or suggest an idea in an [issue](https://github.com/KettuAI/themes/issues/new), in any language. This repository does not take outside pull requests; see [Contributing](./CONTRIBUTING.md).
- **Community**: Join [Discord (`kettu.sh/discord`)](https://kettu.sh/discord), the [Telegram group (`@KettuAI`)](https://t.me/KettuAI), or get the latest WeChat group QR code at [kettu.sh/community](https://www.kettu.sh/community/).

## License

The files in this repository are licensed under the [MIT License](./LICENSE). Each color palette remains the work of its respective authors under its own license; see [NOTICE.md](./NOTICE.md).
