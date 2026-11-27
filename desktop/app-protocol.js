import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'

/**
 * The desktop renderer is served from `app://quicknotes/` rather than from
 * `file://`. A standard, secure scheme gives the workspace a stable origin of
 * its own, so IndexedDB, localStorage, fetch(), WebAssembly streaming and
 * client-side routes behave exactly as they do on the web build.
 */
export const APP_SCHEME = 'app'
export const APP_HOST = 'quicknotes'
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`

export const appSchemePrivileges = {
  scheme: APP_SCHEME,
  privileges: {
    standard: true,
    secure: true,
    supportFetchAPI: true,
    corsEnabled: true,
    stream: true,
    codeCache: true,
  },
}

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.traineddata': 'application/octet-stream',
  '.gz': 'application/gzip',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
}

const contentTypeFor = (filePath) =>
  CONTENT_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream'

const isFile = async (filePath) => {
  try {
    return (await stat(filePath)).isFile()
  } catch {
    return false
  }
}

/**
 * Resolves a request path inside the bundled renderer. Anything that would
 * leave the bundle, including encoded traversal, resolves to null.
 */
export function resolveBundlePath(rootDirectory, requestPath) {
  let decoded
  try {
    decoded = decodeURIComponent(requestPath)
  } catch {
    return null
  }
  if (decoded.includes('\0')) return null
  const root = path.resolve(rootDirectory)
  const candidate = path.resolve(root, `.${path.posix.normalize(`/${decoded}`)}`)
  if (candidate !== root && !candidate.startsWith(`${root}${path.sep}`)) return null
  return candidate
}

const respond = (status, body = null, contentType = 'text/plain; charset=utf-8') =>
  new Response(body, {
    status,
    headers: {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
    },
  })

/** Builds the protocol handler that serves the renderer bundle. */
export function createAppProtocolHandler(rootDirectory) {
  const indexPath = path.join(rootDirectory, 'index.html')

  return async (request) => {
    const url = new URL(request.url)
    if (url.host !== APP_HOST) return respond(404)
    if (request.method !== 'GET' && request.method !== 'HEAD') return respond(405)

    const filePath = resolveBundlePath(rootDirectory, url.pathname)
    if (!filePath) return respond(400)

    if (await isFile(filePath)) {
      return respond(200, request.method === 'HEAD' ? null : await readFile(filePath), contentTypeFor(filePath))
    }

    // Client-side routes have no file of their own. Missing assets (anything
    // with an extension) stay a real 404 instead of silently becoming HTML.
    if (!path.extname(url.pathname)) {
      return respond(200, request.method === 'HEAD' ? null : await readFile(indexPath), CONTENT_TYPES['.html'])
    }
    return respond(404)
  }
}
