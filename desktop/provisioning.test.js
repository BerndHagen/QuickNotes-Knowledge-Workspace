// @vitest-environment node
import path from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import { loadMigrations } from './migrations.js'
import {
  applyMigrations,
  createManagementClient,
  DESKTOP_REDIRECT_URL,
  provisionProject,
  validateAccessToken,
} from './provisioning.js'

const TOKEN = 'sbp_' + 'a1'.repeat(20)
const REF = 'abcdefghijklmnopqrst'
const migrations = [
  { version: '20260101000000', name: 'first', sql: 'create table public.notes (id uuid);' },
  { version: '20260201000000', name: 'second', sql: 'alter table public.notes add column title text;' },
  { version: '20260301000000', name: 'third', sql: 'create function public.quicknotes_schema_version() returns text language sql as $$ select \'20260301000000\' $$;' },
]

/**
 * A fake Management API: `database` describes the project, `log` records
 * every request so tests can assert exactly what reached Supabase.
 */
function fakeSupabase({ hasNotes = false, contractVersion = null, history = null, keys, adminStatus = 200, adminBody = {} } = {}) {
  const log = []
  const queries = []
  const respond = (status, body) => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
    json: async () => body,
  })
  const fetch = vi.fn(async (url, init = {}) => {
    const { pathname, search } = new URL(url)
    const body = init.body ? JSON.parse(init.body) : undefined
    log.push({ method: init.method || 'GET', pathname, search, headers: init.headers, body })

    if (pathname.endsWith('/auth/v1/admin/users')) return respond(adminStatus, adminBody)
    if (pathname === `/v1/projects/${REF}/health`) {
      return respond(200, ['auth', 'db', 'rest', 'storage', 'realtime'].map(name => ({ name, status: 'ACTIVE_HEALTHY' })))
    }
    if (pathname === `/v1/projects/${REF}/database/query`) {
      queries.push(body.query)
      if (body.query.includes('to_regclass')) {
        return respond(201, [{ has_notes: hasNotes, has_contract: Boolean(contractVersion), has_history: Boolean(history) }])
      }
      if (body.query.includes('select public.quicknotes_schema_version()')) return respond(201, [{ version: contractVersion }])
      if (body.query.includes('select version from supabase_migrations')) return respond(201, (history || []).map(version => ({ version })))
      return respond(201, [])
    }
    if (pathname === `/v1/projects/${REF}/config/auth`) return respond(200, {})
    if (pathname === `/v1/projects/${REF}/api-keys`) {
      return respond(200, keys || [
        { type: 'publishable', api_key: 'sb_publishable_' + 'p'.repeat(30) },
        { type: 'secret', api_key: 'sb_secret_' + 's'.repeat(30) },
      ])
    }
    if (pathname === `/v1/projects/${REF}/advisors/security`) return respond(200, { lints: [] })
    if (pathname === '/v1/projects' && init.method === 'POST') return respond(201, { ref: REF })
    return respond(404, { message: `unexpected ${pathname}` })
  })
  return { fetch, log, queries }
}

describe('access token', () => {
  it('accepts personal access tokens only', () => {
    expect(validateAccessToken(` ${TOKEN} `)).toBe(TOKEN)
    for (const value of ['', 'sb_secret_abc', 'eyJhbGciOi.x.y', 'sbp_short']) {
      expect(() => validateAccessToken(value)).toThrow(expect.objectContaining({ code: 'token_invalid' }))
    }
  })

  it('maps a rejected token to a clear error', async () => {
    const fetch = vi.fn(async () => ({ ok: false, status: 401, text: async () => '{}' }))
    await expect(createManagementClient(TOKEN, { fetch }).listProjects())
      .rejects.toMatchObject({ code: 'token_rejected' })
  })
})

describe('applying migrations', () => {
  it('applies every migration to an empty project, each atomically with its history row', async () => {
    const supabase = fakeSupabase()
    const client = createManagementClient(TOKEN, { fetch: supabase.fetch })
    expect(await applyMigrations(client, REF, migrations)).toEqual(migrations.map(m => m.version))

    const applied = supabase.queries.filter(query => query.startsWith('begin;'))
    expect(applied).toHaveLength(3)
    for (const [index, query] of applied.entries()) {
      expect(query).toContain(migrations[index].sql)
      expect(query).toContain(`values ('${migrations[index].version}', '${migrations[index].name}'`)
      expect(query.trim().endsWith('commit;')).toBe(true)
    }
  })

  it('applies only what a contract-versioned project lacks', async () => {
    const supabase = fakeSupabase({ hasNotes: true, contractVersion: '20260201000000' })
    const client = createManagementClient(TOKEN, { fetch: supabase.fetch })
    expect(await applyMigrations(client, REF, migrations)).toEqual(['20260301000000'])
  })

  it('uses the CLI migration history of a project from before the contract', async () => {
    const supabase = fakeSupabase({ hasNotes: true, history: ['20260101000000', '99990101000000'] })
    const client = createManagementClient(TOKEN, { fetch: supabase.fetch })
    expect(await applyMigrations(client, REF, migrations)).toEqual(['20260201000000', '20260301000000'])
  })

  it('refuses to guess on QuickNotes tables without any version record', async () => {
    const supabase = fakeSupabase({ hasNotes: true })
    const client = createManagementClient(TOKEN, { fetch: supabase.fetch })
    await expect(applyMigrations(client, REF, migrations)).rejects.toMatchObject({ code: 'unknown_schema' })
    expect(supabase.queries.some(query => query.startsWith('begin;'))).toBe(false)
  })

  it('does nothing for an up-to-date project', async () => {
    const supabase = fakeSupabase({ hasNotes: true, contractVersion: '20260301000000' })
    const client = createManagementClient(TOKEN, { fetch: supabase.fetch })
    expect(await applyMigrations(client, REF, migrations)).toEqual([])
  })

  it('ships migrations in strictly increasing order with unique versions', () => {
    const shipped = loadMigrations(path.resolve(__dirname, '../supabase/migrations'))
    const versions = shipped.map(migration => migration.version)
    expect(versions.length).toBeGreaterThan(30)
    expect(new Set(versions).size).toBe(versions.length)
    expect([...versions].sort()).toEqual(versions)
    expect(shipped.every(migration => migration.sql.trim().length > 0)).toBe(true)
  })
})

describe('complete setup', () => {
  it('locks sign-up, returns only the publishable key, and keeps secrets out of the result', async () => {
    const supabase = fakeSupabase()
    const progress = []
    const result = await provisionProject({
      client: createManagementClient(TOKEN, { fetch: supabase.fetch }),
      target: { ref: REF },
      account: { email: 'owner@example.com', password: 'correct horse', username: 'owner' },
      migrations,
      request: supabase.fetch,
      onProgress: entry => progress.push(entry.step),
    })

    expect(result).toEqual({
      url: `https://${REF}.supabase.co`,
      publicKey: 'sb_publishable_' + 'p'.repeat(30),
      ref: REF,
      appliedVersions: migrations.map(m => m.version),
      account: 'created',
      advisories: [],
    })
    expect(JSON.stringify(result)).not.toMatch(/sb_secret_|sbp_/)

    const auth = supabase.log.find(entry => entry.pathname.endsWith('/config/auth'))
    expect(auth.body).toEqual({ disable_signup: true, site_url: DESKTOP_REDIRECT_URL, uri_allow_list: DESKTOP_REDIRECT_URL })

    const admin = supabase.log.find(entry => entry.pathname.endsWith('/auth/v1/admin/users'))
    expect(admin.body).toMatchObject({ email: 'owner@example.com', email_confirm: true, user_metadata: { username: 'owner' } })
    expect(admin.headers.apikey).toMatch(/^sb_secret_/)

    // The access token goes to the Management API and nowhere else.
    for (const entry of supabase.log) {
      const sentToken = JSON.stringify(entry.headers || {}).includes(TOKEN)
      expect(sentToken).toBe(entry.pathname.startsWith('/v1/'))
    }
    expect(progress).toEqual(expect.arrayContaining(['migrating', 'auth', 'account', 'checking']))
  })

  it('creates a new project with a random database password', async () => {
    const supabase = fakeSupabase()
    await provisionProject({
      client: createManagementClient(TOKEN, { fetch: supabase.fetch }),
      target: { create: { organization: 'my-org', name: 'My notes' } },
      account: null,
      migrations,
      request: supabase.fetch,
    })
    const created = supabase.log.find(entry => entry.pathname === '/v1/projects' && entry.method === 'POST')
    expect(created.body).toMatchObject({ name: 'My notes', organization_slug: 'my-org', region_selection: { type: 'smartGroup', code: 'emea' } })
    expect(created.body.db_pass).toMatch(/^[A-Za-z0-9_-]{32}$/)
    expect(supabase.log.some(entry => entry.pathname.endsWith('/admin/users'))).toBe(false)
  })

  it('reports an existing account instead of failing', async () => {
    const supabase = fakeSupabase({ adminStatus: 422, adminBody: { msg: 'A user with this email address has already been registered' } })
    const result = await provisionProject({
      client: createManagementClient(TOKEN, { fetch: supabase.fetch }),
      target: { ref: REF },
      account: { email: 'owner@example.com', password: 'correct horse' },
      migrations,
      request: supabase.fetch,
    })
    expect(result.account).toBe('exists')
  })
})

describe('project limit', () => {
  it('explains Supabase’s per-person free project limit', async () => {
    const fetch = vi.fn(async (url, init = {}) => {
      if (new URL(url).pathname === '/v1/projects' && init.method === 'POST') {
        return { ok: false, status: 400, text: async () => JSON.stringify({ message: 'The following organization members have reached their maximum limits for the number of active free projects' }) }
      }
      return { ok: true, status: 200, text: async () => '[]' }
    })
    await expect(provisionProject({
      client: createManagementClient(TOKEN, { fetch }),
      target: { create: { organization: 'org' } },
      account: null,
      migrations,
      request: fetch,
    })).rejects.toMatchObject({ code: 'project_limit', message: expect.stringMatching(/two active free projects per person/) })
  })
})
