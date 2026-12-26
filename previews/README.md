# Listing artwork

Theme images show the application with sample content. The themes keep their [original licenses and notices](../LICENSE.md). The Yuyu Code name, logo and mascot belong to yuyu-works.

Keep a landscape screenshot for each supported appearance (`light` or `dark`) in both languages. Store English in `themes/<mode>/<slug>.webp` and Simplified Chinese in `themes/zh-CN/<mode>/<slug>.webp`. Check the colors after theme updates. Each WebP must fit the 512 KiB icon limit.

[faces.json](faces.json) selects four distinct avatar IDs per featured pack, in left-to-right order. Other packs use the first four avatars in manifest order. After editing a selection or its artwork, run `node scripts/pack.mjs --render-avatars` on Linux x64 and commit the 576 × 720 sheets under `avatars/` with the generated hashes in `avatars.json`. The listing's `previews.avatars.faces` gives the column order and background palettes. The older `avatarPack.sample` always follows manifest order.

The avatar sheets resize and combine four faces and their expressions from the [original packs](../avatar-packs/packs/). Each sheet carries the license of its pack, including the notices in its `LICENSE` or the [default license](../avatar-packs/LICENSE).

- [Fun Emoji Set](https://www.figma.com/community/file/968125295144990435) by Davis Uche, adapted via DiceBear under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Pack credits](../avatar-packs/packs/fun-emoji/LICENSE).
- [Avatar Illustration System](https://www.figma.com/community/file/829741575478342595) by Micah Lanier, adapted via DiceBear under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Pack credits](../avatar-packs/packs/micah/LICENSE).

See [listing previews](../docs/data-package.md#listing-previews) for image sizes, attribution and regeneration.
