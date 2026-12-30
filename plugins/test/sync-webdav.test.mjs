import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { loadPlugin } from '../test-support/harness.mjs'

const FETCH_LIMIT_BYTES = 256 * 1024

function createMockWebDav(opts = {}) {
  const basePath = (opts.basePath ?? '/dav/yuyu-sync').replace(/\/+$/, '')
  const authMode = opts.authMode ?? 'basic'
  const username = opts.username ?? 'user@example.com'
  const password = opts.password ?? 'app-secret-密码-123'
  const dirMissing = opts.dirMissing ?? false
  const rejectMkcolAsUnsupported = opts.rejectMkcolAsUnsupported ?? false
  const rejectIfMatchWith501 = opts.rejectIfMatchWith501 ?? false
  let failNextIfMatchOnce = false
  /** What the server does with `If-Match` and `If-None-Match`: 'checks', 'refuses' or 'ignores' them. */
  const conditions = opts.conditions ?? 'checks'

  const expectedAuth =
    authMode === 'bearer'
      ? `Bearer ${password}`
      : `Basic ${Buffer.from(`${username}:${password}`, 'utf8').toString('base64')}`

  /** Existing collections (normalized without trailing slash). */
  const dirs = new Set(opts.existingDirs ?? (dirMissing ? [] : [basePath]))
  /** @type {string[]} */
  const mkcolCalls = []
  /** @type {Map<string, { body: string; etag: string }>} */
  const files = new Map()
  let etagCounter = 1

  function respond(res) {
    const bodyText = typeof res.body === 'string' ? res.body : JSON.stringify(res.body ?? '')
    assert.ok(Buffer.byteLength(bodyText, 'utf8') <= FETCH_LIMIT_BYTES, 'Response exceeds 256 KiB fetch cap')
    return res
  }

  function fetch(req) {
    assert.equal(req.headers['authorization'], expectedAuth, 'Authorization header mismatch')
    assert.equal(req.headers['host'], undefined, 'Forbidden "host" header must not be passed')
    assert.ok(Buffer.byteLength(req.raw ?? '', 'utf8') <= FETCH_LIMIT_BYTES, 'Request exceeds 256 KiB fetch cap')

    const parsedUrl = new URL(req.url)
    const cleanPath = decodeURIComponent(parsedUrl.pathname).replace(/\/+$/, '')

    if (req.method === 'MKCOL') {
      if (rejectMkcolAsUnsupported) {
        throw new Error('The method must be one of GET, HEAD, POST, PUT, PATCH, DELETE')
      }
      mkcolCalls.push(cleanPath)
      if (dirMissing) return respond({ status: 403, body: 'Forbidden' })
      if (dirs.has(cleanPath)) return respond({ status: 405, body: 'Method Not Allowed (Already Exists)' })
      const parent = cleanPath.slice(0, cleanPath.lastIndexOf('/'))
      if (parent && !dirs.has(parent)) {
        return respond({ status: 409, body: 'Conflict: parent collection missing' })
      }
      dirs.add(cleanPath)
      return respond({ status: 201, body: '' })
    }

    if (req.method === 'PROPFIND') {
      assert.equal(cleanPath, basePath)
      assert.equal(req.headers['depth'], '1')
      const hrefs = ['', ...files.keys()].map((rel) => `<D:response><D:href>${basePath}/${rel}</D:href></D:response>`)
      return respond({ status: 207, body: `<D:multistatus xmlns:D="DAV:">${hrefs.join('')}</D:multistatus>` })
    }

    assert.ok(
      decodeURIComponent(parsedUrl.pathname).startsWith(basePath + '/'),
      `Unexpected path: ${decodeURIComponent(parsedUrl.pathname)} (expected under ${basePath}/)`,
    )
    const rel = decodeURIComponent(parsedUrl.pathname).slice(basePath.length + 1)
    assert.ok(!rel.includes('/'), `Objects inside sync folder must stay flat: ${rel}`)

    if (req.method === 'GET') {
      if (!dirs.has(basePath)) return respond({ status: 404, body: 'Not Found' })
      const found = files.get(rel)
      if (!found) return respond({ status: 404, body: 'Not Found' })
      return respond({ status: 200, headers: { etag: found.etag }, body: found.body })
    }

    if (req.method === 'PUT') {
      if (!dirs.has(basePath)) {
        return respond({ status: 409, body: 'Conflict: parent collection does not exist' })
      }
      const ifMatch = req.headers['if-match']
      if (ifMatch !== undefined && conditions !== 'ignores') {
        if (rejectIfMatchWith501 || conditions === 'refuses') return respond({ status: 501, body: 'Not Implemented' })
        const current = files.get(rel)
        if (failNextIfMatchOnce) {
          failNextIfMatchOnce = false
          if (current) current.etag = `"dav-http-concurrent-${etagCounter++}"`
          return respond({ status: 412, body: 'Precondition Failed' })
        }
        if (!current || current.etag !== ifMatch) return respond({ status: 412, body: 'Precondition Failed' })
      }
      if (req.headers['if-none-match'] === '*' && conditions !== 'ignores') {
        if (conditions === 'refuses') return respond({ status: 501, body: 'Not Implemented' })
        if (files.has(rel)) return respond({ status: 412, body: 'Precondition Failed' })
      }
      const etag = `"dav-http-${etagCounter++}"`
      files.set(rel, { body: req.raw ?? '', etag })
      return respond({ status: 201, headers: { etag }, body: '' })
    }

    if (req.method === 'DELETE') {
      files.delete(rel)
      return respond({ status: 204, body: '' })
    }

    return respond({ status: 405, body: 'Method Not Allowed' })
  }

  return {
    dirs,
    mkcolCalls,
    files,
    fetch,
    credentials: { username, password },
    triggerNextIfMatch412() {
      failNextIfMatchOnce = true
    },
  }
}

test('sync-webdav: default folder (yuyu-sync) lifecycle, UTF-8 Basic Auth, conflict, and resetVault', async () => {
  const dav = createMockWebDav({ basePath: '/dav/yuyu-sync', existingDirs: ['/dav'] })
  const plugin = loadPlugin('sync-webdav', {
    settings: {
      url: 'https://dav.jianguoyun.com/dav/',
      username: dav.credentials.username,
      authMode: 'basic',
    },
    secrets: { password: dav.credentials.password },
    fetch: dav.fetch,
  })

  const status0 = await plugin.hook('sync.getStatus', {})
  assert.deepEqual(status0, {
    generation: 1,
    nextRevision: 1,
    itemCount: 0,
    usedBytes: 0,
    quotaBytes: null,
  })

  const b64A = Buffer.from('webdav-ciphertext-A').toString('base64')
  const put1 = await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'appearance',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: b64A,
    deviceId: 'dev-1',
  })
  assert.equal(put1.ok, true)
  assert.equal(put1.revision, 1)
  assert.equal(dav.dirs.has('/dav/yuyu-sync'), true)

  const dup = await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'appearance',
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

  const b64B = Buffer.from('webdav-ciphertext-B-updated').toString('base64')
  const put2 = await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'appearance',
    generation: 1,
    expectedEtag: put1.etag,
    schemaVersion: 1,
    ciphertextBase64: b64B,
    deviceId: 'dev-2',
  })
  assert.equal(put2.ok, true)
  assert.equal(put2.revision, 2)

  const listed = await plugin.hook('sync.listItems', { sinceRevision: 0, limit: 10 })
  assert.equal(listed.items.length, 1)
  assert.equal(listed.items[0].revision, 2)

  const got = await plugin.hook('sync.getItem', { domain: 'settings', itemId: 'appearance' })
  assert.equal(got.ciphertextBase64, b64B)

  const del = await plugin.hook('sync.deleteItem', {
    domain: 'settings',
    itemId: 'appearance',
    generation: 1,
    expectedEtag: put2.etag,
  })
  assert.equal(del.ok, true)
  assert.equal(del.revision, 3)

  await plugin.hook('sync.putItem', {
    domain: 'skills',
    itemId: 'hello',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: b64A,
  })
  const reset = await plugin.hook('sync.resetVault', {})
  assert.equal(reset.generation, 2)
  assert.equal(reset.nextRevision, 1)
  assert.deepEqual([...dav.files.keys()], ['manifest.json'])
})

test('sync-webdav: auto-creates nested folder (including non-ASCII) via MKCOL and rejects path traversal', async () => {
  const dav = createMockWebDav({
    basePath: '/dav/同步/kettu',
    existingDirs: ['/dav'],
  })
  const plugin = loadPlugin('sync-webdav', {
    locale: 'zh-CN',
    settings: {
      url: 'https://dav.jianguoyun.com/dav/',
      folder: '/同步/kettu/',
      username: dav.credentials.username,
      authMode: 'basic',
    },
    secrets: { password: dav.credentials.password },
    fetch: dav.fetch,
  })

  const probe = await plugin.hook('view.action', { view: 'status', action: 'test', params: {}, locale: 'zh-CN' })
  assert.ok(probe.notice && probe.notice.includes('连接成功'))
  assert.equal(dav.dirs.has('/dav/同步'), true)
  assert.equal(dav.dirs.has('/dav/同步/kettu'), true)
  assert.deepEqual(dav.mkcolCalls, ['/dav/同步/kettu', '/dav/同步', '/dav/同步/kettu'])
  assert.equal(dav.files.size, 0, 'Temporary probe file must be removed')

  // Subsequent putItem reuses cached ensuredBaseUrl without sending extra MKCOL requests
  const mkcolCountBefore = dav.mkcolCalls.length
  const put = await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'theme',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('enc-theme').toString('base64'),
  })
  assert.equal(put.ok, true)
  assert.equal(dav.mkcolCalls.length, mkcolCountBefore)

  // Path traversal in folder setting is rejected
  const badPlugin = loadPlugin('sync-webdav', {
    settings: { url: 'https://dav.jianguoyun.com/dav/', folder: '../escape', username: 'u' },
    secrets: { password: 'p' },
    fetch: dav.fetch,
  })
  await assert.rejects(() => badPlugin.hook('sync.getStatus', {}), /\.\./)
})

test('sync-webdav: transparent chunking for 650 KB payloads and PROPFIND-free GC', async () => {
  const dav = createMockWebDav({ basePath: '/dav/vault' })
  const plugin = loadPlugin('sync-webdav', {
    settings: {
      url: 'http://127.0.0.1:5244/dav',
      folder: 'vault',
      username: dav.credentials.username,
      authMode: 'basic',
    },
    secrets: { password: dav.credentials.password },
    fetch: dav.fetch,
  })

  const raw = Buffer.alloc(487_500)
  for (let i = 0; i < raw.length; i++) raw[i] = (i * 19 + 7) & 0xff
  const largeB64 = raw.toString('base64')
  const expectedChunks = Math.ceil(largeB64.length / 180000)

  const put1 = await plugin.hook('sync.putItem', {
    domain: 'workflows',
    itemId: 'big-flow',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: largeB64,
  })
  assert.equal(put1.ok, true)
  assert.equal([...dav.files.keys()].filter((k) => k.startsWith('chunk-')).length, expectedChunks)

  const fetched = await plugin.hook('sync.getItem', { domain: 'workflows', itemId: 'big-flow' })
  assert.equal(fetched.ciphertextBase64, largeB64)

  const put2 = await plugin.hook('sync.putItem', {
    domain: 'workflows',
    itemId: 'big-flow',
    generation: 1,
    expectedEtag: put1.etag,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('now-small').toString('base64'),
  })
  assert.equal(put2.ok, true)
  assert.equal([...dav.files.keys()].filter((k) => k.startsWith('chunk-')).length, 0)

  await plugin.hook('sync.putItem', {
    domain: 'workflows',
    itemId: 'big-flow',
    generation: 1,
    expectedEtag: put2.etag,
    schemaVersion: 1,
    ciphertextBase64: largeB64,
  })
  await plugin.hook('sync.resetVault', {})
  assert.deepEqual([...dav.files.keys()], ['manifest.json'])
})

test('sync-webdav: empty folder uses URL directly, Bearer auth, MKCOL fallback, 404 hint, and 412/501', async () => {
  const dav = createMockWebDav({
    basePath: '/remote.php/dav/files/alice/custom-dir',
    authMode: 'bearer',
    password: 'bearer-tok-999',
  })
  const plugin = loadPlugin('sync-webdav', {
    locale: 'zh-CN',
    settings: {
      url: 'https://cloud.example.com/remote.php/dav/files/alice/custom-dir',
      folder: '',
      username: 'alice',
      authMode: 'bearer',
    },
    secrets: { password: 'bearer-tok-999' },
    fetch: dav.fetch,
  })

  const probe = await plugin.hook('view.action', { view: 'status', action: 'test', params: {}, locale: 'zh-CN' })
  assert.ok(probe.notice && probe.notice.includes('连接成功'))
  assert.equal(dav.files.size, 0, 'Temporary probe file must be removed')

  const view = await plugin.hook('view.data', { view: 'status', params: {}, locale: 'zh-CN' })
  assert.equal(view.title, 'WebDAV 云同步')
  assert.equal(view.badges[0].tone, 'success')
  assert.ok(view.body.includes('设置 › 云同步'))

  await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'k1',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('v1').toString('base64'),
  })
  dav.triggerNextIfMatch412()
  const after412 = await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'k2',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('v2').toString('base64'),
  })
  assert.equal(after412.ok, true)
  assert.equal(after412.revision, 2)

  // Older Kettu (< 0.1.61) rejecting MKCOL falls back cleanly when directory already exists
  const davOldKettu = createMockWebDav({
    basePath: '/dav/yuyu-sync',
    rejectMkcolAsUnsupported: true,
    rejectIfMatchWith501: true,
  })
  const pluginOld = loadPlugin('sync-webdav', {
    settings: { url: 'http://127.0.0.1:8080/dav', username: davOldKettu.credentials.username },
    secrets: { password: davOldKettu.credentials.password },
    fetch: davOldKettu.fetch,
  })
  await pluginOld.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'a',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('one').toString('base64'),
  })
  const second501 = await pluginOld.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'b',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('two').toString('base64'),
  })
  assert.equal(second501.ok, true)

  // Jianguoyun read-only /dav/ root (when folder is cleared) surfaces actionable subfolder hint
  const plugin404 = loadPlugin('sync-webdav', {
    settings: { url: 'https://dav.jianguoyun.com/dav', folder: '', username: 'u@example.com' },
    secrets: { password: 'app-password' },
    fetch: (req) => {
      if (req.method === 'MKCOL') return { status: 405, body: 'Already exists' }
      return {
        status: 404,
        body: '<d:error xmlns:d="DAV:"><s:exception>ObjectNotFound</s:exception><s:message>The directory does not exist</s:message></d:error>',
      }
    },
  })
  const fail404 = await plugin404.hook('view.action', { view: 'status', action: 'test', params: {}, locale: 'en' })
  assert.ok(fail404.error && /404/.test(fail404.error) && /\/dav\/yuyu/.test(fail404.error))
})

test('sync-webdav: versioned files preserve committed data on 412 conflict and clean up candidates', async () => {
  const dav = createMockWebDav({ basePath: '/dav/kettu-sync' })
  const baseOpts = {
    settings: {
      url: 'https://dav.jianguoyun.com/dav/',
      folder: 'kettu-sync',
      username: dav.credentials.username,
      authMode: 'basic',
    },
    secrets: { password: dav.credentials.password },
  }

  const deviceA = loadPlugin('sync-webdav', { ...baseOpts, fetch: dav.fetch })
  const put1 = await deviceA.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'shared',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('dav-v1').toString('base64'),
  })
  assert.equal(put1.ok, true)

  const b64V2A = Buffer.from('dav-v2-committed-A').toString('base64')
  const b64V2B = Buffer.from('dav-v2-uncommitted-B').toString('base64')
  let intercepted = false
  let put2A = null
  const deviceB = loadPlugin('sync-webdav', {
    ...baseOpts,
    fetch: async (req) => {
      if (!intercepted && req.method === 'PUT' && req.url.endsWith('/manifest.json')) {
        intercepted = true
        put2A = await deviceA.hook('sync.putItem', {
          domain: 'settings',
          itemId: 'shared',
          generation: 1,
          expectedEtag: put1.etag,
          schemaVersion: 1,
          ciphertextBase64: b64V2A,
        })
      }
      return dav.fetch(req)
    },
  })

  const conflictRes = await deviceB.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'shared',
    generation: 1,
    expectedEtag: put1.etag,
    schemaVersion: 1,
    ciphertextBase64: b64V2B,
  })
  assert.equal(put2A?.ok, true)
  assert.deepEqual(conflictRes, {
    ok: false,
    conflict: true,
    currentEtag: put2A.etag,
    currentRevision: 2,
  })

  const fetched = await deviceA.hook('sync.getItem', { domain: 'settings', itemId: 'shared' })
  assert.equal(fetched.etag, put2A.etag)
  assert.equal(fetched.ciphertextBase64, b64V2A)
  const itemFiles = [...dav.files.keys()].filter((k) => k.startsWith('item-'))
  assert.equal(itemFiles.length, 1, 'Only the committed item file should remain')
})

test('sync-webdav: enforces generation, weak ETags, MKCOL 403 tolerance, manifest/envelope checks, and auth validation', async () => {
  const dav = createMockWebDav({ basePath: '/dav/kettu-sync' })
  const plugin = loadPlugin('sync-webdav', {
    settings: {
      url: 'https://dav.jianguoyun.com/dav/',
      folder: 'kettu-sync',
      username: dav.credentials.username,
      authMode: 'basic',
    },
    secrets: { password: dav.credentials.password },
    fetch: dav.fetch,
  })

  const p1 = await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'k1',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('one').toString('base64'),
  })
  assert.equal(p1.ok, true)

  // Generation mismatch after resetVault rejects stale writes & deletes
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

  // Weak HTTP ETag on manifest.json skips If-Match without failing 412 loop
  const manifestObj = dav.files.get('manifest.json')
  manifestObj.etag = 'W/"synology-weak-1"'
  const p2 = await plugin.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'weak-ok',
    generation: 2,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('weak-ok').toString('base64'),
  })
  assert.equal(p2.ok, true)

  // Tampered item envelope rejected (ETag mismatch + out-of-range chunkCount)
  const itemFile = [...dav.files.keys()].find((k) => k.startsWith('item-'))
  const orig = dav.files.get(itemFile)
  dav.files.set(itemFile, {
    ...orig,
    body: JSON.stringify({ ...JSON.parse(orig.body), etag: '"wrong"' }),
  })
  await assert.rejects(() => plugin.hook('sync.getItem', { domain: 'settings', itemId: 'weak-ok' }), /ETag mismatch/)

  dav.files.set(itemFile, {
    ...orig,
    body: JSON.stringify({
      v: 1,
      domain: 'settings',
      itemId: 'weak-ok',
      etag: p2.etag,
      chunked: true,
      etagTag: '0123456789abcdef',
      chunkCount: 500000,
    }),
  })
  await assert.rejects(() => plugin.hook('sync.getItem', { domain: 'settings', itemId: 'weak-ok' }), /Invalid chunk/)

  // Corrupt/captive-portal {} manifest rejected
  dav.files.set('manifest.json', { body: '{}', etag: '"portal"' })
  await assert.rejects(() => plugin.hook('sync.getStatus', {}), /Corrupt WebDAV sync manifest/)

  // MKCOL 403 on an existing directory is non-fatal so PUT succeeds
  const davMkcol403 = createMockWebDav({ basePath: '/dav/kettu-sync' })
  const pluginMkcol403 = loadPlugin('sync-webdav', {
    settings: {
      url: 'https://dav.jianguoyun.com/dav/',
      folder: 'kettu-sync',
      username: davMkcol403.credentials.username,
      authMode: 'basic',
    },
    secrets: { password: davMkcol403.credentials.password },
    fetch: (req) => {
      if (req.method === 'MKCOL') return { status: 403, body: 'MKCOL disabled' }
      return davMkcol403.fetch(req)
    },
  })
  const ok403 = await pluginMkcol403.hook('sync.putItem', {
    domain: 'settings',
    itemId: 'precreated',
    generation: 1,
    expectedEtag: null,
    schemaVersion: 1,
    ciphertextBase64: Buffer.from('works').toString('base64'),
  })
  assert.equal(ok403.ok, true)

  // Auth & URL validation
  const missingBasicUser = loadPlugin('sync-webdav', {
    settings: { url: 'https://dav.jianguoyun.com/dav/', authMode: 'basic' },
    secrets: { password: 'secret' },
    fetch: dav.fetch,
  })
  await assert.rejects(() => missingBasicUser.hook('sync.getStatus', {}), /username is not configured/i)

  const davBearerNoUser = createMockWebDav({
    basePath: '/dav/yuyu-sync',
    authMode: 'bearer',
    password: 'bearer-no-user-tok',
  })
  const bearerNoUser = loadPlugin('sync-webdav', {
    settings: { url: 'https://dav.jianguoyun.com/dav/', authMode: 'bearer' },
    secrets: { password: 'bearer-no-user-tok' },
    fetch: davBearerNoUser.fetch,
  })
  const bearerView = await bearerNoUser.hook('view.data', { view: 'status', params: {}, locale: 'en' })
  assert.equal(bearerView.badges[0].tone, 'info')
  const bearerStatus = await bearerNoUser.hook('sync.getStatus', {})
  assert.equal(bearerStatus.generation, 1)

  const badBasic = loadPlugin('sync-webdav', {
    settings: { url: 'https://dav.jianguoyun.com/dav/', username: 'bad:user', authMode: 'basic' },
    secrets: { password: 'secret' },
    fetch: dav.fetch,
  })
  await assert.rejects(() => badBasic.hook('sync.getStatus', {}), /":"/)

  const badBearer = loadPlugin('sync-webdav', {
    settings: { url: 'https://dav.jianguoyun.com/dav/', username: 'u', authMode: 'bearer' },
    secrets: { password: 'tok\r\nInject: 1' },
    fetch: dav.fetch,
  })
  await assert.rejects(() => badBearer.hook('sync.getStatus', {}), /Bearer token/)

  const badUrl = loadPlugin('sync-webdav', {
    settings: { url: 'https://dav.jianguoyun.com:0443/dav/', username: 'u', authMode: 'basic' },
    secrets: { password: 'secret' },
    fetch: dav.fetch,
  })
  await assert.rejects(() => badUrl.hook('sync.getStatus', {}), /Invalid port/)
})

/**
 * Computers with the same empty storage. A test can act around the next upload of the manifest or of an
 * item and before each read of an item, answer reads of the manifest itself, and change what the storage
 * lists.
 */
function twoDevices(conditions) {
  const store = createMockWebDav({ conditions })
  const acts = { manifest: null, item: null, read: null }
  const reads = { left: 0, answer: null }
  const lists = { count: 0, timeoutMs: 0, isRefused: false, hidden: [], before: null }
  let previous = null
  const load = () => {
    const device = loadPlugin('sync-webdav', {
      settings: { url: 'https://dav.example.com/dav/', username: store.credentials.username, authMode: 'basic' },
      secrets: { password: store.credentials.password },
      fetch: async (req) => {
        const isManifest = new URL(req.url).pathname.endsWith('/manifest.json')
        if (reads.left > 0 && req.method === 'GET' && isManifest) {
          reads.left--
          return reads.answer
        }
        if (req.method === 'PROPFIND') {
          lists.count++
          lists.timeoutMs = req.timeoutMs
          if (lists.before) await lists.before(device)
          if (lists.isRefused) return { status: 403, body: '' }
          const answer = await store.fetch(req)
          return { ...answer, body: lists.hidden.reduce((body, name) => body.replace(name, ''), answer.body) }
        }
        if (acts.read && req.method === 'GET' && !isManifest) await acts.read(device)
        if (req.method !== 'PUT') return store.fetch(req)
        if (isManifest) previous = store.files.get('manifest.json') ?? null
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
  const missing = { status: 404, body: 'Not Found' }
  return {
    a: load(),
    b: load(),
    load,
    lists,
    stored: store.files,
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
  test(`sync-webdav: the first uploads of two computers both stay (server ${conditions} conditions)`, async () => {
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

test('sync-webdav: an item the manifest lists keeps its content, whatever became of the answer', async () => {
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

test('sync-webdav: reading an old copy after a write is no conflict', async () => {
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

test('sync-webdav: reads the manifest again when uploading the content took long', async () => {
  const { a, b, onNextItem } = twoDevices('ignores')
  onNextItem(async (send) => {
    await a.advance(6_000)
    await b.hook('sync.putItem', upload('other', 'from b'))
    return send()
  })
  await a.hook('sync.putItem', upload('theme', 'from a'))
  assert.deepEqual(await names(b), ['other', 'theme'])
})

test('sync-webdav: an upload gets through although another computer is faster several times', async () => {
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

test('sync-webdav: a manifest that is missing while it is replaced does not count as an empty vault', async () => {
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

test('sync-webdav: a computer that is new to a vault waits for a manifest that is being replaced', async () => {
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

test('sync-webdav: a vault that was emptied, put back or reset still looks like it', async () => {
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

test('sync-webdav: an item whose content is gone is named, and can be uploaded again', async () => {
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

test('sync-webdav: a file that this computer cannot see for a while is not gone', async () => {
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
  test(`sync-webdav: missing ${domain} content with supportsBlobPending: ${expected}`, async () => {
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
          `The WebDAV server does not show the content of ${domain}/example to this computer yet. ` +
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

test('sync-webdav: only a caller that can retry one memory gets blob_pending', async () => {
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

test('sync-webdav: a sync stops for content that this computer cannot see yet, and a later one gets it', async () => {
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

test('sync-webdav: reads the new version of an item that is replaced meanwhile', async () => {
  const { a, b, onItemReads } = twoDevices('checks')
  const { etag } = await a.hook('sync.putItem', upload('theme', 'v1'))
  await b.advance(61_000)
  onItemReads(async () => {
    onItemReads(null)
    await a.hook('sync.putItem', change('theme', 'v2', etag))
  })
  assert.equal(await contentOf(b), 'v2')
})

test('sync-webdav: lists again what a slower write of another computer dropped', async () => {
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

test('sync-webdav: an item that is deleted while the manifest has lost it does not come back', async () => {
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

test('sync-webdav: a computer that had read more than a slower write left does not take it for a reset', async () => {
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

test('sync-webdav: two computers that fill an empty vault at once see all of it', async () => {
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

test('sync-webdav: a sync finds what the manifest has lost', async () => {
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

test('sync-webdav: a search lists only what belongs into the vault, and does not hold up the sync', async () => {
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

test('sync-webdav: a list that leaves files out does not mean that they are gone', async () => {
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

test('sync-webdav: a sync goes on when the manifest cannot be put right', async () => {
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

test('sync-webdav: a sync puts the manifest right although finding what is lost takes long', async () => {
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

test('sync-webdav: refuses to create over a live item and names why it did not delete', async () => {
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

test('sync-webdav: a server that lists slowly does not hold up the sync', async () => {
  const { a, lists } = twoDevices('checks')
  await a.hook('sync.putItem', upload('theme', 'v1'))
  await a.advance(61_000)
  await a.hook('sync.getStatus', {})
  assert.deepEqual([lists.count, lists.timeoutMs], [1, 10_000])
})

test('sync-webdav: creates the folder again when somebody has deleted it', async () => {
  const dav = createMockWebDav({ existingDirs: ['/dav'] })
  const device = loadPlugin('sync-webdav', {
    settings: { url: 'https://dav.example.com/dav/', username: dav.credentials.username, authMode: 'basic' },
    secrets: { password: dav.credentials.password },
    fetch: dav.fetch,
  })
  await device.hook('sync.putItem', upload('theme', 'v1'))
  dav.files.clear()
  dav.dirs.delete('/dav/yuyu-sync')
  await assert.rejects(nextRevision(device), /manifest is missing/)
  await device.advance(61_000)
  assert.equal(await nextRevision(device), 1)
  assert.equal((await device.hook('sync.putItem', upload('theme', 'v1'))).ok, true)
})
