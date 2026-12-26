# The Marketplace data package

`scripts/pack.mjs` packs this repository's sandboxed plugins, skills, workflows, themes and Bot avatar packs into a read-only data package, from which the account service answers Yuyu Code's Marketplace requests. This document describes the package's format and every endpoint the service has to implement. `scripts/lib/market-handler.mjs` is the reference implementation, and `scripts/check-server.mjs` checks a running service with the client's own code, see "Check an implementation".

## Make a package

You need:

- Node.js 24. The script loads the client's TypeScript sources with Node's type stripping, and starts itself again with `--experimental-transform-types`.
- A checkout of the client, `yuyu-works/yuyu-code`, with the [plugin review verifier](plugin-review-v1.md) and its dependencies installed (`pnpm install`). It defaults to `$YUYU_CODE_DIR`, else `../yuyu-code` beside this repository; `--client <folder>` names another.

```sh
node scripts/pack.mjs           # writes dist/marketplace/, dist/marketplace.tar, dist/marketplace.tar.sha256
node scripts/pack.mjs --lock    # updates marketplace.lock.json after items changed
```

`--out <folder>` replaces `dist/`. The script does this, in order:

1. Copies the files git tracks, or would track, to a temporary folder, and stops on a symbolic link. It does not pack while `plugins/`, `skills/`, `workflows/`, `themes/`, `avatar-packs/`, `community/`, `locales/`, `previews/`, `scripts/` or the lock file have uncommitted changes. `--allow-dirty` skips that check and records `dirty: true` in the manifest; such a package cannot be made again from a commit and should not go live.
2. Finds the items. `plugins/<name>/` with a `plugin.json` is a sandboxed plugin (`agent-plugin`); one with a `native-plugin.json` is a native plugin and is not packed. `skills/<name>/` with a `SKILL.md` is a skill (`skill`). `workflows/<name>/` with a `workflow.yaml` is a workflow (`workflow`). `themes/themes/<name>.json` is a theme (`theme`), put in a folder of its own as `theme.json`, which is the package the client makes when it publishes a theme; `themes/packages/<name>/` is a theme package as it is. `avatar-packs/packs/<name>/` with an `avatars.json` is a Bot avatar pack (`avatar-pack`); nothing else under `avatar-packs/` is packed. `community/<kind>/<name>/` is a community item, with a `LICENSE` and a `SOURCE.md`. `SOURCE.md` is not packed; the author, license and source in it go in the listing, see "Community items" in the README. Plugins, skills, workflows and avatar packs keep their own `LICENSE` or get a copy of the one in `plugins/`, `skills/`, `workflows/` or `avatar-packs/`. A theme package may only hold `theme.json`, `theme.css` and `assets/`, so themes get none.
3. Checks each item with the client's publish check (`checkFolder` in `src/agent-host/marketplace/publish-check.ts`). The app version is the one in the client's `package.json`, against which a plugin's `extensions["sh.kettu"].kettu` range is checked; `--app-version <version>` packs for another.
4. Compares the items with `marketplace.lock.json`, see "The lock file".
5. Writes the package, then reads it back with the client's API client (`src/main/market-api.ts`) through the reference implementation. Every listing has to parse to exactly what was written. Every filter of the directory is paged to the end. Every file's size and SHA-256 have to match. Plugins are read with the plugin reader, skills with `skillInfo`, workflows with the workflow parser, themes with the theme validator and avatar packs with the avatar pack validator, and icons and the previews of avatar packs have to show. The agent host's Marketplace service (`src/agent-host/marketplace/community.ts`) also goes through the directory, the workflow catalog and every listing, signed out and through the read-only calls of `src/main/yuyu/market.ts`, and downloads and installs every plugin, skill, workflow and avatar pack. Skills and avatar packs go into a temporary folder, with the client's `MarketSkillsService` and `AvatarPackStore`, and are removed after the check; the user's own are not touched.
6. Packs `marketplace.tar` (POSIX ustar, not compressed) and writes its SHA-256.

Any problem stops the script with exit code 1 and one line for each, naming the item, the file and the reason (the client's own words for the publish check).

The same commit, client checkout and options give the same bytes every time: files and archive entries are sorted by path, every archive entry has the source commit's time and a fixed mode and owner, JSON keys are in a fixed order, and the current time is never written. It is not compressed because the zlib in Node is Chromium's, and builds can differ in what they write for the same input. Compress it in transit if you need to.

What is not packed:

- The native plugins `dynamic-island` and `remote-desktop`, which go through the signed native plugin channel.
- The items `HELD` names in `scripts/pack.mjs`, each with its reason. They do not have to pass the checks, so a plugin that uses what no released client has yet can wait there. The script prints them, and adds `This client takes it.` to one that passes the client's publish check.

### The lock file

`marketplace.lock.json` holds, by path in the repository, each item's listing id, the highest version locked, the digest of that version's files and when it was updated. `listings` has the items that are packed, `retired` those that were packed once and have since been removed or added to `HELD`. Entries look the same in both.

```json
{
  "format": 3,
  "listings": {
    "plugins/ntfy": {
      "id": "j24p5aivpk",
      "version": "1.1.2",
      "files": "<SHA-256 of this version's list of files>",
      "updatedAt": "2026-12-16T01:56:39Z",
      "plugin": {
        "handle": "yuyu-works",
        "slug": "ntfy",
        "official": true,
        "packageSha256": "<SHA-256 of the installed inventory>",
        "manifestSha256": "<SHA-256 of the normalized manifest>"
      }
    }
  },
  "retired": {}
}
```

- The lock's format is 3. The package's `formatVersion` remains 1. Use `--lock` to upgrade format 1 or 2. Keep the file and its history, and restore it from Git if it is lost.
- Only plugins have `plugin`. The packer uses the installing client's parser and [digest functions](plugin-review-v1.md) on the staged package, including any inherited license. It rejects duplicate manifest keys, changes of source and changes to either digest at the same version. The existing `files` digest still protects the original lock during migration.
- A listing id never changes once written: it is how the client knows what it installed. The id of a new item comes from its path: the first 50 bits of `sha256("yuyu-works/market:<path>")`, five bits a character from `abcdefghijklmnopqrstuvwxyz234567`. If an id in `listings` or `retired` is the same, `#1`, `#2` and so on is added to the path. Every computer gets the same id.
- `files` is the SHA-256 of the version's list of files, `{"files":[...]}`, serialized with a line end. The client looks at the version number for updates. File bytes are immutable. The signed review may change even when the file list stays the same.
- A normal pack only takes what `listings` has. After adding, removing or bringing back an item, or changing its files or version, run `--lock` first. Both modes check that no path or id is in both groups.
- A new item takes the version its `plugin.json`, `avatars.json` or theme file says. Skills, workflows and themes that say none start at `1.0.0` and get the next patch version when their files change. An item that says its version has to raise it first when its files change (see "Versions" in the README), or `--lock` stops. New items, and those whose version changed, get the time `--lock` ran as `updatedAt` (UTC, to the second).
- Removing an item or adding it to `HELD` and running `--lock` moves its entry to `retired`, and no listing or version file is written for it. When the same path comes back, `--lock` moves the entry back with the same id. With the same files it keeps its version and time; with other files it goes on from the highest version it had. A version cannot go down, and files cannot change under the same version. A path stays with its item: give a new item a new one.
- Put the lock file in the same pull request as the items. `YUYU_CODE_DIR=<client folder> node --test scripts/pack.test.mjs` tests removing and bringing back, in a temporary folder.

## Review and sign a plugin index

Packing is independent of review. The archive holds no approvals or keys. Review each version, including official releases, against the [client checklist](https://github.com/yuyu-works/yuyu-code/blob/4611cfe9463c16e6ddf68f385ac30997b4e2c3e0/docs/plugins.md#marketplace-review-trial). The publisher recomputes the package digest from actual files, reserves one increasing `indexVersion` and exports a complete snapshot of approved versions. Each entry includes `id`, `handle`, `slug`, `official`, `current`, `versions`, `version`, `packageSha256`, `status` and `manifest` (the original text of `plugin.json`). The snapshot is a JSON object with `indexVersion` and an array named `entries`.

Use two isolated jobs with the same trusted revision of this repository. Keep the snapshot, prepared file, ledger and signed result outside public logs and artifacts.

1. Prepare without secrets. Point `--client` at a clean checkout of the verifying client. The command replaces each raw manifest with `normalizedManifest` and `manifestSha256`. It verifies the source, version and digests against the lock for official releases and all repository IDs. Review the resulting file and record its SHA-256 independently.

   ```sh
   node scripts/prepare-plugin-index.mjs --client "$YUYU_CODE_DIR" --input snapshot.json --out prepared.json
   ```

2. Sign in a protected environment restricted to `main` with a dedicated Ed25519 key. Supply `MARKET_SIGNING_KEY_PEM` as an environment secret for this step only and pin `MARKET_PUBLIC_KEY` separately as the standard Base64 encoding of the 32 public bytes. Keep this key separate from native releases. Use a trusted runner without dependencies, client checkout or submission scripts.

   ```sh
   node scripts/sign-plugin-index.mjs --input prepared.json --sha256 "$REVIEWED_SHA256" --state "$LEDGER" --out signed.json
   ```

   All signers must share one persistent, protected ledger on a filesystem with atomic directory creation and rename. Initialize it **once**, before the first signature, with `{"indexVersion":0,"listings":{}}`. Never reset it between jobs, listings, withdrawals or key changes. The command locks it exclusively, checks the reviewed digest and key, then advances the ledger before writing any signatures. A failed export may consume a number. Reserve a fresh number. After an interruption, confirm the writer is gone and reconcile the durable ledger before clearing a leftover lock directory. A missing or malformed ledger stops signing. The ledger retains each source, the highest current version by SemVer and both digests of every signed version, even after withdrawal.

3. Verify the result against the approved snapshot and actual files before publishing. Each signed entry carries `id`, `version`, `normalizedManifest` and [`pluginReview`](plugin-review-v1.md). The publisher serves `pluginReview` beside `files` for the exact version. Replace the whole index together. Platform 2 remains preview-only.

Run `YUYU_CODE_DIR=<client folder> node --experimental-transform-types --test scripts/plugin-index.test.mjs` for the shared vectors and an isolated signing rehearsal.

## What is in a package

```
marketplace/
  manifest.json
  directory.json
  standings.json
  listings/<id>.json
  versions/<id>/<version>.json
  blobs/<sha256>
```

The JSON files are UTF-8, indented by two spaces, with one line end at the end.

### manifest.json

```json
{
  "formatVersion": 1,
  "source": { "repository": "yuyu-works/market", "commit": "<40-digit commit>", "dirty": false },
  "client": { "commit": "<client commit it was checked with>", "dirty": false, "appVersion": "0.0.0" },
  "publisher": "yuyu-works",
  "listings": [
    { "key": "plugins/ntfy", "id": "j24p5aivpk", "kind": "agent-plugin", "slug": "ntfy", "version": "1.1.2" }
  ],
  "icons": { "<sha256>": "image/png" },
  "held": [],
  "skipped": [{ "key": "plugins/dynamic-island", "reason": "..." }]
}
```

- `formatVersion`: this document describes `1`. It goes up when the format changes in a way that breaks readers, and the service only loads versions it knows.
- `source`: the commit of this repository the package was made from. A package with `dirty` set should not go live.
- `client`: the client commit and app version it was checked with, for tracing only.
- `listings`: each item's path and listing id, sorted by path, for looking into problems; no endpoint needs it. A community item also has `origin`, `{"author", "license", "source"}`, from its `SOURCE.md`. The service checks community items with it and does not return it.
- `icons`: the SHA-256 and MIME type of each icon and listing preview (`image/png`, `image/webp` or `image/jpeg`).
- `held`, `skipped`: the items that were not packed, those `HELD` names and the native plugins, each with its `key` and `reason`.

### directory.json

`{"items": [listing, ...]}`: all listings, sorted by name (see "Sorting"), then by id. The directory endpoint filters, sorts and pages them in memory.

### listings/&lt;id&gt;.json

`{"listing": listing}`, as `GET /listings/{id}` answers it, and the same as the item in `directory.json`.

### versions/&lt;id&gt;/&lt;version&gt;.json

`{"files": [{"path": "sh.kettu/main.js", "size": 12345, "sha256": "..."}]}`, before the publisher attaches a signed review to plugin versions.

`path` is separated by `/` and has passed the client's path check: no part is empty, `.`, `..` or `.git`, has any of `\ : * ? " < > | #` or a control character, ends in a dot or a space, or is a name Windows reserves, and no two paths are the same when case is ignored. A version has at most 400 files and 10 MB.

### standings.json

`{"standings": {"<id>": {"state": "listed", "current": "<version>", "versions": ["<version>"]}}}`: the state of each listing, sorted by id.

### blobs/&lt;sha256&gt;

The raw bytes of version files and icons, named by the SHA-256 of their content in lowercase hexadecimal, with each content stored once. When loading a package, check that each file's name is the SHA-256 of its content, and that everything the version lists and `icons` name is there.

## A listing

The service takes two kinds of item. Official: its path is not under `community/`, `handle` is `yuyu-works`, `official` is `true` and there is no `origin`. Community: its path is under `community/`, `official` is `false`, `handle` does not look official, `origin` has all three fields (`source` is an https address), `about` and the `about` of each language name the author, license and source, and there is no `verified` or `trust`. One item that fits neither makes the whole package refused.

| Field | Type | Meaning |
| --- | --- | --- |
| `id` | string | Listing id, 10 characters of `[a-z2-7]` |
| `handle` | string | Publisher. Ours is `yuyu-works`; a community item has the `handle` in its `SOURCE.md`, never an official name such as `yuyu-works` or `kettu-labs` |
| `slug` | string | Made from the name (the client's `toHandle`), unique in the package |
| `name` | string | Name shown, in English, at most 80 characters |
| `kind` | string | `agent-plugin`, `skill`, `workflow`, `theme` or `avatar-pack` |
| `description` | string | One line, at most 120 characters; a longer one ends at its first sentence or a word |
| `about` | string, optional | Plugins, skills and themes: the full description when it does not fit one line. Workflows: `README.md`. Avatar packs: `README.md` without its title and Markdown marks. At most 4000 characters |
| `category` | string, optional | A plugin's category: `bots`, `notifications`, `development` or `productivity` today |
| `tags` | string[], optional | A plugin's `extensions["sh.kettu"].tags` |
| `locales` | object, optional | `{title, description, about}` by language (`en`, `zh-CN` and so on), under the same rules; what is missing is left out |
| `runtimeTier` | 1, 2 or 3, optional | Plugins only: 1 declares things, 2 has a sandboxed script, 3 is native. All plugins here are 2 or lower |
| `visibility` | string | Always `public` |
| `official` | boolean | `true` when `handle` is `yuyu-works`, `false` for community items. The service takes an item only when the two agree |
| `version` | string | Current version |
| `versions` | string[] | Versions that can be downloaded; a package only has the current one |
| `icon` | object or null | Plugins only: `{"url": "/api/v1/marketplace/icons/<sha256>.png", "sha256": "...", "type": "image/png"}` |
| `theme` | object, optional | Themes only: `{modes, preview, parts, contrast, css}`, from which the theme card is drawn without downloading the package |
| `avatarPack` | object, optional | Avatar packs only, see "Avatar packs" |
| `previews` | object, optional | Theme screenshots or an avatar sheet, see "Listing previews" |
| `adds` | `{label, items}[]`, optional | What installing it adds. Skills: `skills`, with the name in `SKILL.md`. Avatar packs: `avatars`, with their names. Workflows: `steps`, `waits`, `servers`, `skills`. Plugins: `skills`, `servers`, `commands`, `roles`, `workflows`, `themes`, `templates`, and `script` (the permissions its script asks for) when there is one |
| `installs` | integer | 0 in the package; the service may put its own count here (see "Counting") |
| `updatedAt` | string | ISO 8601 UTC, from the lock file |

The English name and description of skills and themes are read by the client's publish check. The Chinese ones come from `locales/zh-CN.json`, by the item's path, and go in the listing's `locales`; that file is not part of what is downloaded, so changing it changes no version. Delete an item's translation with the item. Workflows have their translations in their own `locales`.

A plugin's title and one-line description come from its `plugin.json` in every language. Its entry in `locales/zh-CN.json` has only `about`, the longer Chinese text of its page, which is added to the plugin's own `zh-CN`. The pack stops when a plugin has a long English text and no Chinese one. Avatar packs work the same way, with `avatars.json`.

The pack makes the one-line `description` itself, from the whole text: up to 120 characters stay as they are, and a longer text gives its first sentence, or is cut at a word, with the whole in `about`. The client's publish check cuts new lines at 50 characters since Yuyu Code 0.2.7; the pack does not follow it, because that would rewrite the listings already published.

The client ignores fields it does not know. A package with skills or avatar packs is still format 1, so check that the service takes the kinds `skill` and `avatar-pack` before loading one. Neither has an `icon` (it is `null`) or a `runtimeTier`.

### Listing previews

Both directory items and individual listings can include `previews`. Each image uses the icon endpoint. Its dimensions are in pixels and its SHA-256 covers the exact WebP bytes in `blobs/`.

Themes have one landscape screenshot per language and supported appearance (`light` or `dark`). An empty `theme.modes` means both. English is the default. For each appearance, use `previews.locales?.[locale]?.[mode] ?? previews[mode]`. For example, a light-only theme has these screenshots.

```json
{
  "previews": {
    "light": {
      "url": "/api/v1/marketplace/icons/<en-sha256>.webp",
      "sha256": "<en-sha256>",
      "type": "image/webp",
      "width": 720,
      "height": 435
    },
    "locales": {
      "zh-CN": {
        "light": {
          "url": "/api/v1/marketplace/icons/<zh-sha256>.webp",
          "sha256": "<zh-sha256>",
          "type": "image/webp",
          "width": 720,
          "height": 435
        }
      }
    }
  }
}
```

Avatar packs have one 576 × 720 sheet for all languages. `previews.avatars.faces` identifies the four columns from left to right. Only tinted faces have a `palette` for the background, using the pack's `defaultPalette` or the client's default of `indigo`. The five rows of 144 px squares show `idle`, `working`, `needs`, `paused` and `done`, in that order. Show the first row for a static card. Missing expressions use the same face's idle image.

```json
{
  "previews": {
    "avatars": {
      "url": "/api/v1/marketplace/icons/<sha256>.webp",
      "sha256": "<sha256>",
      "type": "image/webp",
      "width": 576,
      "height": 720,
      "faces": [
        { "id": "whale", "palette": "plum" },
        { "id": "turtle", "palette": "sage" },
        { "id": "penguin", "palette": "cyan" },
        { "id": "owl", "palette": "indigo" }
      ]
    }
  }
}
```

Each image must fit the 512 KiB icon limit. Previews live outside the installed files and leave the version, lock file, `theme` and `avatarPack` unchanged. Readers of earlier packages can fall back to `theme.preview` and `avatarPack.sample`.

Choose the columns in [faces.json](../previews/faces.json). Packs without an entry use the first four avatars in manifest order. After changing a selection or its artwork, run `node scripts/pack.mjs --render-avatars`. It uses the client's installed PDF renderer dependency (`@napi-rs/canvas`) to resize and arrange validated assets. Commit the WebP sheets and `previews/avatars.json` together. The file pins the SHA-256 of the ordered grid of source digests and of the resulting WebP. Native rasterization can vary by CPU, so regular packs verify and reuse the committed bytes. Use Linux x64 to reproduce these sheets.

The sheets retain each [pack's license and attribution](../LICENSE.md). Keep the author, source and license from the listing's localized `about` with the artwork, including for [Fun Emoji](../avatar-packs/packs/fun-emoji/LICENSE) and [Micah](../avatar-packs/packs/micah/LICENSE) under CC BY 4.0. Indicate that the images were resized and combined.

### Avatar packs

An avatar pack is `avatars.json`, a README, a `LICENSE` and images under `assets/`, with the rules of [avatar-packs/SPEC.md](../avatar-packs/SPEC.md): SVG, PNG or WebP only, no scripts, no links out, at most 150 files and 5 MiB. The client checks them again before it installs one, and so should a service that takes packs from users. `avatarPack` is what its card shows before that:

```json
{
  "count": 12,
  "states": ["idle", "working", "needs", "paused", "done"],
  "modes": ["tinted"],
  "sample": [
    {
      "id": "fox",
      "name": "Fox",
      "mode": "tinted",
      "palette": "fox",
      "states": {
        "idle": {
          "url": "/api/v1/marketplace/listings/<id>/versions/<version>/files/assets/fox-idle.svg",
          "type": "image/svg+xml",
          "sha256": "..."
        }
      }
    }
  ]
}
```

- `count` is the number of avatars. `states` and `modes` are those any avatar has, in the order the specification lists them.
- `sample` has the first four avatars with every state they have. `palette` is the avatar's `defaultPalette` and left out without one.
- `url` is the image's own file endpoint in this version. The client fetches it before the pack is installed and compares its SHA-256.
- CC BY asks to name the author, the source and the license wherever the work is shown. The pack stops when `about` leaves one of them out in any language, going by the pack's `LICENSE`.

## Endpoints

All paths are under `/api/v1/marketplace`, after the account service's address the client is set up with.

Rules for all of them:

- JSON answers have `content-type: application/json; charset=utf-8`. Every error is `{"error": "<code>", "message": "<text for people>"}`: the client decides by `error` and may show `message` to the user. It takes a 404 without `error` as `not_found`.
- **Never redirect.** The client sends every request with `redirect: 'error'`, so any 3xx, also one that adds a slash or goes from http to https, reads as "cannot connect".
- The public endpoints (directory, featured, listing, standings, version, file, icon) need no sign-in. A signed-in client also sends `Authorization: Bearer <token>`; public endpoints ignore it and must not answer 401 when it has expired.
- Only counting and reporting need a sign-in. Without a valid token they answer 401 `{"error":"unauthorized"}`.
- An unknown path answers 404 `not_found`; a known path with the wrong method answers 405 `{"error":"method_not_allowed"}`.
- The package is read-only. Publishing (`/publisher`, `/mine`, uploading a version, changing or deleting a listing) is not part of what this document describes.

### GET /directory

Every query parameter is optional, and an empty string counts as not given:

| Parameter | Values | If invalid |
| --- | --- | --- |
| `q` | Search text, at most 200 characters after trimming | 400 `invalid` |
| `kind` | `skill`, `workflow`, `mcp-server`, `agent-plugin`, `theme`, `avatar-pack` | 400 `invalid` |
| `category` | At most 64 characters | 400 `invalid` |
| `publisher` | At most 64 characters | 400 `invalid` |
| `sort` | `popular` (default), `recent`, `official` | 400 `invalid` |
| `runtimeTier` | `1`, `2`, `3` | 400 `invalid` |
| `cursor` | `next` from the page before | 400 `invalid_cursor` |

Filters; a listing has to pass every one given:

- `kind`: the same as `listing.kind`. `mcp-server` is valid, but no item is one today, so it finds nothing. Without `kind`, avatar packs are left out: Yuyu Code before 0.2.7 does not know them and fails to read a whole page that has one.
- `category`: exactly `listing.category`, with case. A listing without a category does not match.
- `publisher`: the same as `listing.handle` once lowercased.
- `runtimeTier`: the same number as `listing.runtimeTier`. A listing without it (skills, workflows, themes, avatar packs) does not match.
- `q`: trimmed and lowercased, it matches as one piece of text found anywhere in any of these, lowercased too: `name`, `description`, `handle`, `slug`, each of `tags`, and each language's `title` and `description`. It is not split into words.

#### Sorting

Each order is complete, so the result is always the same:

- `popular`: `installs` from high to low, then name, then id.
- `recent`: `updatedAt` from new to old (these ISO strings compare as they are), then name, then id.
- `official`: those with `official` set first, then `installs` from high to low, then name, then id.
- By name means `name` lowercased, by code point, not by a language's rules. Ids are by code point too.

#### Pages

- A page has 24 items. Any fixed number from 1 to 100 works: the client only looks at `next`.
- The answer is `{"items": [listing, ...], "next": "<cursor>"}`, with `next` `null` on the last page. With no result, `items` is `[]` and `next` is `null`. With `kind=avatar-pack` it also has `total`, the number of listings found on all pages.
- A cursor means nothing to the client. It may only have `[A-Za-z0-9+/=_-]` and 1 to 256 characters, which the client checks. The reference implementation uses `<offset>-<12 hexadecimal digits>`: the first 12 of `sha256(<source commit> + "\0" + <query>)`, where the query is `q` (trimmed, lowercased), `kind`, `category`, `publisher` (lowercased), `sort` (`popular` when not given) and `runtimeTier`, joined by `\0`.
- A cursor has to belong to the request's other parameters and the package that is loaded. If it does not, or cannot be read, the answer is 400 `{"error":"invalid_cursor"}`. The client then keeps what it already shows, and reads from the first page again when the user refreshes.
- The client drops an id it has seen when it joins pages. Reading the workflow catalog, it reports an error when a `next` repeats.

### GET /featured

200 `{"items": []}`: nobody picks listings yet. The client asks for it whenever the Marketplace opens.

### GET /listings/{id}

- 200 `{"listing": listing}`, which is `listings/<id>.json`.
- An id that does not match `^[a-z2-7]{10}$` or is not in the package: 404 `{"error":"not_found","message":"..."}`. The client takes it as gone.

### POST /listings/standings

The body is `{"ids": ["<id>", ...]}`. The client asks for the state of many installed items at once with it.

- `ids` that is no array, has more than 100 entries or anything that is no string: 400 `invalid`. The client never sends more than 100.
- The answer is `{"standings": {"<id>": <state>, ...}}`, with only the ids that are well formed; others are left out, and the client ignores them too.
- In the package: the entry in `standings.json`, `{"state":"listed","current":"<version>","versions":[...]}`.
- Well formed but not in the package: `{"state":"gone"}`.
- Taken down: `{"state":"taken-down"}`, see "Taking a listing down".
- The client offers an update to `current` when it is higher than the installed version, or when the installed version is not in `versions`.
- When this endpoint answers 404 or 405, the client asks `GET /listings/{id}` one by one, which takes many more requests.

### GET /listings/{id}/versions/{version}

- 200 with `files` from `versions/<id>/<version>.json`. For plugins on a signed index the service also returns [`pluginReview`](plugin-review-v1.md) at the same level, with `indexVersion`, `current`, `status`, `packageSha256`, `manifestSha256` and `signature`. A client that pins a key requires a valid signed approval. The offline package and its reference handler supply only `files`.
- Send `Cache-Control: no-cache` for version responses. A new index changes the signature even for an unchanged package.
- No such listing, or `version` is not in its `versions`: 404 `not_found`.
- Check that `version` is in `versions` before reading the file. Never join the `version` from the URL into a path.

### GET /listings/{id}/versions/{version}/files/{path}

- The client splits a file's path at `/`, runs `encodeURIComponent` on each part and joins them with `/` again. The service takes what follows `/files/`, splits it at `/`, decodes each part (404 when it cannot be decoded or then has a `/`), joins them with `/`, and looks for an entry in this version's `files` with exactly that `path`.
- Found: 200 with the raw bytes of `blobs/<sha256>`, and `content-type: application/octet-stream`, `content-length` and `x-content-sha256: <sha256>`. The client compares the size, the SHA-256 and that header, and refuses to install when one differs.
- No such listing, version or file: 404 `not_found`.
- Only read a blob whose SHA-256 came from the version's list. With no URL path turned into a path on disk, there is no way out of the folder.

### GET /icons/{sha256}.{ext}

- When `{sha256}` is in `manifest.icons` and `{ext}` fits its type (`png` for `image/png`, `webp` for `image/webp`, `jpg` for `image/jpeg`): 200 with `blobs/<sha256>`, its `content-type`, `content-length` and `x-content-sha256`.
- Otherwise 404 `not_found`.
- The client only asks for icons whose address starts with `/api/v1/marketplace/` and whose parts only have `[A-Za-z0-9._~-]`. It sends `accept: image/png, image/webp, image/jpeg`, reads at most 512 KB and compares the SHA-256.

### POST /listings/{id}/installs (signed in)

The body is `{"version": "<version>", "reason": "install"}`, with `install` or `update` as the reason. A signed-in client sends it once after installing or updating, and only logs a failure.

- Not signed in: 401 `unauthorized`.
- No such listing: 404 `not_found`.
- `version` is not in the listing's `versions`, or another `reason`: 400 `invalid`.
- Done: 204. 200 with a JSON object is fine too; the client does not read it.

### POST /listings/{id}/reports (signed in)

The body is `{"message": "<1 to 4000 characters>"}`, a user's report about a listing.

- Not signed in: 401 `unauthorized`. No such listing: 404 `not_found`. An empty or too long `message`: 400 `invalid`.
- Done: 204. Keep the account, listing, text and time, and tell the maintainers.

## Counting

`installs` is 0 in the package. A service that counts should count each account once for a listing and put the number in the `installs` it answers, in both the directory and the listing; the orders `popular` and `official` follow it. A service may also leave `installs` at 0, and those orders then go by name.

## Taking a listing down

This is optional. The package has no state for it. To take a listing down at once, without a new package, a service can keep its own list:

- The listing, version and file endpoints answer `{"error":"taken_down","message":"..."}`, with status 410 (the client only looks at `error`).
- The directory leaves it out.
- The standings endpoint answers `{"state":"taken-down"}`, and the client marks an installed copy as taken down.

The lasting way is to remove the item here, or add it to `HELD`, and load a new package.

## Loading a new package

- Check the SHA-256 of `marketplace.tar`, unpack it, check `formatVersion` and every blob, then switch to it in one step.
- Listing ids stay the same from package to package. For an id the new one does not have, the listing endpoint answers 404 and the standings endpoint `gone`.
- Only raw file bytes and icons receive `Cache-Control: public, max-age=31536000, immutable`. Revalidate the directory, listings, standings and version JSON with `no-cache`.
- A cursor from the old package answers 400 on the new one, as intended.

## Check an implementation

```sh
node scripts/pack.mjs                                     # makes dist/marketplace
node scripts/check-server.mjs http://127.0.0.1:8080       # the service's address, without /api/v1/marketplace
node scripts/check-server.mjs http://127.0.0.1:8080 --token <a test account's token>
```

`check-server.mjs` runs on a running service the checks the pack runs: it parses every answer with the client's API client and compares it field by field with the package (except `installs`), pages every filter to the end, downloads and compares every file and icon, checks each version as its kind installs, then tries what is not there, a made-up cursor and counting without a sign-in. With `--token` it really counts an install and sends a report, so only use it on a test service.

To try a package on your own computer: `node scripts/serve.mjs [dist/marketplace] [--port 8787]`, which listens on 127.0.0.1 only.
