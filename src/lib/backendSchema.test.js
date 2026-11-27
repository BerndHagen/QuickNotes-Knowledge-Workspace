import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import {
  classifySchemaVersion,
  inspectSchema,
  readSchemaVersion,
  REQUIRED_SCHEMA_VERSION,
  SchemaState,
} from './backendSchema'

const migrationsDirectory = path.resolve(__dirname, '../../supabase/migrations')
const migrations = readdirSync(migrationsDirectory).filter(name => /^\d{14}_.+\.sql$/.test(name)).sort()

describe('schema version contract', () => {
  it('builds clients against the newest migration', () => {
    expect(REQUIRED_SCHEMA_VERSION).toBe(migrations.at(-1).slice(0, 14))
  })

  it('makes the newest migration redefine quicknotes_schema_version() with its own version', () => {
    // Without this, a database updated by a later migration would still
    // report the old version and every client would pause sync forever.
    const latest = migrations.at(-1)
    const sql = readFileSync(path.join(migrationsDirectory, latest), 'utf8')
    expect(sql).toMatch(/create or replace function public\.quicknotes_schema_version\(\)/i)
    expect(sql).toContain(`'${latest.slice(0, 14)}'::text`)
    expect(sql).toMatch(/grant execute on function public\.quicknotes_schema_version\(\) to anon, authenticated/i)
  })
})

describe('classification', () => {
  const required = '20261128000000'
  it.each([
    ['20261128000000', SchemaState.CURRENT],
    ['20270101000000', SchemaState.NEWER],
    ['20261001000000', SchemaState.OUTDATED],
    ['legacy', SchemaState.OUTDATED],
    ['garbage', SchemaState.OUTDATED],
    [null, SchemaState.MISSING],
  ])('%s is %s', (remote, state) => {
    expect(classifySchemaVersion(remote, required)).toBe(state)
  })
})

const clientWith = ({ rpc, probe = { error: null } }) => ({
  rpc: vi.fn(async () => rpc),
  from: vi.fn(() => ({ select: () => ({ limit: async () => probe }) })),
})

describe('reading the version', () => {
  it('reads the contract function', async () => {
    expect(await readSchemaVersion(clientWith({ rpc: { data: '20261128000000', error: null } }))).toBe('20261128000000')
  })

  it('recognizes a QuickNotes schema from before the contract', async () => {
    const client = clientWith({ rpc: { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } } })
    expect(await readSchemaVersion(client)).toBe('legacy')
  })

  it('recognizes a project without QuickNotes', async () => {
    const client = clientWith({
      rpc: { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } },
      probe: { error: { code: 'PGRST205', message: 'Could not find the table public.notes' } },
    })
    expect(await readSchemaVersion(client)).toBeNull()
  })

  it('surfaces connection failures instead of guessing', async () => {
    const client = clientWith({ rpc: { data: null, error: { code: '', message: 'Failed to fetch' } } })
    await expect(readSchemaVersion(client)).rejects.toMatchObject({ message: 'Failed to fetch' })
  })

  it('allows sync only for current and newer databases', async () => {
    expect(await inspectSchema(clientWith({ rpc: { data: REQUIRED_SCHEMA_VERSION, error: null } })))
      .toMatchObject({ state: SchemaState.CURRENT, syncAllowed: true })
    expect(await inspectSchema(clientWith({ rpc: { data: '20200101000000', error: null } })))
      .toMatchObject({ state: SchemaState.OUTDATED, syncAllowed: false })
  })
})
