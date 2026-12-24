# Kettu Bot Avatar Packs (`@kettu-labs`)

> English · [简体中文](./README.md) · [Specification (`SPEC.md`)](./SPEC.md) · [Contributing](./CONTRIBUTING.md)

Official Bot avatar packs and open format specification for the **Kettu Marketplace** (`@kettu-labs`) — pure static Tier 1 visual asset packs (`avatars.json` + sanitized SVGs / 256×256 WebPs) with **5-state static expressions** (`idle`, `working`, `needs`, `paused`, `done`). Kettu switches each Bot's displayed static image automatically as its state changes — even in stationary sidebar lists — with zero runtime scripts or animation power draw.

## Official Packs

| Pack | Chinese Name | Mode | Characters | States | License |
| --- | --- | --- | --- | --- | --- |
| [Origami Animals](./packs/origami) | 折纸动物 | `tinted` (official reference pack; adapts to all 8 Kettu palettes) | 12 (`fox`, `owl`, `whale`, `turtle`, `penguin`, `elephant`, `rabbit`, `bear`, `lion`, `snail`, `bat`, `lamb`) | All 5 | MIT |
| [Pop Blobs](./packs/pop-blobs) | 几何萌团 | `fullBleed` (minimalist flat geometric SVG) | 12 (`ghost`, `squircle`, `triangle`, `hexagon`, `circle`, `cloud`, `octopus`, `droplet`, `jellyfish`, `pebble`, `diamond`, `capsule`) | All 5 | MIT |
| [Plush Blobs](./packs/plush-blobs) | 毛绒萌团 | `fullBleed` (256×256 fuzzy plush WebP) | 12 (`ghost`, `squircle`, `triangle`, `hexagon`, `circle`, `cloud`, `octopus`, `droplet`, `jellyfish`, `pebble`, `diamond`, `capsule`) | All 5 | MIT |
| [Linecraft Crew](./packs/linecraft) | 线稿工坊 | `tinted` (adapts to all 8 Kettu palettes) | 6 (`architect`, `reviewer`, `shipper`, `sentry`, `scribe`, `spark`) | All 5 | MIT |
| [Pixel Bots](./packs/pixel-bots) | 像素小队 | `fullBleed` (16×16 crisp pixel art) | 6 (`terminal-cat`, `robo-frog`, `astro-fox`, `mecha-duck`, `ghost-shell`, `bento-bot`) | All 5 | MIT |
| [Clay Buddies](./packs/clay-buddies) | 软陶伙伴 | `fullBleed` (soft 3D clay gradients) | 6 (`mochi`, `pebble`, `ember`, `cloud`, `berry`, `orbit`) | All 5 | MIT |
| [Fluent 3D Crew](./packs/fluent-3d) | Fluent 3D 伙伴 | `fullBleed` (256×256 studio-lit 3D WebP, Microsoft Fluent Emoji) | 12 (`robot`, `fox`, `cat`, `ghost`, `owl`, `octopus`, `alien-monster`, `unicorn`, `penguin`, `panda`, `dog`, `frog`) | All 5 | MIT |
| [Kawaii Buddies](./packs/kawaii-buddies) | 日系萌物 | `tinted` (React Kawaii native-mood SVG; adapts to all 8 Kettu palettes) | 12 (`ghost`, `cat`, `planet`, `cyborg`, `astronaut`, `browser`, `mug`, `ice-cream`, `backpack`, `speech-bubble`, `folder`, `file`) | All 5 | MIT |
| [Notionists Crew](./packs/notionists) | 极简线稿人 | `tinted` (CC0 editorial ink portraits; adapts to all 8 Kettu palettes) | 12 (`hacker`, `designer`, `analyst`, `scout`, `writer`, `curator`, `architect`, `ops`, `researcher`, `builder`, `navigator`, `mentor`) | All 5 | CC0-1.0 |
| [Micah Studio](./packs/micah) | Micah 现代插画 | `fullBleed` (flat-vector portraits by Micah Lanier with studio pastel backdrops) | 12 (`maya`, `leo`, `chloe`, `sam`, `zoe`, `kai`, `nina`, `max`, `aria`, `omar`, `luna`, `finn`) | All 5 | CC-BY-4.0 |
| [Boring Beam](./packs/boring-beam) | 极简几何脸 | `fullBleed` (ultra-lightweight color-blocked geometric SVG faces, Boring Avatars) | 12 (`cobalt-coral`, `mint-plum`, `amber-ink`, `rose-sky`, `teal-gold`, `violet-peach`, `crimson-cream`, `indigo-lime`, `tangerine-navy`, `emerald-blush`, `slate-cyan`, `orchid-sun`) | All 5 | MIT |
| [Open Peeps](./packs/open-peeps) | 手绘小人 | `tinted` (CC0 hand-drawn portraits by Pablo Stanley; adapts to all 8 Kettu palettes) | 12 (`aria`, `diego`, `mei`, `theo`, `zara`, `tobias`, `hana`, `mateo`, `claire`, `devon`, `suki`, `felix`) | All 5 | CC0-1.0 |
| [Facehash](./packs/facehash) | 潮流几何脸 | `fullBleed` (bold minimalist geometric SVG faces with 4 signature eye styles) | 12 (`ember`, `cobalt`, `mint`, `violet`, `amber`, `rose`, `cyan`, `indigo`, `lime`, `coral`, `obsidian`, `orchid`) | All 5 | MIT |
| [Fun Emoji](./packs/fun-emoji) | 潮酷表情 | `fullBleed` (high-contrast expressive cartoon SVG faces by Davis Uche) | 12 (`sunny`, `bubblegum`, `sky`, `mint`, `coral`, `tangerine`, `lavender`, `butter`, `aqua`, `berry`, `cocoa`, `lime`) | All 5 | CC-BY-4.0 |

## Create and Publish Your Own Pack

Keep your pack in a repository of your own and publish it under your own `@handle` from **Marketplace › Publish** in Kettu. This repository holds only official packs and does not take outside pull requests.

- Read the [Bot Avatar Pack Specification](./SPEC.md) ([简体中文](./SPEC.zh-CN.md)) and [Contributing Guide](./CONTRIBUTING.md).
- Copy [`templates/starter-pack`](./templates/starter-pack) into your repository as a starting point.
- Validate any pack folder locally:

```bash
node scripts/validate.mjs path/to/your-pack
```

## Install in Kettu

- **Marketplace**: Open **Marketplace › Discover › Appearance › Bot avatars** and click **Install**.
- **Local folder**: Open **Marketplace › Installed › Appearance** and select **Add from folder…** pointing to any folder under `packs/`.

## Regenerate Official Assets

```bash
node scripts/generate-origami.mjs
node scripts/generate-packs.mjs
node scripts/generate-pop-blobs.mjs
node scripts/generate-plush-blobs.mjs
node scripts/validate.mjs
```
