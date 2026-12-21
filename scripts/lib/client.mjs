// Loads Yuyu Code's own TypeScript sources from a checkout of yuyu-works/yuyu-code, so the pack
// checks the items with the client's publish rules and reads what it wrote with the client's own
// parsers, rather than with copies of them that drift. Node strips the types; the sources use
// parameter properties, so Node has to run with --experimental-transform-types, which
// scripts/pack.mjs passes when it starts itself again.

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const EXTENSIONS = ['', '.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.js']

/** Starts the script at `url` again under --experimental-transform-types unless it runs so. */
export function withTransformTypes(url) {
  if (process.execArgv.includes('--experimental-transform-types')) return
  const run = spawnSync(
    process.execPath,
    [
      '--experimental-transform-types',
      '--disable-warning=ExperimentalWarning',
      ...process.execArgv,
      fileURLToPath(url),
      ...process.argv.slice(2),
    ],
    { stdio: 'inherit' },
  )
  process.exit(run.status ?? 1)
}

/** The checkout at `root`, with its commit and app version, and a way to import its modules. */
export function openClient(root) {
  const resolved = path.resolve(root)
  const src = path.join(resolved, 'src')
  const manifest = path.join(resolved, 'package.json')
  if (!existsSync(manifest) || !existsSync(path.join(src, 'agent-host', 'marketplace'))) {
    throw new Error(`${resolved} is not a checkout of yuyu-works/yuyu-code`)
  }
  if (!existsSync(path.join(resolved, 'node_modules'))) {
    throw new Error(`${resolved} has no node_modules; run pnpm install there first`)
  }
  installHooks(resolved, src)
  const git = (...args) =>
    execFileSync('git', ['-C', resolved, ...args], { encoding: 'utf8' }).trim()
  return {
    root: resolved,
    commit: git('rev-parse', 'HEAD'),
    dirty: git('status', '--porcelain', '--', 'src', 'package.json') !== '',
    version: JSON.parse(readFileSync(manifest, 'utf8')).version,
    /** A module of the client by its path from the checkout, such as `src/shared/themes.ts`. */
    load: (file) => import(pathToFileURL(path.join(resolved, file)).href),
    /** A package the client depends on, resolved from the checkout's own node_modules. */
    loadPackage: (name) =>
      import(pathToFileURL(createRequire(manifest).resolve(name)).href),
    read: (file) => readFileSync(path.join(resolved, file), 'utf8'),
  }
}

let installed = null

/**
 * Resolves imports the way the client's bundler does: the `@shared/` alias, imports without an
 * extension, packages from the checkout's node_modules (pnpm keeps them unhoisted, so a package's
 * own imports resolve from where it is), and JSON imported without import attributes.
 */
function installHooks(root, src) {
  if (installed !== null) {
    if (installed !== root) throw new Error('Only one client checkout can be loaded at a time')
    return
  }
  installed = root
  const anchor = pathToFileURL(path.join(root, 'package.json')).href
  const srcUrl = pathToFileURL(src).href + '/'
  const appsUrl = pathToFileURL(path.join(root, 'apps')).href + '/'
  const fileOf = (base) => {
    for (const ending of EXTENSIONS) {
      const candidate = base + ending
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
    }
    return null
  }
  registerHooks({
    resolve(specifier, context, nextResolve) {
      const parent = context.parentURL?.startsWith('file:')
        ? fileURLToPath(context.parentURL)
        : null
      const inSource = parent !== null && parent.startsWith(src + path.sep)
      if (specifier.startsWith('@shared/')) {
        const file = fileOf(path.join(src, 'shared', specifier.slice('@shared/'.length)))
        if (file) return { url: pathToFileURL(file).href, shortCircuit: true }
      }
      if (inSource && (specifier.startsWith('./') || specifier.startsWith('../'))) {
        const file = fileOf(path.resolve(path.dirname(parent), specifier))
        if (file) return { url: pathToFileURL(file).href, shortCircuit: true }
      }
      const bare = !/^(?:\.|\/|node:|file:|data:)/.test(specifier)
      const from = bare && inSource ? anchor : context.parentURL
      try {
        return nextResolve(specifier, { ...context, parentURL: from })
      } catch (error) {
        // A bundler takes an extensionless subpath of a package with no exports map, such as
        // semver/functions/satisfies; Node's ESM resolver does not, CommonJS resolution does.
        if (!bare || error?.code !== 'ERR_MODULE_NOT_FOUND' || !from?.startsWith('file:')) {
          throw error
        }
        return { url: pathToFileURL(createRequire(from).resolve(specifier)).href, shortCircuit: true }
      }
    },
    load(url, context, nextLoad) {
      // The client's sources are ES modules; its package.json says no type, so Node would guess.
      if (url.startsWith(srcUrl) && /\.tsx?$/.test(url)) {
        return nextLoad(url, { ...context, format: 'module-typescript' })
      }
      // Only the client's own JSON imports; packages that require() their JSON keep Node's loader.
      // Shared prompt tags are imported from the mobile app's resources.
      if ((url.startsWith(srcUrl) || url.startsWith(appsUrl)) && url.endsWith('.json')) {
        const text = readFileSync(fileURLToPath(url), 'utf8')
        const value = JSON.parse(text)
        const keys =
          value && typeof value === 'object' && !Array.isArray(value)
            ? Object.keys(value).filter((key) => key !== 'default')
            : []
        const source = [
          `const value = ${text};`,
          'export default value;',
          ...keys.map(
            (key, index) =>
              `const v${index} = value[${JSON.stringify(key)}]; export { v${index} as ${JSON.stringify(key)} };`,
          ),
        ].join('\n')
        return { format: 'module', source, shortCircuit: true }
      }
      return nextLoad(url, context)
    },
  })
}
