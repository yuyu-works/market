# Pelican Test reference data

The plugin runs offline scoring inside the v1 QuickJS sandbox. It has no runtime dependency installer, native helper, file reader or reference download. The generated block at the end of main.js holds the detector, the model IDs and labels needed to display results, and the five original SDK template languages.

## Provenance

[Ikaleio/dubias](https://github.com/Ikaleio/dubias) is MIT licensed. Copyright (c) 2026 xqy2006. The [license](../../plugins/pelican-test/LICENSE.dubias) covers the port, templates, reference material and conformance fixtures.

* [SDK revision](https://github.com/Ikaleio/dubias/tree/e6a18949ec729519fcd14dd4657b3107ccdd18f8/sdk/go) for analysis, challenge sampling, float decoding, features, ranking and templates.
* [Data revision](https://github.com/Ikaleio/dubias/tree/dbd87fdc57e20a7f4409e54f24009154968ee680/data) for the 84-model detector and labels. The bundled analysis cases are from sdk/conformance at this revision. The parse cases are from the SDK revision.

## Rebuild and verify

Prepare a directory containing unchanged upstream files. Use these paths relative to that directory.

| Source commit | Paths |
| --- | --- |
| dbd87fdc | data/shared_detector.bin, data/unified_bank.json |
| e6a18949 | sdk/go/templates.json, sdk/conformance/analyze.json, sdk/conformance/parse.json |
| e6a18949 | Copy the two data files under fixture/data/ for the 83-model comparison only |

From the repository root, with DUBIAS_DIR set to that absolute directory, run

    node scripts/pelican-data.mjs "$DUBIAS_DIR"
    DUBIAS_DIR="$DUBIAS_DIR" node --test plugins/test/pelican-fingerprint.test.mjs

The generator verifies input digests and bank alignment. It preserves all float bits using a short prefix code for common high bytes. The decoder uses typed array views and yields between chunks. The normal test suite needs no external data. It checks every field of 14 analysis cases against the bundled bank, with absolute numeric tolerance 1e-9. Supplying DUBIAS_DIR also verifies reproducibility and runs the original SDK cases with their matching bank.

## Interpretation

Each live round uses three independent prompts and strict analysis. A truncated reply invalidates the round. A transport failure stops the queue. The plugin uses exact ID matching, with a local reference ID override for provider aliases. The 80% and 5% display thresholds are conservative plugin choices. They are not calibration claims from the upstream SDK. Unlisted models, mismatched versions and altered sampling can produce misleading rankings.
