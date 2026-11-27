/**
 * Which Supabase project this installation synchronizes with.
 *
 * A connection the user made in the application (stored on this device) takes
 * precedence over one compiled into the build. Both pass the same validation:
 * a browser client may only ever hold a project's *public* key. A secret key
 * bypasses Row Level Security, so it is refused wherever it appears rather
 * than stored on a device where any script or other user of the machine could
 * read it.
 */

export const BACKEND_STORAGE_KEY = 'quicknotes.backend'
const STORAGE_VERSION = 1

export class BackendConfigError extends Error {
  constructor(code, message, field) {
    super(message)
    this.name = 'BackendConfigError'
    this.code = code
    this.field = field
  }
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])
const HOSTED_PROJECT = /^([a-z0-9]{20})\.supabase\.co$/i

/** The project reference of a hosted Supabase URL, or '' for self-hosted. */
export function projectRefFromUrl(url) {
  try {
    return new URL(url).hostname.match(HOSTED_PROJECT)?.[1]?.toLowerCase() || ''
  } catch {
    return ''
  }
}

export function normalizeProjectUrl(value) {
  const input = String(value ?? '').trim()
  if (!input) throw new BackendConfigError('url_required', 'Enter your Supabase project URL.', 'url')

  let url
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(input) ? input : `https://${input}`)
  } catch {
    throw new BackendConfigError('url_invalid', 'Enter a valid project URL, such as https://abcd.supabase.co.', 'url')
  }

  const local = LOCAL_HOSTS.has(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new BackendConfigError('url_insecure', 'The project URL must use https://.', 'url')
  }
  if (url.username || url.password) {
    throw new BackendConfigError('url_invalid', 'The project URL must not contain a user name or password.', 'url')
  }
  if ((url.pathname !== '/' && url.pathname !== '') || url.search || url.hash) {
    throw new BackendConfigError(
      'url_invalid',
      'Use the project URL only, without a path, such as https://abcd.supabase.co.',
      'url',
    )
  }
  return url.origin
}

const decodeJwtPayload = (token) => {
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
    return JSON.parse(globalThis.atob(padded))
  } catch {
    return null
  }
}

const SECRET_KEY_MESSAGE =
  'This is a secret key. It bypasses all access rules and must never be stored in an app. ' +
  'Use the publishable key (sb_publishable_…) or the legacy anon key instead.'

/** Accepts only a project's public key; returns it trimmed. */
export function validatePublicKey(value, projectUrl = '') {
  const key = String(value ?? '').trim()
  if (!key) throw new BackendConfigError('key_required', 'Enter the project’s publishable key.', 'key')
  if (/\s/.test(key)) throw new BackendConfigError('key_invalid', 'The key must not contain spaces.', 'key')

  if (key.startsWith('sb_secret_')) throw new BackendConfigError('key_secret', SECRET_KEY_MESSAGE, 'key')
  if (key.startsWith('sb_publishable_')) {
    if (key.length < 30) throw new BackendConfigError('key_invalid', 'This publishable key is incomplete.', 'key')
    return key
  }

  const claims = decodeJwtPayload(key)
  if (!claims) {
    throw new BackendConfigError(
      'key_invalid',
      'This is not a Supabase project key. Copy the publishable key from Project Settings → API Keys.',
      'key',
    )
  }
  if (claims.role === 'service_role') throw new BackendConfigError('key_secret', SECRET_KEY_MESSAGE, 'key')
  if (claims.role !== 'anon') {
    throw new BackendConfigError('key_invalid', 'Only the publishable or anon key can be used here.', 'key')
  }
  // A legacy key names its project; a key from another project would only
  // fail later with a confusing authentication error.
  const ref = projectRefFromUrl(projectUrl)
  if (ref && claims.ref && String(claims.ref).toLowerCase() !== ref) {
    throw new BackendConfigError('key_mismatch', 'This key belongs to a different Supabase project.', 'key')
  }
  return key
}

export function validateBackendConfig({ url, publicKey }) {
  const normalizedUrl = normalizeProjectUrl(url)
  return { url: normalizedUrl, publicKey: validatePublicKey(publicKey, normalizedUrl) }
}

const storage = () => {
  try {
    return globalThis.localStorage || null
  } catch {
    return null
  }
}

/** The connection saved on this device, or null when none (or an invalid one) is stored. */
export function readSavedBackendConfig() {
  const store = storage()
  if (!store) return null
  try {
    const saved = JSON.parse(store.getItem(BACKEND_STORAGE_KEY) || 'null')
    if (!saved || saved.version !== STORAGE_VERSION) return null
    return { ...validateBackendConfig(saved), source: 'device' }
  } catch {
    return null
  }
}

export function saveBackendConfig(config) {
  const validated = validateBackendConfig(config)
  const store = storage()
  if (!store) throw new BackendConfigError('storage_unavailable', 'This device does not allow QuickNotes to save settings.')
  store.setItem(
    BACKEND_STORAGE_KEY,
    JSON.stringify({ version: STORAGE_VERSION, ...validated, savedAt: new Date().toISOString() }),
  )
  return validated
}

export function clearSavedBackendConfig() {
  storage()?.removeItem(BACKEND_STORAGE_KEY)
}

function readBuildBackendConfig(env) {
  const url = env?.VITE_SUPABASE_URL || ''
  const publicKey = env?.VITE_SUPABASE_PUBLISHABLE_KEY || env?.VITE_SUPABASE_ANON_KEY || ''
  if (!url || !publicKey) return null
  try {
    return { ...validateBackendConfig({ url, publicKey }), source: 'build' }
  } catch (error) {
    // A misconfigured deployment (for example a secret key in the build
    // environment) runs as local-only instead of shipping that key to users.
    globalThis.console?.error?.(`[QuickNotes] Ignoring the configured backend: ${error.message}`)
    return null
  }
}

/** The connection in effect: device first, then build, else null (local only). */
export function resolveBackendConfig(env) {
  return readSavedBackendConfig() || readBuildBackendConfig(env)
}
