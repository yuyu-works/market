# Plugin review wire format

A snapshot covers every Marketplace plugin source, including official releases.
All candidates share one positive, strictly increasing safe integer `indexVersion`.
Reissue the entire snapshot when any candidate or decision changes. The current
version and the complete set of candidate versions belong to the listing.
Select one version per signed entry. Only `approved` permits installation.

## Bytes

1. Start with the actual package files and package-relative paths using forward
   slashes. For each file form `[path, byteLength, sha256]`. Sort rows by path
   in ascending UTF-16 code unit order. Hash the compact JSON array of rows to
   obtain `packageSha256`. Include the exact bytes of `plugin.json`.
2. Reject duplicate JSON object keys at every depth, including equal keys written
   with escapes. Parse the manifest with the installing client's `parseManifest`
   in preview mode. Remove only the top-level `warnings` from the parsed result.
   Recursively encode objects by emitting each key and value directly in ascending
   UTF-16 code unit order. Omit undefined object properties. Preserve array order.
   Use JavaScript `JSON.stringify` for primitive values and keys, with no added
   whitespace or Unicode normalization. Hash these bytes to obtain `manifestSha256`.
   Rebuilding an object and stringifying it can move integer keys ahead of others.
   For example, `"10"` comes before `"2"`.
3. Hash inputs and signature inputs are UTF-8, without a trailing newline. All
   digests use lowercase SHA-256 hex. Sign the following compact JSON array with
   Ed25519 and encode the signature using padded standard Base64.

```js
JSON.stringify([
  'yuyu.market.plugin.v1', indexVersion, listing.id, listing.handle,
  listing.slug, listing.official, current, [...listing.versions].sort(),
  listing.version, packageSha256, manifestSha256, status
])
```

The version response places `pluginReview` beside `files`. Its fields are
`indexVersion`, `current`, `status`, `packageSha256`, `manifestSha256` and
`signature`. The client pins the verification key independently of the response.
Native releases use their own channel.

## Conformance

[Four vectors](../scripts/testdata/plugin-review-v1.json) include a raw
32-byte public key in standard Base64. Decode each file's `base64` to recover
its bytes. The `manifest` string repeats the exact text of `plugin.json`.
`canonicalManifest`, `inventory` and `payload` are the three exact input strings.
Compare each digest and verify each signature with the test public key.

- `official` exercises parser defaults, trimming, ignored fields and an empty file.
- `utf16` includes integer keys, non-ASCII keys, paths that sort differently
  in UTF-8, line ending normalization and binary data.
- `compatible` selects an older candidate from the same listing. Verify it
  against the current entry in `utf16`.
- `platform-preview` exercises both extension namespaces. This synthetic
  signature tests the wire format only. Platform 2 uploads remain closed.

The vectors use the parser and verifier from
[yuyu-code 4611cfe9](https://github.com/yuyu-works/yuyu-code/blob/4611cfe9463c16e6ddf68f385ac30997b4e2c3e0/src/agent-host/plugins/market-review.ts).
The signing key existed only in memory during fixture generation.
