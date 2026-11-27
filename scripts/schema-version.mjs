import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const MIGRATIONS_DIRECTORY = fileURLToPath(new URL('../supabase/migrations', import.meta.url))

/** Supabase migrations in apply order: `{ version, name, file }`. */
export function listMigrations() {
  return readdirSync(MIGRATIONS_DIRECTORY)
    .map(file => {
      const match = file.match(/^(\d{14})_(.+)\.sql$/)
      return match ? { version: match[1], name: match[2], file } : null
    })
    .filter(Boolean)
    .sort((left, right) => left.version.localeCompare(right.version))
}

/** The newest schema version: the one clients built from this tree expect. */
export function latestSchemaVersion() {
  const migrations = listMigrations()
  if (!migrations.length) throw new Error('No Supabase migrations found.')
  return migrations.at(-1).version
}
