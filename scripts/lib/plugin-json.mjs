// JSON.parse accepts repeated object keys. Validate the syntax first, then scan complete
// string tokens so even escaped names compare by their decoded value, per object.
export function parseUniqueJSON(input) {
  const raw = input.toString('utf8')
  if (Buffer.isBuffer(input) && !Buffer.from(raw).equals(input)) throw new Error('Invalid UTF-8')
  const text = raw.replace(/^\uFEFF/, '')
  let value
  try {
    value = JSON.parse(text)
  } catch {
    throw new Error('Invalid JSON')
  }
  const objects = []
  for (const [token, colon] of text.matchAll(/"(?:[^"\\]|\\.)*"(\s*:)?|[{}]/g)) {
    if (token === '{') objects.push(new Set())
    else if (token === '}') objects.pop()
    else if (colon) {
      const key = JSON.parse(token.slice(0, -colon.length))
      const keys = objects.at(-1)
      if (keys.has(key)) throw new Error('Duplicate JSON key')
      keys.add(key)
    }
  }
  return value
}

// Use the installing client's parser, including defaults and its treatment of unknown fields.
// Keep the full warning-free object available for review and hash exactly what the client hashes.
export async function pluginReader(client, appVersion) {
  const [{ parseManifest }, { isRelease, manifestSha256, packageSha256 }] = await Promise.all([
    client.load('src/agent-host/plugins/manifest.ts'),
    client.load('src/agent-host/plugins/market-review.ts'),
  ])
  function normalize(raw, version) {
    parseUniqueJSON(raw)
    const manifest = parseManifest(raw.toString('utf8'), appVersion, true)
    if (!isRelease(version) || version !== manifest.version) throw new Error('Invalid or mismatched plugin version')
    if (manifest.kettu?.native) throw new Error('Native plugins use their own release channel')
    const { warnings, ...normalizedManifest } = manifest
    return { normalizedManifest, manifestSha256: manifestSha256(manifest) }
  }
  return { normalize, packageSha256 }
}
