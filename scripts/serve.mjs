#!/usr/bin/env node
// Serves a data package on this computer with the reference handler, to try it with a development
// build of Yuyu Code pointed at it (the client reads the account service's address from the
// environment; see src/main/account/service.ts there):
//
//   node scripts/serve.mjs [dist/marketplace] [--port 8787]
//
// It listens on 127.0.0.1 only. Installs and reports are taken from any signed-in token and logged.

import http from 'node:http'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { createMarketHandler } from './lib/market-handler.mjs'

const { values, positionals } = parseArgs({
  options: { port: { type: 'string', default: '8787' } },
  allowPositionals: true,
})
const dir = path.resolve(positionals[0] ?? path.join(import.meta.dirname, '..', 'dist', 'marketplace'))
const port = Number(values.port)
const handle = createMarketHandler(dir, {
  onInstall: ({ id, version, reason }) => console.log(`counted an ${reason} of ${id} ${version}`),
  onReport: ({ id, message }) => console.log(`report on ${id}: ${message}`),
})

const server = http.createServer(async (incoming, outgoing) => {
  try {
    const chunks = []
    for await (const chunk of incoming) chunks.push(chunk)
    /** @type {Record<string, string>} */
    const headers = {}
    for (const name of ['authorization', 'content-type', 'accept']) {
      const value = incoming.headers[name]
      if (typeof value === 'string') headers[name] = value
    }
    const request = new Request(`http://127.0.0.1:${port}${incoming.url}`, {
      method: incoming.method,
      headers,
      ...(chunks.length > 0 ? { body: Buffer.concat(chunks) } : {}),
    })
    const response = await handle(request)
    outgoing.writeHead(response.status, Object.fromEntries(response.headers))
    outgoing.end(Buffer.from(await response.arrayBuffer()))
    console.log(`${incoming.method} ${incoming.url} ${response.status}`)
  } catch (error) {
    outgoing.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
    outgoing.end(`${JSON.stringify({ error: 'failed', message: error.message })}\n`)
  }
})
server.listen(port, '127.0.0.1', () => {
  console.log(`Serving ${dir} at http://127.0.0.1:${port}/api/v1/marketplace`)
})
