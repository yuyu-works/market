# Contributing to Kettu Official Bot Avatar Packs

[简体中文](./CONTRIBUTING.zh-CN.md)

This repository holds only the official avatar packs that the Kettu team maintains (`@kettu-labs`). **It does not take pull requests from outside the team.**

Your own avatar pack belongs in a repository of your own. You keep the code, decide when to release, and publish it to the Kettu Marketplace under your own `@handle`.

## Publish your own avatar pack

1. Create a GitHub repository for it. One repository can hold several avatar packs, each in its own folder.
2. Build it by following the [Bot Avatar Pack Specification](./SPEC.md).
3. In Kettu, sign in, open **Marketplace › Publish** and choose the pack's folder or a `.zip`.
4. Kettu checks the files and shows you the listing page before anything is sent. A pack that passes the checks is listed right away.

The [publishing guide](https://www.kettu.sh/docs/marketplace/publishing/) lists the size limits and what is checked.

```bash
# 1. Copy the starter template into your own repository
cp -R templates/starter-pack ../my-pack

# 2. Edit avatars.json and replace assets/*.svg (or .webp / .png)
#    Only idle is required; adding working, needs, paused and done makes Bots expressive.

# 3. Check it
node scripts/validate.mjs ../my-pack
```

### Before you publish

- **Checks pass**: `node scripts/validate.mjs` exits `0` with no errors.
- **Both languages**: give the pack, its description and its characters clear `en` and `zh-CN` names when you can.
- **States are easy to tell apart**: look at all 5 states at **36 px** (sidebar) and **56 px** (Bot profile), in light and dark.
- **Top-left stays free**: keep your own state marks in the upper right, clear of Kettu's status mark (`>= 28 px`) in the top left.
- **Artwork you may share**: original, or properly credited under `MIT`, `Apache-2.0`, `CC0-1.0` or `CC-BY-4.0`, with no AI vendor logos.

## Starting from an official avatar pack

You may copy an official pack and build on it under that pack's own license, which the table in the [README](./README.md) lists. Keep the license and copyright notices, and give your version its own name and icon: the Kettu name and logo belong to KettuAI.

## Report a problem or suggest an idea

- **Problems and ideas**: open an [issue](https://github.com/KettuAI/avatar-packs/issues) in any language. For a problem, say what you did, what happened, and your Kettu version and system.
- **Security problems**: report them privately through GitHub Security Advisories, never in a public issue.
- **Code of conduct**: everyone here follows the [KettuAI Code of Conduct](https://github.com/KettuAI/.github/blob/main/CODE_OF_CONDUCT.md).
