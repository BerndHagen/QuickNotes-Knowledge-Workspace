import { createClient } from '@supabase/supabase-js'

import {
  BackendConfigError,
  clearSavedBackendConfig,
  projectRefFromUrl,
  saveBackendConfig,
  validateBackendConfig,
} from './backendConfig'
import { inspectSchema } from './backendSchema'

/** The desktop shell's setup bridge, or null in a browser. */
export const getDesktopSetup = () => globalThis.window?.quicknotesDesktop?.setup || null
export const isDesktopApp = () => globalThis.window?.quicknotesDesktop?.isDesktop === true

// A client that never touches the active session: probing a project must not
// sign anybody in or out of the project currently in use.
const probeClient = ({ url, publicKey }) =>
  createClient(url, publicKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })

const friendlyProbeError = (error) => {
  const message = String(error?.message || '')
  if (/invalid api key|no api key|jwt|unauthorized|401/i.test(message) || error?.status === 401) {
    return new BackendConfigError('key_rejected', 'The project did not accept this key. Copy the publishable key again.', 'key')
  }
  if (/failed to fetch|network|load failed|timed out|enotfound/i.test(message)) {
    return new BackendConfigError('unreachable', 'The project could not be reached. Check the URL and your connection. A paused project must be restored in Supabase first.', 'url')
  }
  return new BackendConfigError('probe_failed', message || 'The project could not be checked.')
}

/**
 * Validates a connection and inspects the project's QuickNotes schema
 * without saving anything. Returns `{ config, schema }`.
 */
export async function probeBackend(input) {
  const config = validateBackendConfig(input)
  try {
    const schema = await inspectSchema(probeClient(config))
    return { config, schema }
  } catch (error) {
    throw friendlyProbeError(error)
  }
}

/** Stores the connection on this device and restarts the workspace on it. */
export function connectBackend(config, { reload = () => globalThis.location.reload() } = {}) {
  saveBackendConfig(config)
  reload()
}

const authStorageKeyFor = (url) => {
  const ref = projectRefFromUrl(url)
  return ref ? `sb-${ref}-auth-token` : null
}

/**
 * Forgets the connection: ends the session on this device (other devices stay
 * signed in), removes the stored session tokens, and restarts the workspace.
 * Notes already on this device remain in their account-scoped local cache.
 */
export async function disconnectBackend({ client, url, reload = () => globalThis.location.reload() }) {
  try {
    await client?.auth?.signOut({ scope: 'local' })
  } catch {
    // The stored tokens are removed below regardless.
  }
  const storageKey = authStorageKeyFor(url)
  if (storageKey) {
    for (const key of [storageKey, `${storageKey}-code-verifier`, `${storageKey}-user`]) {
      globalThis.localStorage?.removeItem(key)
    }
  }
  clearSavedBackendConfig()
  reload()
}

/**
 * Signs the new owner in on a freshly set-up project before the workspace
 * restarts on it, so setup ends inside the workspace rather than at a second
 * sign-in form. The session is stored under the project's own key, which the
 * workspace's client reads after the restart.
 */
export async function signInToNewProject({ url, publicKey, email, password }) {
  const client = createClient(url, publicKey, {
    auth: { persistSession: true, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'pkce' },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
}
