# Yuyu Code Marketplace content

**English** · [简体中文](./README.md)

The plugins, skills, workflows, themes and Bot avatar packs in the Marketplace of [Yuyu Code](https://code.anzhiyu.com) (鱼鱼 Code), and the scripts that check and pack them. Some items are written by yuyu-works, most are kept in step with Kettu's four public repositories, and a few come from other authors.

Yuyu Code reads the Marketplace over a read-only API. What it serves is the data package `scripts/pack.mjs` makes from this repository.

## What is here

| Folder | Content | From |
| --- | --- | --- |
| `plugins/` | 42 sandboxed plugins, 23 of them not listed yet because they wait for a newer client (`HELD` in `scripts/pack.mjs`). Each has a folder (`plugin.json`, `sh.kettu/main.js`, `assets/icon.png`, `README.md`). There are two native ones as well: `dynamic-island/` (Swift, macOS) and `remote-desktop/` (Rust, macOS and Windows). Tests are in `test/` and `test-support/`, the plugin API's types in `types/` | KettuAI/plugins; `session-board/`, `pelican-test/`, `image-studio/` and `delivery-team/` are by yuyu-works |
| `skills/` | 8 skills, each a folder with a `SKILL.md` | yuyu-works |
| `workflows/` | 20 workflows, each a folder with `workflow.yaml` and `README.md` | KettuAI/workflows, yuyu-works |
| `themes/` | 22 themes: 12 single files (`themes/<name>.json`) and 10 with a stylesheet or images (`packages/<name>/`), with the catalog `index.json` and `scripts/build-index.mjs`, which writes it | KettuAI/themes, yuyu-works; ported palettes are credited in `themes/NOTICE.md` |
| `avatar-packs/` | 14 Bot avatar packs, one folder each (`packs/<name>/` with `avatars.json`, `README.md` and images in `assets/`), and the format's specification, `SPEC.md` | KettuAI/avatar-packs; eight packs use artwork by others, credited in their `LICENSE` |
| `community/` | Items by other authors: 5 plugins (3 of them wait for a newer client) and 21 themes, each with its `LICENSE` and a `SOURCE.md` | The author each `SOURCE.md` names |
| `locales/` | Chinese titles and descriptions of skills and themes, and longer Chinese texts of plugins and avatar packs | yuyu-works |
| `scripts/`, `docs/` | Packing, checks and the [data package's format](docs/data-package.md) | yuyu-works |
| `native-public/` | The README, notices, license and CI of [yuyu-works/native-plugins](https://github.com/yuyu-works/native-plugins) | yuyu-works |

The READMEs and `.github/` folders inside `plugins/`, `workflows/`, `themes/` and `avatar-packs/` are upstream's, with as few changes as possible so that merging stays simple. They describe Kettu, not Yuyu Code, and GitHub runs no workflow from them because they are not at the root. Only the file names of the READMEs differ: here `README.md` is Chinese and `README.en.md` English, while upstream has English in `README.md` and Chinese in `README.zh-CN.md`. Change both languages together.

## Pack and check

You need Node.js 24 and a checkout of [yuyu-works/yuyu-code](https://github.com/yuyu-works/yuyu-code) with its dependencies installed (`pnpm install`). The scripts look for it in `$YUYU_CODE_DIR`, then in `../yuyu-code`.

```sh
node scripts/pack.mjs           # check every item, write dist/marketplace.tar
node scripts/pack.mjs --lock    # record changed items in marketplace.lock.json
node scripts/serve.mjs          # serve the package on 127.0.0.1 to try it
```

The pack checks each item with the client's own publish rules, then reads the package back with the client's own API client. The same commit, client checkout and options give the same bytes. [docs/data-package.md](docs/data-package.md) describes the package, the lock file and every endpoint. See [plugin index signing](docs/data-package.md#review-and-sign-a-plugin-index) and the [shared review vectors](docs/plugin-review-v1.md) for per-version approvals.

Tests:

```sh
(cd plugins && node --test "test/*.test.mjs")
YUYU_CODE_DIR=<client checkout> node --experimental-transform-types --test scripts/pack.test.mjs scripts/plugin-index.test.mjs scripts/themes.test.mjs
node --test scripts/release-native.test.mjs scripts/carried.test.mjs scripts/plugin-names.test.mjs
```

## Change an item

- Keep a change small and in the file it belongs to, so that upstream still merges.
- Where users see the product's name it is Yuyu Code (鱼鱼 Code). Identifiers the client parses stay as they are: `sh.kettu`, the global `kettu` in plugin scripts, `kettuTheme` and `KETTU_*` variables.
- Raise the version of a changed item (see Versions), run `node scripts/pack.mjs --lock`, and commit the lock file with the change.
- Never put keys, tokens, private addresses or anyone's personal details in an item, a test or a commit.
- Commit messages are in English and follow [Conventional Commits](https://www.conventionalcommits.org), with a title of at most 50 characters and a body that says why.

### Our own items

- A skill is `skills/<name>/SKILL.md`. Its `name` is lowercase with hyphens and the same as the folder, and its `description` is in English.
- A workflow has its English text and `locales.zh-CN` in `workflow.yaml`, and its own `LICENSE`.
- The Chinese title and description of a skill or theme go in `locales/zh-CN.json`, under the same path as in the lock file. A description has at most 120 characters in each language.
- A plugin has its Chinese title and one-line description in its own `plugin.json`. If its English description is longer than 120 characters, it also needs a longer Chinese text, `about`, in `locales/zh-CN.json`, of at most 4,000 characters. The pack stops and names the plugin when that is missing. Adding it does not need a new plugin version.
- An avatar pack has its Chinese name and one-line description in its own `avatars.json`. Its page shows its `README.md`, and in Chinese the `about` in `locales/zh-CN.json`, which every pack needs. When its license is CC BY, both name the author, the source and the license; the pack stops when one is missing.
- Themes use format 2, with a light and a dark palette and options. After changing one, run `node themes/scripts/build-index.mjs`. A theme that needs `theme.css` or images goes in `themes/packages/<name>/` and not in `index.json`.

### Community items

- We only carry items whose license allows it. Items with no license or an unclear origin, or that use somebody else's characters, music or trademarks, are not carried, whatever license they state.
- An item is `community/{plugins,skills,workflows,themes}/<name>/`. `LICENSE` has the full text of its license. `SOURCE.md` starts with `handle`, `author`, `license` (an SPDX name), `source`, `version` and `commit`, or `snapshot` in place of `commit` when the author published no repository, and `listing`, its id on the Kettu Marketplace, when `source` is a repository, then says what was changed. For a plugin it also says what reading its code found: what it connects to, which permissions it asks for, whether it reads credentials and whether it runs code it fetches.
- The listing names the original author as the publisher, has `official: false`, and ends its description with the author, license and source. A theme package cannot hold a license file, so the license is in the `notice` of its `theme.json`.
- Only names that no longer fit the client are changed. Item names and authors stay as they are.

If you are the author of an item here and want it corrected or taken down, open an issue and we will do it.

#### Follow the authors

```sh
node scripts/carried.mjs                                  # what is behind; --json for scripts
node scripts/carried.mjs update community/themes/neon     # move a theme to the newest version
```

The list asks the Kettu Marketplace's public API, with no sign-in, for each item's newest version, its license and the Kettu version it needs. With `--kettu <version>`, or a client checkout in `$YUYU_CODE_DIR`, it also says which ones the client is too old for.

An update downloads the version we have and the new one, checks every file against its SHA-256 and the old version against `snapshot`, merges the author's changes with ours, and rewrites `source`, `version` and `snapshot`. `--to <version>` picks another version than the newest, `--dry-run` writes nothing. It stops, with nothing written, when:

- the license, the publisher or the author changed, or the listing or version is gone. Leave the item at its version until that is cleared up.
- a file is not what its SHA-256 says, or has an unsafe path.
- we and the author changed the same lines or fields.
- a picture we took out is back, under its name or another, or the theme uses it again. If we took pictures out of a theme, its new pictures stop too, until somebody has looked at them.
- the theme needs a newer client, or holds something the script does not know.

After looking at a file, say `--allow <path>` to take it or `--leave-out <path>` to go on without it; a folder ends in `/`. A file left out is also taken out of the fields of `theme.json` that name it.

Then read "Changes" and "Review" in `SOURCE.md` again and correct them, run `node scripts/pack.mjs --lock`, and look at the theme in the client, light and dark.

Plugins run on people's computers, so the script only lists them: read the new version's code before carrying it over by hand. Items whose source is a repository are only listed too.

## Versions

- A changed item has upstream's version with the patch number raised by one (1.1.1 becomes 1.1.2). Workflows, themes and avatar packs we did not change keep upstream's version.
- `upstream-versions.json` holds the upstream version each changed item is based on. When upstream releases a new one, merge it, raise the patch number of that version by one and update the file.
- Native plugins say their version in code too: Dynamic Island in `native-plugin.json` and `helperVersion` in `Sources/Protocol.swift`, Remote Desktop in `native-plugin.json`, `Cargo.toml` and `Cargo.lock`. The tests compare them.
- A new build of the same Remote Desktop version adds a build number, as in `1.1.2+2`. The client compares versions that have one as text, so `1.1.2+10` and `1.1.10` both come before `1.1.2+2`: keep the build number and the patch number at 9 or below.
- After removing an item, adding it to `HELD` in `scripts/pack.mjs` or bringing it back, run `--lock` and commit the lock file. An item that left stays under `retired`, so it gets the same id if it comes back. Do not delete that history or give an old path to a new item.

## Sync with upstream

| Folder | Upstream | Branch | Last commit merged |
| --- | --- | --- | --- |
| `plugins/` | https://github.com/KettuAI/plugins | `main` | `c6a1dd1`, 2026-12-24 |
| `workflows/` | https://github.com/KettuAI/workflows | `main` | `3f10924`, 2026-12-22 |
| `themes/` | https://github.com/KettuAI/themes | `main` | `d2eef47`, 2026-12-22 |
| `avatar-packs/` | https://github.com/KettuAI/avatar-packs | `main` | `f2065fe`, 2026-12-22 |

Upstream's history is part of this repository's, so Git finds what was merged last. Our changes up to the first public commit are in that one commit. Add the remotes to a new clone, for fetching only:

```sh
for r in plugins workflows themes avatar-packs; do
  git remote add upstream-$r https://github.com/KettuAI/$r.git
  git config remote.upstream-$r.pushurl DISABLED-read-only
  git config remote.upstream-$r.tagopt --no-tags
done
```

Then, for plugins as an example:

```sh
git fetch upstream-plugins
git log --oneline "$(git merge-base HEAD upstream-plugins/main)"..upstream-plugins/main
git switch -c sync/<date>-plugins
git merge --no-commit -X subtree=plugins upstream-plugins/main
scripts/merge-readmes.sh plugins
```

`merge-readmes.sh` merges upstream's `README.md` into our `README.en.md` and its `README.zh-CN.md` into our `README.md`. Then resolve what is left and run `git commit`.

When a new upstream plugin uses what no released client has yet, leave it in `plugins/` as it is and add it to `HELD` in `scripts/pack.mjs`, with what it waits for. Every pack lists these plugins and adds `This client takes it.` to those the client can install. Then take it out of `HELD`, adapt it as [Change an item](#change-an-item) says, and raise its version.

A sync has to reach `main` as a merge commit. Squashing or rebasing it loses the point Git merges from next time. Update the table above with it, in both READMEs.

GitHub Bot is our own version for now: it can sign in as your own GitHub App, and needs settings upstream has since dropped. When a sync touches it, keep ours.

## Native plugins

Dynamic Island and Remote Desktop are not in the data package. Yuyu Code downloads their binaries from a signed channel and checks them against keys it ships with. Their source is also exported to [yuyu-works/native-plugins](https://github.com/yuyu-works/native-plugins) with each release, by `scripts/export-native.mjs`.

Dynamic Island needs macOS, Node.js 22 and the Xcode command line tools. Remote Desktop also needs stable Rust, on Windows the MSVC build tools, and for a universal macOS binary both targets (`rustup target add aarch64-apple-darwin x86_64-apple-darwin`).

```sh
cd plugins
node --test test/dynamic-island.test.mjs
node dynamic-island/test.mjs
node dynamic-island/build.mjs release --universal --name yuyu-island-darwin-universal

(cd remote-desktop && cargo test --workspace)
node remote-desktop/build.mjs release
KETTU_RD_BIN=release/yuyu-remote-desktop \
  node --test test/remote-desktop.test.mjs test/remote-desktop-notices.test.mjs
```

The workflow `native-plugins.yml` does the same on GitHub's runners. It only starts by hand, builds one target at a time (`dynamic-island-mac`, `remote-desktop-mac` or `remote-desktop-win-x64`), uses no secrets and publishes nothing. The unsigned binary and its `SHA256SUMS` are kept for a day as the run's artifact, for testing only.

`node scripts/release-native.mjs --dry-run --out <new folder>` goes through a release's steps on a Mac with ad hoc signing and a throwaway key. Maintainers make the real releases.

After changing `Cargo.lock`, write the third-party notices again with `node plugins/remote-desktop/scripts/third-party-notices.mjs`; a test fails otherwise.

## License

There is no single license for the whole repository. [LICENSE.md](LICENSE.md) says which one covers which folder: MIT for most of it, AGPL-3.0-only for the two native plugins, CC0-1.0 or CC-BY-4.0 for four avatar packs, and each community item under its own. The Yuyu Code name, logo and mascot are not licensed.

## Issues

Bugs in an item and ideas for new ones are welcome as issues. Report a security problem privately, through "Report a vulnerability" on the Security tab.
