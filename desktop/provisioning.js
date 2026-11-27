/**
 * "Set it up for me": prepares a user's own Supabase project for QuickNotes
 * through the Supabase Management API, from the desktop main process only.
 *
 * Secrets handled here never reach the renderer and are never persisted:
 * - the personal access token arrives with each request and is dropped after it;
 * - the project's secret API key is fetched only to create the owner's account
 *   and is discarded when that call returns.
 * The renderer receives the project URL and *publishable* key, nothing more.
 */
import { randomBytes } from 'node:crypto'

export const MANAGEMENT_API = 'https://api.supabase.com'
export const DESKTOP_REDIRECT_URL = 'quicknotes://auth/callback'
const USER_AGENT = 'QuickNotes-Desktop'

export class ProvisioningError extends Error {
  constructor(code, message, { status } = {}) {
    super(message)
    this.name = 'ProvisioningError'
    this.code = code
    this.status = status
  }
}

const PROJECT_REF = /^[a-z0-9]{20}$/
const VERSION = /^\d{14}$/

/** Personal access tokens are `sbp_` followed by hex; refuse anything else early. */
export function validateAccessToken(token) {
  const value = String(token ?? '').trim()
  if (!/^sbp_[A-Za-z0-9]{20,}$/.test(value)) {
    throw new ProvisioningError(
      'token_invalid',
      'This is not a Supabase access token. Create one under Account → Access Tokens; it starts with sbp_.',
    )
  }
  return value
}

const sleep = (milliseconds) => new Promise(resolve => setTimeout(resolve, milliseconds))

/** A thin, typed client for the endpoints QuickNotes needs. */
export function createManagementClient(token, { fetch: request = globalThis.fetch, baseUrl = MANAGEMENT_API } = {}) {
  const accessToken = validateAccessToken(token)

  async function call(method, path, body, { allow = [] } = {}) {
    let response
    try {
      response = await request(`${baseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'User-Agent': USER_AGENT,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(60_000),
      })
    } catch {
      throw new ProvisioningError('network', 'Supabase could not be reached. Check the connection and try again.')
    }
    if (allow.includes(response.status)) return { status: response.status, data: null }
    const text = await response.text()
    let data = null
    try {
      data = text ? JSON.parse(text) : null
    } catch {
      data = text
    }
    if (response.ok) return { status: response.status, data }
    if (response.status === 401) {
      throw new ProvisioningError('token_rejected', 'Supabase rejected this access token. It may have expired or been revoked.', { status: 401 })
    }
    if (response.status === 403) {
      throw new ProvisioningError('forbidden', 'This access token may not change that project.', { status: 403 })
    }
    if (response.status === 429) {
      throw new ProvisioningError('rate_limited', 'Supabase asked QuickNotes to slow down. Wait a minute and try again.', { status: 429 })
    }
    const detail = typeof data === 'object' && data ? data.message || data.error || '' : String(data || '')
    throw new ProvisioningError('api_error', detail || `Supabase answered with status ${response.status}.`, { status: response.status })
  }

  return {
    listOrganizations: async () => (await call('GET', '/v1/organizations')).data || [],
    listProjects: async () => (await call('GET', '/v1/projects')).data || [],
    getProject: async (ref) => (await call('GET', `/v1/projects/${ref}`)).data,
    createProject: async (body) => (await call('POST', '/v1/projects', body)).data,
    health: async (ref) =>
      (await call('GET', `/v1/projects/${ref}/health?services=auth&services=db&services=rest&services=storage&services=realtime`)).data || [],
    apiKeys: async (ref) => (await call('GET', `/v1/projects/${ref}/api-keys?reveal=true`)).data || [],
    createApiKey: async (ref, body) => (await call('POST', `/v1/projects/${ref}/api-keys?reveal=true`, body)).data,
    query: async (ref, query) => (await call('POST', `/v1/projects/${ref}/database/query`, { query })).data,
    updateAuthConfig: async (ref, body) => (await call('PATCH', `/v1/projects/${ref}/config/auth`, body)).data,
    securityAdvisors: async (ref) => (await call('GET', `/v1/projects/${ref}/advisors/security`)).data,
  }
}

/** Projects the token can reach, grouped for the setup screen. */
export async function listSetupTargets(client) {
  const [organizations, projects] = await Promise.all([client.listOrganizations(), client.listProjects()])
  return {
    organizations: organizations.map(({ id, slug, name }) => ({ slug: slug || id, name })),
    projects: projects
      .filter(project => PROJECT_REF.test(project.ref || project.id || ''))
      .map(project => ({
        ref: project.ref || project.id,
        name: project.name,
        organization: project.organization_slug || project.organization_id,
        region: project.region,
        status: project.status,
      })),
  }
}

async function waitForHealthyProject(client, ref, { onProgress, timeoutMs = 10 * 60_000, intervalMs = 5_000 } = {}) {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    let services = []
    try {
      services = await client.health(ref)
    } catch (error) {
      // A project that is still being created answers 4xx/5xx for a while.
      if (error.code === 'token_rejected' || error.code === 'forbidden') throw error
    }
    if (services.length > 0 && services.every(service => service.status === 'ACTIVE_HEALTHY')) return
    if (Date.now() > deadline) {
      throw new ProvisioningError('project_not_ready', 'The Supabase project did not become ready in time. Try again in a few minutes.')
    }
    onProgress?.({ step: 'waiting', message: 'Waiting for Supabase to start the project…' })
    await sleep(intervalMs)
  }
}

const sqlText = (value) => `'${String(value).replace(/'/g, "''")}'`

async function readAppliedState(client, ref) {
  const rows = await client.query(ref, `
    select
      to_regclass('public.notes') is not null as has_notes,
      to_regprocedure('public.quicknotes_schema_version()') is not null as has_contract,
      to_regclass('supabase_migrations.schema_migrations') is not null as has_history
  `)
  const state = rows?.[0] || {}
  let contractVersion = null
  if (state.has_contract) {
    contractVersion = (await client.query(ref, 'select public.quicknotes_schema_version() as version'))?.[0]?.version || null
  }
  let history = []
  if (state.has_history) {
    history = ((await client.query(ref, 'select version from supabase_migrations.schema_migrations')) || [])
      .map(row => row.version)
      .filter(version => VERSION.test(version))
  }
  return { hasNotes: Boolean(state.has_notes), contractVersion, history }
}

/**
 * Applies the migrations this build ships that the project lacks, each in its
 * own transaction together with its history row. Returns the versions applied.
 */
export async function applyMigrations(client, ref, migrations, { onProgress } = {}) {
  const { hasNotes, contractVersion, history } = await readAppliedState(client, ref)
  const known = new Set(migrations.map(migration => migration.version))
  const appliedFromHistory = history.filter(version => known.has(version))

  let applied
  if (contractVersion) {
    applied = new Set(migrations.filter(migration => migration.version <= contractVersion).map(migration => migration.version))
  } else if (appliedFromHistory.length > 0) {
    applied = new Set(appliedFromHistory)
  } else if (hasNotes) {
    // Tables exist but nothing records which migrations created them.
    // Re-running would fail halfway on objects that already exist.
    throw new ProvisioningError(
      'unknown_schema',
      'This project already has QuickNotes tables, but no record of which version created them. ' +
        'QuickNotes will not guess. Use a new project, or update it once with the Supabase CLI (supabase db push).',
    )
  } else {
    applied = new Set()
  }

  const pending = migrations.filter(migration => !applied.has(migration.version))
  if (contractVersion && pending.some(migration => migration.version <= contractVersion)) {
    throw new ProvisioningError('schema_conflict', 'The project reports a schema version this app cannot reconcile.')
  }

  await client.query(ref, `
    create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (
      version text primary key,
      statements text[],
      name text
    );
  `)

  for (const [index, migration] of pending.entries()) {
    onProgress?.({
      step: 'migrating',
      message: `Creating the QuickNotes database (${index + 1} of ${pending.length})…`,
      current: index + 1,
      total: pending.length,
    })
    await client.query(ref, `begin;
${migration.sql}
;
insert into supabase_migrations.schema_migrations (version, name, statements)
values (${sqlText(migration.version)}, ${sqlText(migration.name)}, array[]::text[])
on conflict (version) do nothing;
commit;`)
  }
  return pending.map(migration => migration.version)
}

/** The project's publishable and secret keys, enabling the new key types if needed. */
async function resolveKeys(client, ref) {
  let keys = await client.apiKeys(ref)
  const find = (type) => keys.find(key => key.type === type && key.api_key)
  if (!find('publishable')) {
    await client.createApiKey(ref, { type: 'publishable', name: 'default' })
    keys = await client.apiKeys(ref)
  }
  if (!find('secret')) {
    await client.createApiKey(ref, { type: 'secret', name: 'default', secret_jwt_template: { role: 'service_role' } })
    keys = await client.apiKeys(ref)
  }
  const publishable = find('publishable')?.api_key
  const secret = find('secret')?.api_key
  if (!publishable || !secret) throw new ProvisioningError('keys_unavailable', 'The project’s API keys could not be read.')
  return { publishable, secret }
}

async function createOwnerAccount({ url, secret, account, request }) {
  let response
  try {
    response = await request(`${url}/auth/v1/admin/users`, {
      method: 'POST',
      headers: { apikey: secret, 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
      body: JSON.stringify({
        email: account.email,
        password: account.password,
        email_confirm: true,
        user_metadata: account.username ? { username: account.username } : {},
      }),
      signal: AbortSignal.timeout(30_000),
    })
  } catch {
    throw new ProvisioningError('network', 'The account could not be created because Supabase was unreachable.')
  }
  if (response.ok) return 'created'
  const body = await response.json().catch(() => ({}))
  if (response.status === 422 && /already|exists|registered/i.test(body.msg || body.message || body.error_code || '')) {
    return 'exists'
  }
  throw new ProvisioningError('account_failed', body.msg || body.message || 'The account could not be created.')
}

const generateDatabasePassword = () => randomBytes(24).toString('base64url')

// Supabase counts free projects per owner/admin across all of their
// organizations, so the limit can block an organization that looks empty.
async function createProjectOrExplain(client, body) {
  try {
    return await client.createProject(body)
  } catch (error) {
    if (error instanceof ProvisioningError && /maximum limits|free projects|project limit/i.test(error.message)) {
      throw new ProvisioningError(
        'project_limit',
        'Supabase allows two active free projects per person, counted across every organization they own or administer. ' +
          'Choose an existing project, or pause or delete one in Supabase. Supabase said: ' + error.message,
        { status: error.status },
      )
    }
    throw error
  }
}

/**
 * The complete setup. `target` is `{ ref }` for an existing project or
 * `{ create: { organization, name } }` for a new one; `account` is the owner's
 * `{ email, password, username }` or null to skip account creation.
 */
export async function provisionProject({ client, target, account, migrations, request = globalThis.fetch, onProgress }) {
  let ref = target?.ref
  if (!ref && target?.create) {
    onProgress?.({ step: 'creating', message: 'Creating your Supabase project…' })
    const project = await createProjectOrExplain(client, {
      name: String(target.create.name || 'QuickNotes').slice(0, 64),
      organization_slug: target.create.organization,
      // Required by Supabase; QuickNotes never connects with it. The user
      // can reset it in the dashboard if they ever need direct access.
      db_pass: generateDatabasePassword(),
      region_selection: { type: 'smartGroup', code: target.create.regionGroup || 'emea' },
    })
    ref = project?.ref || project?.id
  }
  if (!PROJECT_REF.test(ref || '')) throw new ProvisioningError('target_invalid', 'Choose a Supabase project to set up.')

  await waitForHealthyProject(client, ref, { onProgress })
  const appliedVersions = await applyMigrations(client, ref, migrations, { onProgress })

  onProgress?.({ step: 'auth', message: 'Securing sign-in…' })
  // A personal sync backend: nobody but accounts the owner creates may sign in.
  await client.updateAuthConfig(ref, {
    disable_signup: true,
    site_url: DESKTOP_REDIRECT_URL,
    uri_allow_list: DESKTOP_REDIRECT_URL,
  })

  const url = `https://${ref}.supabase.co`
  const { publishable, secret } = await resolveKeys(client, ref)

  let accountState = 'skipped'
  if (account) {
    onProgress?.({ step: 'account', message: 'Creating your account…' })
    accountState = await createOwnerAccount({ url, secret, account, request })
  }

  onProgress?.({ step: 'checking', message: 'Running Supabase’s security check…' })
  let advisories = []
  try {
    const result = await client.securityAdvisors(ref)
    advisories = (result?.lints || [])
      .filter(lint => lint.level === 'ERROR' || lint.level === 'WARN')
      .map(lint => ({ level: lint.level, title: lint.title, detail: lint.detail, remediation: lint.remediation }))
  } catch {
    advisories = null
  }

  return { url, publicKey: publishable, ref, appliedVersions, account: accountState, advisories }
}
