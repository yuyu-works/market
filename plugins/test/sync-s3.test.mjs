import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import test from 'node:test'
import { loadPlugin } from '../test-support/harness.mjs'

const FETCH_LIMIT_BYTES = 256 * 1024

function sha256Node(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function hmacNode(key, msg) {
  return createHmac('sha256', key).update(msg, 'utf8').digest()
}

function awsEncodeNode(str, encodeSlash) {
  return encodeURIComponent(str)
    .replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%2F/g, encodeSlash ? '%2F' : '/')
}

/**
 * Verifies an incoming AWS SigV4 Authorization header against Node's native node:crypto
 * and asserts Kettu's sandbox transport limits (no forbidden host header, <= 256 KiB body).
 */
function verifySigV4(req, { accessKeyId, secretAccessKey, region, sessionToken }) {
  const auth = req.headers['authorization']
  assert.ok(auth, 'Missing Authorization header')
  assert.equal(req.headers['host'], undefined, 'Forbidden "host" header must not be passed to network.fetch')

  const rawBody = req.raw ?? ''
  assert.ok(
    Buffer.byteLength(rawBody, 'utf8') <= FETCH_LIMIT_BYTES,
    `Request body exceeds Kettu 256 KiB fetch cap (${Buffer.byteLength(rawBody, 'utf8')} bytes)`,
  )

  const match =
    /^AWS4-HMAC-SHA256 Credential=([^/]+)\/(\d{8})\/([^/]+)\/s3\/aws4_request, SignedHeaders=([^,]+), Signature=([0-9a-f]{64})$/.exec(
      auth,
    )
  assert.ok(match, `Invalid Authorization header format: ${auth}`)
  const [, ak, dateStamp, reqRegion, signedHeadersStr, sig] = match
  assert.equal(ak, accessKeyId, 'AccessKeyId mismatch')
  assert.equal(reqRegion, region, 'Signing region mismatch')

  const amzDate = req.headers['x-amz-date']
  assert.ok(amzDate && amzDate.startsWith(dateStamp + 'T'), 'x-amz-date must match credential dateStamp')
  const payloadHash = sha256Node(rawBody)
  assert.equal(req.headers['x-amz-content-sha256'], payloadHash, 'Payload SHA-256 mismatch')

  if (sessionToken) {
    assert.equal(req.headers['x-amz-security-token'], sessionToken, 'STS token header mismatch')
  }

  const parsed = new URL(req.url)
  const canonicalUri = parsed.pathname
    .split('/')
    .map((seg) => awsEncodeNode(decodeURIComponent(seg), true))
    .join('/')

  const queryPairs = []
  for (const [k, v] of parsed.searchParams.entries()) {
    queryPairs.push([awsEncodeNode(k, true), awsEncodeNode(v, true)])
  }
  queryPairs.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])))
  const canonicalQuery = queryPairs.map(([k, v]) => `${k}=${v}`).join('&')

  const signedHeaders = signedHeadersStr.split(';')
  assert.ok(signedHeaders.includes('host'), 'SigV4 SignedHeaders must include host')
  assert.ok(signedHeaders.includes('x-amz-date'), 'SigV4 SignedHeaders must include x-amz-date')
  assert.ok(signedHeaders.includes('x-amz-content-sha256'), 'SigV4 SignedHeaders must include x-amz-content-sha256')

  const canonicalHeaders =
    signedHeaders
      .map((name) => {
        const val = name === 'host' ? parsed.host : req.headers[name]
        assert.notEqual(val, undefined, `Signed header "${name}" missing`)
        return `${name}:${String(val).trim().replace(/\s+/g, ' ')}`
      })
      .join('\n') + '\n'

  const canonicalRequest = [
    req.method,
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeadersStr,
    payloadHash,
  ].join('\n')

  const scope = `${dateStamp}/${region}/s3/aws4_request`
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Node(canonicalRequest)].join('\n')

  const kDate = hmacNode(Buffer.from('AWS4' + secretAccessKey, 'utf8'), dateStamp)
  const kRegion = hmacNode(kDate, region)
  const kService = hmacNode(kRegion, 's3')
  const kSigning = hmacNode(kService, 'aws4_request')
  const expectedSig = hmacNode(kSigning, stringToSign).toString('hex')

  assert.equal(sig, expectedSig, 'AWS SigV4 signature verification failed')
}

function createMockS3(opts = {}) {
  const bucket = opts.bucket ?? 'kettu-vault'
  const style = opts.style ?? 'path'
  const accessKeyId = opts.accessKeyId ?? 'AKIA_TEST_KEY_12345'
  const secretAccessKey = opts.secretAccessKey ?? 'SECRET_TEST_KEY_abc/123+xyz='
  const region = opts.region ?? 'auto'
  const sessionToken = opts.sessionToken ?? null
  const bucketMissing = opts.bucketMissing ?? false
  const rejectIfMatchWith501 = opts.rejectIfMatchWith501 ?? false
  let failNextIfMatchOnce = opts.failNextIfMatchOnce ?? false
  /** What the server does with `If-Match` and `If-None-Match`: 'checks', 'refuses' or 'ignores' them. */
  const conditions = opts.conditions ?? 'checks'

  /** @type {Map<string, { body: string; etag: string }>} */
  const objects = new Map()
  let etagCounter = 1

  const escapeXml = (str) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')

  function extractKey(parsedUrl) {
    const rawPath = decodeURIComponent(parsedUrl.pathname).replace(/^\/+/, '')
    if (style === 'virtual-hosted') return { reqBucket: bucket, key: rawPath }
    const slash = rawPath.indexOf('/')
    if (slash === -1) return { reqBucket: rawPath, key: '' }
    return { reqBucket: rawPath.slice(0, slash), key: rawPath.slice(slash + 1) }
  }

  function respond(res) {
    const bodyText = typeof res.body === 'string' ? res.body : JSON.stringify(res.body ?? '')
    assert.ok(
      Buffer.byteLength(bodyText, 'utf8') <= FETCH_LIMIT_BYTES,
      `Response body exceeds Kettu 256 KiB fetch cap (${Buffer.byteLength(bodyText, 'utf8')} bytes)`,
    )
    return res
  }

  function fetch(req) {
    verifySigV4(req, { accessKeyId, secretAccessKey, region, sessionToken })
    const parsedUrl = new URL(req.url)
    const { reqBucket, key } = extractKey(parsedUrl)

    if (bucketMissing || reqBucket !== bucket) {
      return respond({
        status: 404,
        body: '<?xml version="1.0" encoding="UTF-8"?><Error><Code>NoSuchBucket</Code><Message>The specified bucket does not exist</Message></Error>',
      })
    }

    if (req.method === 'GET' && key === '' && parsedUrl.searchParams.get('list-type') === '2') {
      const prefix = parsedUrl.searchParams.get('prefix') ?? ''
      const maxKeys = Math.max(1, Number(parsedUrl.searchParams.get('max-keys') ?? '100'))
      const token = parsedUrl.searchParams.get('continuation-token')
      const allKeys = [...objects.keys()].filter((k) => k.startsWith(prefix)).sort()
      const start = token ? Number(token) : 0
      const page = allKeys.slice(start, start + maxKeys)
      const isTruncated = start + page.length < allKeys.length
      const nextToken = isTruncated ? String(start + page.length) : ''
      const contents = page.map((k) => `<Contents><Key>${escapeXml(k)}</Key></Contents>`).join('')
      const xml =
        `<?xml version="1.0" encoding="UTF-8"?>` +
        `<ListBucketResult>` +
        `<Name>${escapeXml(bucket)}</Name>` +
        `<IsTruncated>${isTruncated ? 'true' : 'false'}</IsTruncated>` +
        (isTruncated ? `<NextContinuationToken>${nextToken}</NextContinuationToken>` : '') +
        contents +
        `</ListBucketResult>`
      return respond({ status: 200, headers: { 'content-type': 'application/xml' }, body: xml })
    }

    if (req.method === 'GET') {
      const found = objects.get(key)
      if (!found) {
        return respond({
          status: 404,
          body: '<?xml version="1.0" encoding="UTF-8"?><Error><Code>NoSuchKey</Code><Message>The specified key does not exist.</Message></Error>',
        })
      }
      return respond({ status: 200, headers: { etag: found.etag }, body: found.body })
    }

    if (req.method === 'PUT') {
      const ifMatch = req.headers['if-match']
      if (ifMatch !== undefined && conditions !== 'ignores') {
        if (rejectIfMatchWith501 || conditions === 'refuses') {
          return respond({
            status: 501,
            body: '<?xml version="1.0" encoding="UTF-8"?><Error><Code>NotImplemented</Code><Message>If-Match is not implemented</Message></Error>',
          })
        }
        const current = objects.get(key)
        if (failNextIfMatchOnce) {
          failNextIfMatchOnce = false
          if (current) current.etag = `"http-etag-concurrent-${etagCounter++}"`
          return respond({
            status: 412,
            body: '<?xml version="1.0" encoding="UTF-8"?><Error><Code>PreconditionFailed</Code><Message>Precondition failed</Message></Error>',
          })
        }
        if (!current || current.etag !== ifMatch) {
          return respond({
            status: 412,
            body: '<?xml version="1.0" encoding="UTF-8"?><Error><Code>PreconditionFailed</Code><Message>ETag mismatch</Message></Error>',
          })
        }
      }
      if (req.headers['if-none-match'] === '*' && conditions !== 'ignores') {
        if (conditions === 'refuses') {
          return respond({
            status: 501,
            body: '<Error><Code>NotImplemented</Code><Message>If-None-Match is not implemented</Message></Error>',
          })
        }
        if (objects.has(key)) {
          return respond({ status: 412, body: '<Error><Code>PreconditionFailed</Code></Error>' })
        }
      }
      const etag = `"http-etag-${etagCounter++}"`
      objects.set(key, { body: req.raw ?? '', etag })
      return respond({ status: 200, headers: { etag }, body: '' })
    }

    if (req.method === 'DELETE') {
      objects.delete(key)
      return respond({ status: 204, body: '' })
    }

    return respond({ status: 405, body: 'MethodNotAllowed' })
  }

  return {
    objects,
    fetch,
    credentials: { accessKeyId, secretAccessKey, sessionToken },
    triggerNextIfMatch412() {
      failNextIfMatchOnce = true
    },
  }
}

test('sync-s3: empty bucket status, put/get/list/delete lifecycle, optimistic concurrency, and resetVault', async () => {
  const s3 = createMockS3({ bucket: 'kettu-vault', region: 'auto', style: 'path' })
  const plugin = loadPlugin('sync-s3', {
    settings: {
      endpoint: 'https://acc123.r2.cloudflarestorage.com',
      bucket: 'kettu-vault',
      region: 'auto',
      prefix: '/kettu-sync/',
      addressStyle: 'auto',
    },
    secrets: {
      accessKeyId: s3.credentials.accessKeyId,
      secretAccessKey: s3.credentials.secretAccessKey,
    },
    fetch: s3.fetch,
  })

  const initial = await plugin.hook('sync.getStatus', {})
  assert.deepEqual(initial, {
    generation: 1,
    nextRevision: 1,
    itemCount: 0,
    usedBytes: 0,
    quotaBytes: null,
  })

  const b64A = Buffer.from('ciphertext-settings-payload-A').toString('base64')
  const put1 = await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'general',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: b64A,
    deviceId: 'dev-win',
  })
  assert.equal(put1.ok, true)
  assert.equal(put1.revision, 1)
  assert.equal(put1.sizeBytes, Buffer.from('ciphertext-settings-payload-A').length)

  const dup = await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'general',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: b64A,
  })
  assert.deepEqual(dup, {
    ok: false,
    conflict: true,
    currentEtag: put1.etag,
    currentRevision: 1,
  })

  const b64B = Buffer.from('ciphertext-settings-payload-B-updated').toString('base64')
  const put2 = await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'general',
    generation: 1,
    expectedEtag: put1.etag,
    schemaVersion: 1,
    ciphertextBase64: b64B,
    deviceId: 'dev-mac',
  })
  assert.equal(put2.ok, true)
  assert.equal(put2.revision, 2)

  const b64Skill = Buffer.from('ciphertext-skill-payload').toString('base64')
  const putSkill = await plugin.hook('sync.putItem', {
    domain: 'skills',
    itemId: 'review/SKILL.md',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 2,
    ciphertextBase64: b64Skill,
    deviceId: 'dev-mac',
  })
  assert.equal(putSkill.ok, true)
  assert.equal(putSkill.revision, 3)

  const page1 = await plugin.hook('sync.listItems', { sinceRevision: 0, limit: 1 })
  assert.equal(page1.hasMore, true)
  assert.equal(page1.items.length, 1)
  assert.equal(page1.latestRevision, 2)

  const page2 = await plugin.hook('sync.listItems', { sinceRevision: page1.latestRevision, limit: 10 })
  assert.equal(page2.hasMore, false)
  assert.equal(page2.items.length, 1)
  assert.equal(page2.items[0].itemId, 'review/SKILL.md')

  const fetched = await plugin.hook('sync.getItem', { domain: 'skills', itemId: 'review/SKILL.md' })
  assert.equal(fetched.ciphertextBase64, b64Skill)

  const missingAnswers = await plugin.emit('sync.getItem', { domain: 'skills', itemId: 'missing' })
  assert.deepEqual(missingAnswers, [null])

  const delOk = await plugin.hook('sync.deleteItem', {
    domain: 'skills',
    itemId: 'review/SKILL.md',
    generation: 1,
    expectedEtag: putSkill.etag,
  })
  assert.equal(delOk.ok, true)
  assert.equal(delOk.revision, 4)

  const deletedObj = await plugin.hook('sync.getItem', { domain: 'skills', itemId: 'review/SKILL.md' })
  assert.equal(deletedObj.deleted, true)
  assert.equal(deletedObj.ciphertextBase64, '')

  const reset = await plugin.hook('sync.resetVault', {})
  assert.equal(reset.generation, 2)
  assert.equal(reset.nextRevision, 1)
  assert.deepEqual([...s3.objects.keys()], ['kettu-sync/manifest.json'])
})

test('sync-s3: transparent chunking supports 650 KB Base64 payloads under 256 KiB fetch cap', async () => {
  const s3 = createMockS3({ bucket: 'big-bucket', region: 'us-east-1', style: 'path' })
  const plugin = loadPlugin('sync-s3', {
    settings: {
      endpoint: 'http://127.0.0.1:9000',
      bucket: 'big-bucket',
      region: 'us-east-1',
      prefix: 'vault',
      addressStyle: 'path',
    },
    secrets: {
      accessKeyId: s3.credentials.accessKeyId,
      secretAccessKey: s3.credentials.secretAccessKey,
    },
    fetch: s3.fetch,
  })

  const rawBytes = Buffer.alloc(487_500)
  for (let i = 0; i < rawBytes.length; i++) rawBytes[i] = (i * 31 + 17) & 0xff
  const largeB64 = rawBytes.toString('base64')

  const put = await plugin.hook('sync.putItem', {
    domain: 'workflows',
    itemId: 'huge-bundle',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: largeB64,
  })
  assert.equal(put.ok, true)
  assert.equal(put.sizeBytes, rawBytes.length)

  const chunkKeys = [...s3.objects.keys()].filter((k) => k.startsWith('vault/chunks/'))
  assert.equal(chunkKeys.length, Math.ceil(largeB64.length / 180000))

  const fetched = await plugin.hook('sync.getItem', { domain: 'workflows', itemId: 'huge-bundle' })
  assert.equal(fetched.ciphertextBase64, largeB64)

  const del = await plugin.hook('sync.deleteItem', {
    domain: 'workflows',
    itemId: 'huge-bundle',
    generation: 1,
    expectedEtag: put.etag,
  })
  assert.equal(del.ok, true)
  assert.equal([...s3.objects.keys()].filter((k) => k.startsWith('vault/chunks/')).length, 0)
})

test('sync-s3: Virtual-Hosted Style auto-detection, STS token, 412 retry, 501 fallback, and NoSuchBucket', async () => {
  const s3 = createMockS3({
    bucket: 'my-kettu-bucket',
    region: 'oss-cn-hangzhou',
    style: 'virtual-hosted',
    sessionToken: 'STS_SESSION_TOKEN_XYZ',
  })
  const plugin = loadPlugin('sync-s3', {
    locale: 'zh-CN',
    settings: {
      endpoint: 'https://my-kettu-bucket.oss-cn-hangzhou.aliyuncs.com',
      bucket: 'my-kettu-bucket',
      region: 'oss-cn-hangzhou',
      prefix: 'kettu',
      addressStyle: 'auto',
    },
    secrets: {
      accessKeyId: s3.credentials.accessKeyId,
      secretAccessKey: s3.credentials.secretAccessKey,
      sessionToken: s3.credentials.sessionToken,
    },
    fetch: s3.fetch,
  })

  const actionRes = await plugin.hook('view.action', { view: 'status', action: 'test', params: {}, locale: 'zh-CN' })
  assert.ok(actionRes.notice && actionRes.notice.includes('连接成功'))
  assert.ok(plugin.requests[0].url.startsWith('https://my-kettu-bucket.oss-cn-hangzhou.aliyuncs.com/?'))

  const viewData = await plugin.hook('view.data', { view: 'status', params: {}, locale: 'zh-CN' })
  assert.equal(viewData.title, 'S3 对象存储同步')
  assert.equal(viewData.badges[0].tone, 'success')
  assert.equal(viewData.fields.find((f) => f.label === '寻址风格').value, '虚拟主机风格（自动）')

  // 412 manifest retry
  await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'a',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('one').toString('base64'),
  })
  s3.triggerNextIfMatch412()
  const after412 = await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'b',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('two').toString('base64'),
  })
  assert.equal(after412.ok, true)
  assert.equal(after412.revision, 2)

  // 501 fallback
  const s3NoCond = createMockS3({
    bucket: 'legacy-bucket',
    region: 'us-east-1',
    style: 'path',
    rejectIfMatchWith501: true,
  })
  const plugin501 = loadPlugin('sync-s3', {
    settings: { endpoint: 'https://s3.us-east-1.amazonaws.com', bucket: 'legacy-bucket', region: 'us-east-1' },
    secrets: {
      accessKeyId: s3NoCond.credentials.accessKeyId,
      secretAccessKey: s3NoCond.credentials.secretAccessKey,
    },
    fetch: s3NoCond.fetch,
  })
  await plugin501.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'x',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('first').toString('base64'),
  })
  const after501 = await plugin501.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'y',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('second').toString('base64'),
  })
  assert.equal(after501.ok, true)

  // NoSuchBucket
  const s3Missing = createMockS3({ bucket: 'missing-bucket', bucketMissing: true })
  const pluginMissing = loadPlugin('sync-s3', {
    settings: { endpoint: 'https://acc123.r2.cloudflarestorage.com', bucket: 'missing-bucket', region: 'auto' },
    secrets: {
      accessKeyId: s3Missing.credentials.accessKeyId,
      secretAccessKey: s3Missing.credentials.secretAccessKey,
    },
    fetch: s3Missing.fetch,
  })
  await assert.rejects(() => pluginMissing.hook('sync.getStatus', {}), /NoSuchBucket/)
  const check = await pluginMissing.hook('view.action', { view: 'status', action: 'test', params: {}, locale: 'en' })
  assert.ok(check.error && check.error.includes('NoSuchBucket'))
})

test('sync-s3: versioned envelopes preserve committed data on 412 conflict and clean up candidates', async () => {
  const s3 = createMockS3({ bucket: 'kettu-vault', region: 'auto', style: 'path' })
  const baseOpts = {
    settings: {
      endpoint: 'https://acc123.r2.cloudflarestorage.com',
      bucket: 'kettu-vault',
      region: 'auto',
      prefix: 'kettu-sync',
    },
    secrets: {
      accessKeyId: s3.credentials.accessKeyId,
      secretAccessKey: s3.credentials.secretAccessKey,
    },
  }

  const deviceA = loadPlugin('sync-s3', { ...baseOpts, fetch: s3.fetch })
  const b64V1 = Buffer.from('committed-v1').toString('base64')
  const put1 = await deviceA.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'shared',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: b64V1,
    deviceId: 'dev-a',
  })
  assert.equal(put1.ok, true)

  // Simulate Device A committing v2 right before Device B's manifest PUT lands (412 race).
  const b64V2A = Buffer.from('committed-v2-from-device-A').toString('base64')
  const b64V2B = Buffer.from('uncommitted-v2-from-device-B').toString('base64')
  let intercepted = false
  let put2AResult = null
  const deviceB = loadPlugin('sync-s3', {
    ...baseOpts,
    fetch: async (req) => {
      if (!intercepted && req.method === 'PUT' && req.url.includes('/manifest.json')) {
        intercepted = true
        put2AResult = await deviceA.hook('sync.putItem', {
          domain: 'settings',
          itemId: 'shared',
          generation: 1,
          expectedEtag: put1.etag,
          schemaVersion: 1,
          ciphertextBase64: b64V2A,
          deviceId: 'dev-a',
        })
      }
      return s3.fetch(req)
    },
  })

  const conflictRes = await deviceB.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'shared',
    generation: 1,
    expectedEtag: put1.etag,
    schemaVersion: 1,
    ciphertextBase64: b64V2B,
    deviceId: 'dev-b',
  })
  assert.equal(put2AResult?.ok, true)
  assert.deepEqual(conflictRes, {
    ok: false,
    conflict: true,
    currentEtag: put2AResult.etag,
    currentRevision: 2,
  })

  // Device A's committed ciphertext must remain intact and Device B's candidate must be cleaned up.
  const fetched = await deviceA.hook('sync.getItem', { domain: 'settings', itemId: 'shared' })
  assert.equal(fetched.etag, put2AResult.etag)
  assert.equal(fetched.ciphertextBase64, b64V2A)
  const itemKeys = [...s3.objects.keys()].filter((k) => k.startsWith('kettu-sync/items/'))
  assert.equal(itemKeys.length, 1, 'Only the committed version envelope should remain')
})

test('sync-s3: enforces generation, weak ETags, envelope bounds, input validation, and secret redaction', async () => {
  const s3 = createMockS3({ bucket: 'kettu-vault', region: 'us-east-1', style: 'path' })
  const plugin = loadPlugin('sync-s3', {
    settings: {
      endpoint: 'https://s3.us-east-1.amazonaws.com',
      bucket: 'kettu-vault',
      region: 'us-east-1',
      prefix: 'vault',
    },
    secrets: {
      accessKeyId: s3.credentials.accessKeyId,
      secretAccessKey: s3.credentials.secretAccessKey,
    },
    fetch: s3.fetch,
  })

  // Generation mismatch after resetVault rejects stale puts and deletes
  const p1 = await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'k1',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('one').toString('base64'),
  })
  assert.equal(p1.ok, true)
  const reset = await plugin.hook('sync.resetVault', {})
  assert.equal(reset.generation, 2)
  await assert.rejects(
    () =>
      plugin.hook('sync.putItem', {
        domain: 'settings',
        itemId: 'stale',
        generation: 1,
        expectedEtag: null,
        schemaVersion: 1,
        ciphertextBase64: Buffer.from('stale').toString('base64'),
      }),
    /generation mismatch/i,
  )
  assert.equal(
    (await plugin.hook('sync.deleteItem', {
        domain: 'settings',
        itemId: 'k1',
        generation: 1,
        expectedEtag: p1.etag,
      })).reason,
    'vault_generation_mismatch',
  )

  // Weak HTTP ETag on manifest.json skips If-Match instead of looping 412
  const manifestObj = s3.objects.get('vault/manifest.json')
  manifestObj.etag = 'W/"weak-etag-1"'
  const p2 = await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'after-weak',
    generation: 2,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('ok-after-weak').toString('base64'),
  })
  assert.equal(p2.ok, true)

  // Tampered item envelope (etag mismatch & absurd chunkCount) rejected
  const itemKey = [...s3.objects.keys()].find((k) => k.startsWith('vault/items/'))
  const origEnvelope = s3.objects.get(itemKey)
  s3.objects.set(itemKey, {
    ...origEnvelope,
    body: JSON.stringify({ ...JSON.parse(origEnvelope.body), etag: '"tampered"' }),
  })
  await assert.rejects(() => plugin.hook('sync.getItem', { domain: 'settings', itemId: 'after-weak' }), /ETag mismatch/)

  s3.objects.set(itemKey, {
    ...origEnvelope,
    body: JSON.stringify({
      v: 1,
      domain: 'settings',
      itemId: 'after-weak',
      etag: p2.etag,
      chunked: true,
      etagTag: '0123456789abcdef',
      chunkCount: 999999,
    }),
  })
  await assert.rejects(() => plugin.hook('sync.getItem', { domain: 'settings', itemId: 'after-weak' }), /Invalid chunk/)

  // Corrupt/captive-portal {} manifest rejected instead of treated as empty vault
  s3.objects.set('vault/manifest.json', { body: '{}', etag: '"portal"' })
  await assert.rejects(() => plugin.hook('sync.getStatus', {}), /Corrupt S3 sync manifest/)

  // Input validation (path traversal, CRLF headers, invalid URL/port, mismatched virtual-hosted)
  const makeBad = (settings, secrets = {}) =>
    loadPlugin('sync-s3', {
      settings: {
        endpoint: 'https://s3.us-east-1.amazonaws.com',
        bucket: 'kettu-vault',
        region: 'us-east-1',
        ...settings,
      },
      secrets: {
        accessKeyId: 'AKIAVALID',
        secretAccessKey: 'SECRETVALID',
        ...secrets,
      },
      fetch: s3.fetch,
    })

  await assert.rejects(() => makeBad({ prefix: 'a/../escape' }).hook('sync.getStatus', {}), /\.\./)
  await assert.rejects(() => makeBad({ bucket: '../bad' }).hook('sync.getStatus', {}), /Invalid S3 Bucket/)
  await assert.rejects(() => makeBad({ region: 'us-east-1\r\nX: y' }).hook('sync.getStatus', {}), /Invalid S3 Region/)
  await assert.rejects(
    () => makeBad({}, { accessKeyId: 'AKIA\nINJECT' }).hook('sync.getStatus', {}),
    /Invalid S3 Access Key ID/,
  )
  await assert.rejects(
    () => makeBad({}, { sessionToken: 'tok\r\nval' }).hook('sync.getStatus', {}),
    /Invalid S3 Session Token/,
  )
  await assert.rejects(
    () => makeBad({ addressStyle: 'virtual-hosted' }).hook('sync.getStatus', {}),
    /Virtual-hosted addressing/,
  )
  await assert.rejects(
    () => makeBad({ endpoint: 'https://s3.us-east-1.amazonaws.com:0443' }).hook('sync.getStatus', {}),
    /Invalid port/,
  )
  await assert.rejects(
    () => makeBad({ endpoint: 'https://s3.us-east-1.amazonaws.com/?foo=bar' }).hook('sync.getStatus', {}),
    /query strings/i,
  )

  // S3 error XML fallback redacts AWSAccessKeyId
  const leakPlugin = loadPlugin('sync-s3', {
    settings: { endpoint: 'https://s3.us-east-1.amazonaws.com', bucket: 'kettu-vault', region: 'us-east-1' },
    secrets: { accessKeyId: 'AKIA_SUPER_SECRET_ID', secretAccessKey: 'SECRET' },
    fetch: () => ({
      status: 403,
      body: '<Error><Code>InvalidAccessKeyId</Code><AWSAccessKeyId>AKIA_SUPER_SECRET_ID</AWSAccessKeyId></Error>',
    }),
  })
  await assert.rejects(
    () => leakPlugin.hook('sync.getStatus', {}),
    (err) => typeof err?.message === 'string' && /InvalidAccessKeyId/.test(err.message) && !err.message.includes('AKIA_SUPER_SECRET_ID'),
  )
})

/**
 * Computers with the same empty storage. A test can act around the next upload of the manifest or of an
 * item and before each read of an item, answer reads of the manifest itself, and change what the storage
 * lists.
 */
function twoDevices(conditions) {
  const store = createMockS3({ conditions })
  const acts = { manifest: null, item: null, read: null }
  const reads = { left: 0, answer: null }
  const lists = { count: 0, timeoutMs: 0, isRefused: false, hidden: [], before: null }
  let previous = null
  const load = () => {
    const device = loadPlugin('sync-s3', {
      settings: { endpoint: 'http://127.0.0.1:9000', bucket: 'kettu-vault', region: 'auto', prefix: '', addressStyle: 'path' },
      secrets: { accessKeyId: store.credentials.accessKeyId, secretAccessKey: store.credentials.secretAccessKey },
      fetch: async (req) => {
        const isManifest = new URL(req.url).pathname.endsWith('/manifest.json')
        if (reads.left > 0 && req.method === 'GET' && isManifest) {
          reads.left--
          return reads.answer
        }
        if (new URL(req.url).searchParams.has('list-type')) {
          lists.count++
          lists.timeoutMs = req.timeoutMs
          if (lists.before) await lists.before(device)
          if (lists.isRefused) return { status: 403, body: '' }
          const answer = await store.fetch(req)
          return { ...answer, body: lists.hidden.reduce((body, name) => body.replace(name, ''), answer.body) }
        }
        if (acts.read && req.method === 'GET' && !isManifest) await acts.read(device)
        if (req.method !== 'PUT') return store.fetch(req)
        if (isManifest) previous = store.objects.get('manifest.json') ?? null
        // A condition is refused first, and the upload comes after that.
        const hasCondition = (req.headers['if-match'] ?? req.headers['if-none-match']) !== undefined
        const kind = isManifest ? 'manifest' : 'item'
        const act = acts[kind]
        if (!act || (conditions === 'refuses' && hasCondition)) return store.fetch(req)
        acts[kind] = null
        return act(() => store.fetch(req))
      },
    })
    return device
  }
  const readsManifestAs = (answer, times) => void Object.assign(reads, { left: times, answer })
  const missing = { status: 404, body: '<Error><Code>NoSuchKey</Code></Error>' }
  return {
    a: load(),
    b: load(),
    load,
    lists,
    stored: store.objects,
    onNextManifest: (act) => void (acts.manifest = act),
    onNextItem: (act) => void (acts.item = act),
    onItemReads: (act) => void (acts.read = act),
    readsManifestAs,
    /** Shows the manifest as it was before the last upload. */
    readsLate: (times) =>
      readsManifestAs(previous ? { status: 200, headers: { etag: previous.etag }, body: previous.body } : missing, times),
  }
}

const upload = (itemId, text) => ({
  domain: 'settings',
  itemId,
  generation: 1,
  expectedEtag: null,
  ifNoneMatch: '*',
  schemaVersion: 1,
  ciphertextBase64: Buffer.from(text).toString('base64'),
})

for (const conditions of ['checks', 'refuses', 'ignores']) {
  test(`sync-s3: the first uploads of two computers both stay (server ${conditions} conditions)`, async () => {
    for (const sameItem of [true, false]) {
      const { a, b, onNextManifest } = twoDevices(conditions)
      let second
      // Both have read that nothing is there. The first upload lands, then the second one, and only
      // then does the first computer go on.
      onNextManifest(async (sendFirst) => {
        let landed
        const both = new Promise((resolve) => (landed = resolve))
        onNextManifest(async (sendSecond) => {
          const answer = await sendFirst()
          const late = await sendSecond()
          landed(answer)
          return late
        })
        second = b.hook('sync.putItem', upload(sameItem ? 'theme' : 'other', 'from b'))
        return both
      })
      const first = await a.hook('sync.putItem', upload('theme', 'from a'))
      second = await second
      const theme = await a.hook('sync.getItem', { domain: 'settings', itemId: 'theme' })
      const { items } = await a.hook('sync.listItems', { sinceRevision: 0 })
      if (sameItem) {
        // Exactly one of them is stored, and the other computer knows.
        assert.equal([first, second].filter((put) => put.ok).length, 1)
        assert.equal(theme.etag, (first.ok ? first : second).etag)
      } else {
        assert.deepEqual([first.ok, second.ok], [true, true])
        assert.deepEqual(items.map((item) => item.itemId).sort(), ['other', 'theme'])
      }
    }
  })
}

const contentOf = async (device) => {
  const item = await device.hook('sync.getItem', { domain: 'settings', itemId: 'theme' })
  return item ? Buffer.from(item.ciphertextBase64, 'base64').toString() : null
}
const contents = (stored) => [...stored.keys()].filter((key) => !key.endsWith('manifest.json'))
const list = async (device, sinceRevision = 0) =>
  Object.fromEntries((await device.hook('sync.listItems', { sinceRevision })).items.map((item) => [item.itemId, item]))
const names = async (device) => Object.keys(await list(device)).sort()
const nextRevision = async (device) => (await device.hook('sync.getStatus', {})).nextRevision
const change = (itemId, text, expectedEtag) => ({ ...upload(itemId, text), ifNoneMatch: undefined, expectedEtag })
const removal = (itemId, expectedEtag) => ({ domain: 'settings', itemId, generation: 1, expectedEtag })
/** So long after an upload, content that is not there is gone. */
const HOUR = 60 * 60_000
const putBack = (stored, files) => {
  stored.clear()
  for (const [name, file] of files) stored.set(name, file)
}

test('sync-s3: an item the manifest lists keeps its content, whatever became of the answer', async () => {
  const late = twoDevices('checks')
  late.onNextManifest(async (send) => {
    const answer = await send()
    late.readsLate(1)
    return answer
  })
  await late.a.hook('sync.putItem', upload('theme', 'from a'))
  assert.equal(await contentOf(late.b), 'from a')

  // An answer gets lost, and a gateway gives up on a server that goes on.
  for (const status of [504, 408]) {
    const lost = twoDevices('checks')
    lost.onNextManifest(async (send) => {
      await send()
      return { status, body: 'Timeout' }
    })
    await assert.rejects(lost.a.hook('sync.putItem', upload('theme', 'from a')), new RegExp(status))
    assert.equal(await contentOf(lost.b), 'from a')
  }

  // A gateway sends it twice, so the second one is refused.
  const twice = twoDevices('checks')
  const sendTwice = async (send) => {
    await send()
    return { status: 412, body: 'Precondition Failed' }
  }
  twice.onNextManifest(sendTwice)
  assert.equal((await twice.a.hook('sync.putItem', upload('theme', 'from a'))).ok, true)
  assert.equal(await contentOf(twice.b), 'from a')
  twice.onNextManifest(async (send) => {
    twice.readsManifestAs({ status: 500, body: 'Internal Server Error' }, 1)
    return sendTwice(send)
  })
  await assert.rejects(twice.a.hook('sync.putItem', upload('other', 'from a')), /500/)
  assert.equal(contents(twice.stored).length, 2)

  // Another computer saves its copy over it, and the next try is refused. Who has read the manifest in
  // between may still save it again.
  const { a, b, stored, onNextManifest } = twoDevices('ignores')
  let between
  onNextManifest(async (send) => {
    const answer = await send()
    between = stored.get('manifest.json')
    stored.delete('manifest.json')
    await b.hook('sync.putItem', upload('other', 'from b'))
    onNextManifest(async () => ({ status: 403, body: 'Forbidden' }))
    return answer
  })
  await assert.rejects(a.hook('sync.putItem', upload('theme', 'from a')), /403/)
  stored.set('manifest.json', between)
  assert.equal(await contentOf(b), 'from a')

  // Refused, so nothing lists it and nothing is left behind.
  const refused = twoDevices('checks')
  refused.onNextManifest(async () => ({ status: 403, body: 'Forbidden' }))
  await assert.rejects(refused.a.hook('sync.putItem', upload('theme', 'from a')), /403/)
  assert.deepEqual(contents(refused.stored), [])
})

test('sync-s3: reading an old copy after a write is no conflict', async () => {
  for (const conditions of ['ignores', 'refuses']) {
    const { a, b, readsLate } = twoDevices(conditions)
    for (const itemId of ['one', 'two']) await a.hook('sync.putItem', upload(itemId, 'v1'))
    readsLate(Infinity)
    let last = 0
    for (const itemId of ['three', 'four', 'five']) {
      const put = await a.hook('sync.putItem', upload(itemId, 'v1'))
      assert.equal(put.ok, true)
      last = put.revision
    }
    // Nor does it look like a vault that was reset, which would go back behind what the app has seen.
    assert.equal(await nextRevision(a), last + 1)
    readsLate(0)
    assert.deepEqual(await names(b), ['five', 'four', 'one', 'three', 'two'])
  }
})

test('sync-s3: reads the manifest again when uploading the content took long', async () => {
  const { a, b, onNextItem } = twoDevices('ignores')
  onNextItem(async (send) => {
    await a.advance(6_000)
    await b.hook('sync.putItem', upload('other', 'from b'))
    return send()
  })
  await a.hook('sync.putItem', upload('theme', 'from a'))
  assert.deepEqual(await names(b), ['other', 'theme'])
})

test('sync-s3: an upload gets through although another computer is faster several times', async () => {
  const { a, b, onNextManifest } = twoDevices('checks')
  let left = 4
  const isFaster = async (send) => {
    await b.hook('sync.putItem', upload(`b${left}`, 'v1'))
    if (--left > 0) onNextManifest(isFaster)
    return send()
  }
  onNextManifest(isFaster)
  assert.equal((await a.hook('sync.putItem', upload('mine', 'v1'))).ok, true)
  assert.deepEqual(await names(b), ['b1', 'b2', 'b3', 'b4', 'mine'])
})

test('sync-s3: a manifest that is missing while it is replaced does not count as an empty vault', async () => {
  const { a, b, stored, onNextManifest } = twoDevices('ignores')
  await a.hook('sync.putItem', upload('one', 'v1'))
  const { etag } = await a.hook('sync.putItem', upload('two', 'v1'))
  assert.equal(await nextRevision(b), 3)
  const finds = async () => {
    for (const [hook, request] of [
      ['sync.getStatus', {}],
      ['sync.getItem', { domain: 'settings', itemId: 'one' }],
      ['sync.putItem', upload('theirs', 'v1')],
      ['sync.deleteItem', removal('two', etag)],
    ]) {
      await assert.rejects(b.hook(hook, request), /manifest is missing; please sync again/)
    }
  }
  for (const itemId of ['three', 'four']) {
    onNextManifest(async (send) => {
      const file = stored.get('manifest.json')
      stored.delete('manifest.json')
      await finds()
      stored.set('manifest.json', file)
      return send()
    })
    await a.hook('sync.putItem', upload(itemId, 'v1'))
    await b.hook('sync.getStatus', {})
    await b.advance(61_000)
  }
  assert.equal((await b.hook('sync.putItem', upload('theirs', 'v1'))).ok, true)
  assert.deepEqual(await names(a), ['four', 'one', 'theirs', 'three', 'two'])
})

test('sync-s3: a computer that is new to a vault waits for a manifest that is being replaced', async () => {
  const { a, load, stored, lists, onNextManifest } = twoDevices('ignores')
  // A first upload that does not get through leaves content without a manifest. The next sync goes on.
  onNextManifest(async () => ({ status: 500, body: 'Internal Server Error' }))
  await assert.rejects(a.hook('sync.putItem', upload('one', 'v1')), /500/)
  assert.deepEqual([contents(stored).length, lists.count], [1, 0])
  for (const device of [a, load()]) assert.equal(await nextRevision(device), 1)

  for (const itemId of ['one', 'two']) await a.hook('sync.putItem', upload(itemId, 'v1'))
  const manifest = stored.get('manifest.json')
  stored.delete('manifest.json')
  const c = load()
  await assert.rejects(nextRevision(c), /manifest is missing; please sync again/)
  stored.set('manifest.json', manifest)
  assert.equal((await c.hook('sync.getStatus', {})).itemCount, 2)

  // When it stays away, or the server does not list what there is, this is a new vault.
  stored.delete('manifest.json')
  const d = load()
  await assert.rejects(nextRevision(d), /manifest is missing/)
  await d.advance(61_000)
  assert.equal(await nextRevision(d), 1)
  lists.isRefused = true
  assert.equal(await nextRevision(load()), 1)
})

test('sync-s3: a vault that was emptied, put back or reset still looks like it', async () => {
  const { a, b, load, stored } = twoDevices('checks')
  for (let round = 0; round < 2; round++) {
    await a.hook('sync.putItem', upload('one', 'v1'))
    stored.clear()
    await assert.rejects(nextRevision(a), /manifest is missing/)
    await a.advance(61_000)
    // The app has seen later revisions, so it asks before it uploads everything again.
    assert.equal(await nextRevision(a), 1)
    assert.equal(stored.size, 0)
  }

  // Somebody puts a backup back, to have the item again.
  await a.hook('sync.putItem', upload('one', 'v1'))
  const { etag } = await a.hook('sync.putItem', upload('two', 'v1'))
  const backup = [...stored]
  await a.hook('sync.deleteItem', removal('two', etag))
  await a.advance(61_000)
  assert.equal(await nextRevision(a), 4)
  putBack(stored, backup)
  assert.equal(await nextRevision(a), 3)
  assert.equal((await list(a)).two.deleted, false)

  // Another computer fills it again before this one syncs.
  const three = await a.hook('sync.putItem', upload('three', 'v1'))
  await a.hook('sync.putItem', upload('four', 'v1'))
  await a.hook('sync.deleteItem', removal('three', three.etag))
  await a.advance(61_000)
  stored.clear()
  await load().hook('sync.putItem', upload('other', 'v1'))
  assert.equal(await nextRevision(a), 2)

  await a.hook('sync.putItem', upload('old', 'v1'))
  const { generation } = await a.hook('sync.resetVault', {})
  await a.hook('sync.putItem', { ...upload('new', 'v1'), generation })
  assert.deepEqual(await names(b), ['new'])

  // The settings lead to another place now, where nothing is yet.
  stored.clear()
  await a.emit('settings.changed', {})
  assert.equal(await nextRevision(a), 1)
})

test('sync-s3: an item whose content is gone is named, and can be uploaded again', async () => {
  const { a, b, stored } = twoDevices('checks')
  const put = await a.hook('sync.putItem', upload('theme', 'v1'))
  for (const name of contents(stored)) stored.delete(name)
  // It may only not be there yet.
  await assert.rejects(contentOf(b), /content of settings\/theme to this computer yet/)
  assert.equal((await b.hook('sync.putItem', upload('theme', 'v2'))).ok, false)
  await b.advance(HOUR)
  // The app cannot open this. Given nothing, it would pass over the item and call the sync complete.
  const item = await b.hook('sync.getItem', { domain: 'settings', itemId: 'theme' })
  assert.deepEqual([item.etag, item.ciphertextBase64], [put.etag, 'AAAA'])
  const large = 'x'.repeat(150_000)
  assert.equal((await b.hook('sync.putItem', upload('theme', large))).ok, true)
  assert.equal(await contentOf(a), large)
  // One of its parts is enough.
  stored.delete(contents(stored).find((name) => name.includes('chunk')))
  await b.advance(HOUR)
  assert.equal((await b.hook('sync.deleteItem', removal('theme', put.etag))).ok, true)
})

test('sync-s3: a file that this computer cannot see for a while is not gone', async () => {
  // A gateway of its own, such as Alist, keeps the list of the folder for half an hour.
  const { a, b, stored } = twoDevices('ignores')
  await a.hook('sync.putItem', upload('theme', 'v1'))
  for (const name of contents(stored)) stored.delete(name)
  await b.advance(29 * 60_000)
  const mine = { ...upload('theme', 'mine'), expectedEtag: '"older"', ifNoneMatch: undefined }
  assert.equal((await b.hook('sync.putItem', mine)).ok, false)
  assert.equal((await b.hook('sync.deleteItem', removal('theme', '"older"'))).ok, false)
})

for (const [domain, expected] of [
  ['settings', 'error'],
  ['themes', 'blob_pending'],
  ['skills', 'blob_pending'],
  ['mcp', 'blob_pending'],
  ['workflows', 'blob_pending'],
  ['commands-roles', 'blob_pending'],
  ['plugins', 'blob_pending'],
  ['optional', 'blob_pending'],
  ['memory', 'blob_pending'],
  ['secrets', 'blob_pending'],
  ['hosts-network', 'blob_pending'],
  ['tasks-board', 'error'],
  ['client-prefs', 'error'],
]) {
  test(`sync-s3: missing ${domain} content with supportsBlobPending: ${expected}`, async () => {
    const { a, b, stored } = twoDevices('checks')
    const item = { ...upload('example', 'cloud content'), domain }
    await a.hook('sync.putItem', item)
    const [file] = contents(stored)
    const data = stored.get(file)
    assert.ok(data)
    stored.delete(file)
    const get = () => b.hook('sync.getItem', { domain, itemId: item.itemId, supportsBlobPending: true })
    if (expected === 'error') {
      await assert.rejects(get(), {
        message:
          `The S3 storage does not show the content of ${domain}/example to this computer yet. ` +
          'Sync goes on by itself in a while. ' +
          'If you use a gateway such as Alist, connect all your computers to the same one.',
      })
    } else {
      assert.equal(await get(), expected)
    }
    stored.set(file, data)
    assert.equal((await get()).ciphertextBase64, item.ciphertextBase64)
  })
}

test('sync-s3: only a caller that can retry one memory gets blob_pending', async () => {
  const { a, b, stored, onItemReads } = twoDevices('checks')
  const domain = 'memory'
  const get = (itemId) => b.hook('sync.getItem', { domain, itemId, supportsBlobPending: true })
  const first = { ...upload('note', 'x'.repeat(150_000)), domain }
  await a.hook('sync.putItem', first)
  const chunk = contents(stored).find((name) => name.includes('chunk'))
  const data = stored.get(chunk)
  assert.ok(data)
  stored.delete(chunk)
  const second = { ...upload('other', 'available'), domain }
  await a.hook('sync.putItem', second)
  assert.equal(await get('note'), 'blob_pending')
  assert.equal((await get('other')).ciphertextBase64, second.ciphertextBase64)
  const absent = { domain, itemId: 'absent', supportsBlobPending: true }
  assert.deepEqual(await b.emit('sync.getItem', absent), [null])
  await assert.rejects(b.hook('sync.getItem', { domain, itemId: 'note' }), /content of memory\/note to this computer yet/)
  stored.set(chunk, data)
  assert.equal((await get('note')).ciphertextBase64, first.ciphertextBase64)

  onItemReads(() => {
    throw new Error('connection failed')
  })
  await assert.rejects(get('note'), /connection failed/)
  onItemReads(null)
  const file = contents(stored).find((name) => !name.includes('chunk'))
  const item = stored.get(file)
  const envelope = JSON.parse(item.body)
  stored.set(file, { ...item, body: JSON.stringify({ ...envelope, etag: 'wrong' }) })
  await assert.rejects(get(envelope.itemId), /ETag mismatch/)
})

test('sync-s3: a sync stops for content that this computer cannot see yet, and a later one gets it', async () => {
  const { a, b, stored } = twoDevices('ignores')
  await a.hook('sync.putItem', upload('theme', 'v1'))
  const files = contents(stored).map((name) => [name, stored.get(name)])
  for (const [name] of files) stored.delete(name)
  await b.advance(29 * 60_000)
  // Named as gone, the app would not look for it any more. The message is shown to people.
  await assert.rejects(contentOf(b), /settings\/theme to this computer yet\. Sync goes on by itself in a while\. .* to the same one\.$/)
  for (const [name, file] of files) stored.set(name, file)
  assert.equal(await contentOf(b), 'v1')
})

test('sync-s3: reads the new version of an item that is replaced meanwhile', async () => {
  const { a, b, onItemReads } = twoDevices('checks')
  const { etag } = await a.hook('sync.putItem', upload('theme', 'v1'))
  await b.advance(61_000)
  onItemReads(async () => {
    onItemReads(null)
    await a.hook('sync.putItem', change('theme', 'v2', etag))
  })
  assert.equal(await contentOf(b), 'v2')
})

test('sync-s3: lists again what a slower write of another computer dropped', async () => {
  const { a, b, stored, readsLate } = twoDevices('ignores')
  await a.hook('sync.putItem', upload('kept', 'kept'))
  const { etag } = await a.hook('sync.putItem', upload('removed', 'removed'))
  // The other computer reads this copy, and saves it with its own change after two of the first one.
  const copy = stored.get('manifest.json')
  const mine = await a.hook('sync.putItem', upload('mine', 'from a'))
  const { revision } = await a.hook('sync.deleteItem', removal('removed', etag))
  stored.set('manifest.json', copy)
  const theirs = await b.hook('sync.putItem', upload('theirs', 'from b'))
  assert.equal(theirs.revision, mine.revision)

  // To the first computer nothing went back, which would look like a reset.
  assert.ok((await nextRevision(a)) > revision)
  const items = await list(b)
  assert.deepEqual(Object.keys(items).sort(), ['kept', 'mine', 'removed', 'theirs'])
  assert.deepEqual([items.mine.deleted, items.removed.deleted], [false, true])
  // It has read up to the revision that both used, so it gets the other item under a new one.
  assert.equal((await list(a, revision)).theirs.etag, theirs.etag)
  const mended = stored.get('manifest.json')
  await a.advance(61_000)
  await a.hook('sync.getStatus', {})
  assert.equal(stored.get('manifest.json'), mended)

  // Only a minute later it is clear that the server does not just show an older copy.
  await a.hook('sync.putItem', upload('last', 'from a'))
  const last = await a.hook('sync.deleteItem', removal('mine', mine.etag))
  stored.set('manifest.json', mended)
  assert.ok((await nextRevision(a)) > last.revision)
  assert.equal(stored.get('manifest.json'), mended)
  await a.advance(61_000)
  const next = await nextRevision(a)
  const now = await list(b)
  assert.deepEqual(Object.keys(now).sort(), ['kept', 'last', 'mine', 'removed', 'theirs'])
  assert.deepEqual([now.last.deleted, now.mine.deleted], [false, true])
  readsLate(1)
  assert.equal(await nextRevision(a), next)
})

test('sync-s3: an item that is deleted while the manifest has lost it does not come back', async () => {
  const { a, b, load, stored } = twoDevices('ignores')
  // 1.0.2 takes a manifest that is just being replaced for an empty vault, and starts one of its own.
  const startOver = () => {
    const manifest = JSON.parse(stored.get('manifest.json').body)
    stored.set('manifest.json', { etag: '"over"', body: JSON.stringify({ ...manifest, r: 1, i: {}, c: {} }) })
  }
  const { etag } = await a.hook('sync.putItem', upload('old', 'v1'))
  const listing = stored.get('manifest.json')
  startOver()
  assert.equal((await b.hook('sync.deleteItem', removal('old', etag))).ok, true)
  startOver()
  for (let n = 0; n < 2; n++) {
    await b.advance(61_000)
    await b.hook('sync.getStatus', {})
  }
  const { items } = await b.hook('sync.listItems', { sinceRevision: 0 })
  assert.deepEqual(items.filter((item) => !item.deleted), [])

  // Nor when a slower write brings back a manifest that lists it.
  const c = load()
  assert.equal((await c.hook('sync.deleteItem', removal('old', etag))).ok, true)
  stored.set('manifest.json', listing)
  await c.hook('sync.putItem', upload('other', 'v1'))
  const { old, other } = await list(c)
  assert.deepEqual([old.deleted, other.deleted], [true, false])
})

test('sync-s3: a computer that had read more than a slower write left does not take it for a reset', async () => {
  const { a, b, load, stored } = twoDevices('ignores')
  await a.hook('sync.putItem', upload('kept', 'kept'))
  const copy = stored.get('manifest.json')
  for (const itemId of ['one', 'two', 'three']) await a.hook('sync.putItem', upload(itemId, itemId))
  const c = load()
  const { latestRevision } = await c.hook('sync.listItems', { sinceRevision: 0 })
  stored.set('manifest.json', copy)
  const theirs = await b.hook('sync.putItem', upload('theirs', 'from b'))
  assert.ok((await nextRevision(c)) > latestRevision)
  assert.equal((await list(c, latestRevision)).theirs.etag, theirs.etag)
})

test('sync-s3: two computers that fill an empty vault at once see all of it', async () => {
  const checks = twoDevices('checks')
  checks.onNextManifest(async (send) => {
    await checks.a.hook('sync.putItem', upload('mine', 'from a'))
    return send()
  })
  await checks.b.hook('sync.putItem', upload('theirs', 'from b'))
  assert.deepEqual(await names(checks.b), ['mine', 'theirs'])

  const { a, b, stored } = twoDevices('ignores')
  await a.hook('sync.putItem', upload('mine', 'from a'))
  const { latestRevision } = await a.hook('sync.listItems', { sinceRevision: 0 })
  // The other one had read that there is no manifest.
  stored.delete('manifest.json')
  await b.hook('sync.putItem', upload('theirs', 'from b'))
  await a.hook('sync.getStatus', {})
  assert.deepEqual(Object.keys(await list(a, latestRevision)).sort(), ['mine', 'theirs'])
})

test('sync-s3: a sync finds what the manifest has lost', async () => {
  const large = 'x'.repeat(150_000)
  for (const canList of [true, false]) {
    const { a, b, load, stored, lists } = twoDevices('checks')
    lists.isRefused = !canList
    const v1 = {}
    for (const itemId of ['changed', 'gone', 'older', 'removed']) v1[itemId] = await a.hook('sync.putItem', upload(itemId, 'v1'))
    const contentOfV1 = (itemId) => [...stored].filter(([, { body }]) => JSON.parse(body).etag === v1[itemId].etag)
    const left = [...contentOfV1('older'), ...contentOfV1('removed')]
    for (const [key] of contentOfV1('gone')) stored.delete(key)
    const older = await a.hook('sync.putItem', change('older', 'v2', v1.older.etag))
    for (const [key, { body }] of [...stored]) if (JSON.parse(body).etag === older.etag) stored.delete(key)
    await a.hook('sync.deleteItem', removal('removed', v1.removed.etag))
    for (const [key, file] of left) stored.set(key, file)
    // Both of these are dropped by a slower write, which uses the revision of the first one again.
    const copy = stored.get('manifest.json')
    const changed = await b.hook('sync.putItem', change('changed', 'v2', v1.changed.etag))
    const added = await b.hook('sync.putItem', upload('added', large))
    stored.set('manifest.json', copy)
    const theirs = await load().hook('sync.putItem', upload('theirs', large))
    assert.equal(theirs.revision, changed.revision)
    const dropped = stored.get('manifest.json')

    const c = load()
    const before = await list(c)
    await c.hook('sync.getStatus', {})
    assert.equal(stored.get('manifest.json'), dropped, 'somebody may still be writing')
    await c.advance(61_000)
    const status = await c.hook('sync.getStatus', {})
    assert.equal(status.itemCount, canList ? 5 : 4)
    if (!canList) {
      assert.equal(stored.get('manifest.json'), dropped)
      await c.hook('sync.getStatus', {})
      assert.equal(lists.count, 1, 'nothing has changed since')
      continue
    }
    const items = await list(c)
    const read = async (itemId) => (await c.hook('sync.getItem', { domain: 'settings', itemId })).ciphertextBase64
    assert.deepEqual([items.changed.etag, items.added.etag], [changed.etag, added.etag])
    assert.equal(await read('changed'), upload('', 'v2').ciphertextBase64)
    assert.equal(await read('added'), upload('', large).ciphertextBase64)
    // Of these nothing is left, or only an older version. Every computer gets to see and name them.
    await c.advance(HOUR)
    for (const itemId of ['gone', 'older']) {
      assert.equal(items[itemId].etag, before[itemId].etag)
      assert.equal(await read(itemId), 'AAAA')
    }
    assert.equal(items.removed.deleted, true)
    // Who has read what was dropped gets all of it, also what had the same revision.
    assert.deepEqual(Object.keys(await list(c, added.revision)).sort(), ['added', 'changed', 'gone', 'older', 'theirs'])
    // Once is enough.
    await c.advance(61_000)
    await c.hook('sync.putItem', upload('another', 'v1'))
    await c.advance(61_000)
    for (let round = 0; round < 2; round++) await c.hook('sync.getStatus', {})
    assert.equal(lists.count, 2)
    const later = await list(c)
    for (const itemId of Object.keys(items)) assert.deepEqual(later[itemId], items[itemId])
    // What comes in several parts goes with all of them.
    assert.ok(contents(stored).some((name) => name.includes('chunk')))
    for (const { itemId, etag } of [added, theirs].map(({ etag }, i) => ({ itemId: ['added', 'theirs'][i], etag }))) {
      await c.hook('sync.putItem', change(itemId, 'v2', etag))
    }
    assert.ok(!contents(stored).some((name) => name.includes('chunk')))
  }
})

test('sync-s3: a search lists only what belongs into the vault, and does not hold up the sync', async () => {
  const { a, load, stored, onNextManifest, onItemReads } = twoDevices('checks')
  // An upload that is not listed yet: its computer may still find that somebody else has changed the item.
  await a.hook('sync.putItem', upload('kept', 'v1'))
  const b = load()
  await b.advance(61_000)
  onNextManifest(async (send) => {
    await b.hook('sync.getStatus', {})
    assert.deepEqual(await names(b), ['kept'])
    return send()
  })
  await a.advance(61_000)
  await a.hook('sync.putItem', upload('late', 'v1'))

  // Files of a vault from before a reset, of an item that was deleted long ago, and half a file.
  const [[key, { body }]] = [...stored].filter(([, file]) => JSON.parse(file.body).itemId === 'late')
  const old = JSON.parse(body)
  const digest = (text) => createHash('sha256').update(text).digest('hex')
  const tagOf = (etag) => digest(etag).slice(0, 16)
  const leave = (itemId, etag, updatedAt, text) => {
    const name = key.replace(digest('settings\0late'), digest('settings\0' + itemId)).replace(tagOf(old.etag), tagOf(etag))
    stored.set(name, { etag: '"left"', body: text ?? JSON.stringify({ ...old, itemId, etag, updatedAt }) })
  }
  leave('reset', old.etag.replace('-1-', '-7-'), old.updatedAt)
  leave('expired', old.etag.replace(/-2-/, '-1-'), old.updatedAt - 91 * 24 * 60 * 60 * 1000)
  leave('half', '"half"', 0, '{"v":1,"domain":"sett')
  // Another computer had uploaded a version under the same revision as the one that is lost.
  stored.delete(key)
  const other = old.etag.replace(/.{4}"$/, 'twin"')
  leave('late', other, old.updatedAt)
  // Of two versions the later one counts, whichever is found first.
  const versions = {}
  for (const itemId of ['x1', 'x2', 'x3', 'x4']) {
    const pair = (n) => [1, 2].map((revision) => old.etag.replace(/-2-.*/, `-${revision}-${n}"`))
    let n = 0
    while (tagOf(pair(n)[0]) < tagOf(pair(n)[1]) !== (itemId < 'x3')) n++
    versions[itemId] = pair(n)
    for (const etag of [...versions[itemId]].sort((one, two) => (tagOf(one) < tagOf(two) ? -1 : 1))) leave(itemId, etag, old.updatedAt)
  }
  let reads = 0
  const count = () => void reads++
  const c = load()
  await c.advance(200_000)
  // On a slow server the search goes on in the next sync.
  onItemReads(async (device) => {
    count()
    await device.advance(2_600)
  })
  await c.hook('sync.getStatus', {})
  assert.ok(reads < 10, `${reads} reads in one sync`)
  onItemReads(count)
  for (let round = 0; round < 2; round++) {
    await c.advance(61_000)
    await c.hook('sync.getStatus', {})
  }
  const items = await list(c)
  assert.deepEqual(Object.keys(items).sort(), ['kept', 'late', 'x1', 'x2', 'x3', 'x4'])
  for (const [itemId, [, etag]] of Object.entries(versions)) assert.equal(items[itemId].etag, etag)
  assert.equal(items.late.etag, other)
  // What does not belong there is not read again.
  await c.hook('sync.putItem', upload('another', 'v1'))
  await c.advance(61_000)
  reads = 0
  await c.hook('sync.getStatus', {})
  assert.equal(reads, 0)
})

test('sync-s3: a list that leaves files out does not mean that they are gone', async () => {
  const { a, load, stored, lists, onItemReads } = twoDevices('checks')
  for (const itemId of ['one', 'two']) await a.hook('sync.putItem', upload(itemId, 'v1'))
  lists.hidden = contents(stored)
  const saved = stored.get('manifest.json')
  let reads = 0
  onItemReads(() => void reads++)
  const c = load()
  await c.advance(61_000)
  await c.hook('sync.getStatus', {})
  assert.equal(reads, 2)
  assert.equal(stored.get('manifest.json'), saved)
  await a.advance(1_000)
  await a.hook('sync.putItem', upload('three', 'v1'))
  await c.advance(62_000)
  await c.hook('sync.getStatus', {})
  assert.deepEqual([lists.count, reads], [2, 2])
})

test('sync-s3: a sync goes on when the manifest cannot be put right', async () => {
  const { a, b, stored, onNextManifest } = twoDevices('checks')
  await a.hook('sync.putItem', upload('kept', 'kept'))
  const copy = stored.get('manifest.json')
  await a.hook('sync.putItem', upload('mine', 'from a'))
  stored.set('manifest.json', copy)
  await b.hook('sync.putItem', upload('theirs', 'from b'))
  onNextManifest(async () => ({ status: 507, body: 'Insufficient Storage' }))
  assert.equal((await a.hook('sync.getStatus', {})).itemCount, 2)
  await a.hook('sync.getStatus', {})
  assert.deepEqual(await names(b), ['kept', 'mine', 'theirs'])
})

test('sync-s3: a sync puts the manifest right although finding what is lost takes long', async () => {
  const { a, load, stored, onItemReads } = twoDevices('checks')
  await a.hook('sync.putItem', upload('kept', 'v1'))
  const copy = stored.get('manifest.json')
  await a.hook('sync.putItem', upload('lost', 'v1'))
  stored.set('manifest.json', copy)
  const c = load()
  await c.advance(61_000)
  onItemReads((device) => device.advance(6_000))
  assert.equal((await c.hook('sync.getStatus', {})).itemCount, 2)
  assert.deepEqual(await names(a), ['kept', 'lost'])
})

test('sync-s3: refuses to create over a live item and names why it did not delete', async () => {
  const { a } = twoDevices('checks')
  const put = await a.hook('sync.putItem', upload('theme', 'v1'))
  const over = { ...upload('theme', 'v2'), expectedEtag: put.etag }
  assert.equal((await a.hook('sync.putItem', over)).ok, false)
  const about = { domain: 'settings', itemId: 'theme', generation: 1, expectedEtag: '"other"' }
  const changed = await a.hook('sync.deleteItem', about)
  assert.deepEqual([changed.ok, changed.conflict, changed.reason], [false, true, 'etag_mismatch'])
  const reset = await a.hook('sync.deleteItem', { ...about, generation: 7, expectedEtag: put.etag })
  assert.deepEqual(reset, {
    ok: false,
    conflict: true,
    currentEtag: '',
    currentRevision: 0,
    reason: 'vault_generation_mismatch',
    currentGeneration: 1,
  })
  assert.equal((await a.hook('sync.deleteItem', { ...about, expectedEtag: put.etag })).ok, true)
  // Deleted, so it may be created again.
  assert.equal((await a.hook('sync.putItem', upload('theme', 'v3'))).ok, true)
})

test('sync-s3: tries again when another write of the manifest is under way', async () => {
  const { a, b, onNextManifest } = twoDevices('checks')
  onNextManifest(async () => ({ status: 409, body: '<Error><Code>ConditionalRequestConflict</Code></Error>' }))
  assert.equal((await a.hook('sync.putItem', upload('theme', 'from a'))).ok, true)
  assert.equal(await contentOf(b), 'from a')
})

test('sync-s3: a storage that lists slowly does not hold up the sync', async () => {
  const { a, stored, lists } = twoDevices('checks')
  await a.hook('sync.putItem', upload('theme', 'v1'))
  for (let n = 0; n < 900; n++) stored.set(`items/${n}`, { etag: '"other"', body: '' })
  await a.advance(61_000)
  lists.before = (device) => device.advance(4_000)
  assert.equal((await a.hook('sync.getStatus', {})).itemCount, 1)
  assert.equal(lists.count, 3)
})
