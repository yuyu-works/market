# Dynamic Island (`sh.kettu.dynamic-island`)

Official Tier 3 native macOS plugin for Yuyu Code. Renders a native Swift HUD anchored to the macOS
notch, the floating MacBook Pro pill cutout, or the top center of an external monitor's menu bar,
and talks to Yuyu Code's main process over stdio JSON Lines (`ISLAND_PROTOCOL = 4`).

With several displays, the island stays on the built-in display with a cutout whenever that display is
on. With the lid closed, or on a Mac without such a display, it follows the active screen.

Dynamic Island is versioned, signed, notarized, and released
independently from Yuyu Code's main desktop releases (`tag: dynamic-island-v<version>`). Yuyu Code checks
for compatible updates via the signed channel manifest (`minProtocolVersion <= hostProtocol <= maxProtocolVersion`).

## Requests and long commands

The helper's `ready` lists what it can do beyond the protocol in `features`. With `wholeText`,
Yuyu Code sends a request's whole text with a `whole` token. The card grows to show it, or opens it
to scroll through, and an option that allows the request works, and sends the token back as `seen`,
only once all of the text was on screen. Without it on either side, a request is drawn from the few
lines Yuyu Code sends, and Yuyu Code offers to allow only what fits them.

## Build & Test (Standalone, macOS)

No Electron, React, or Yuyu Code main-repo checkout is required — only Node.js and Xcode / Command Line Tools:

```sh
# Run Swift unit tests (cutout detection, layout, animations, protocol)
node dynamic-island/test.mjs

# Build for this Mac's architecture (local development)
node dynamic-island/build.mjs dynamic-island/out

# Build universal (arm64 + x86_64) release binary
node dynamic-island/build.mjs dynamic-island/out --universal --name yuyu-island-darwin-universal
```

## Local Development with Yuyu Code

Point `KETTU_ISLAND_BIN` at the development build when starting the desktop client.

Development debug flags via `KETTU_ISLAND_DEBUG` (comma-separated):

- `log`: log every row and request after each message
- `pill`: preview the floating pill cutout on any display (including `.rest` hover/click wake-up)
- `notch`: pin the island to a display with a physical cutout
- `floating`: draw as on a screen without a cutout
- `expand`: emit `expanded` after the first view
- `answer=<style>`: auto-answer each new request with the first option matching `<style>`
- `drive`: accept `debug` messages on stdin (`expand`, `click`, `collapse`, `answer`, `whole`, `scroll`)

Example:

```sh
KETTU_ISLAND_BIN="$PWD/../native-plugins/dynamic-island/out/yuyu-island" KETTU_ISLAND_DEBUG=pill,log pnpm dev
```

## Syncing Agent Icons & Theme Tokens from Yuyu Code

Static dark-theme tokens and pre-rendered agent marks live under `dynamic-island/assets/`. When Yuyu Code
adds new agent marks or updates dark theme colors, refresh the snapshot from the desktop repository:

```sh
cd ../yuyu-code
node tools/build/export-island-assets.mjs ../native-plugins/dynamic-island/assets
```

## License

[AGPL-3.0](./LICENSE) (native macOS Swift helper `yuyu-island` is licensed under `AGPL-3.0`).
