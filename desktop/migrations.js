import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

/** The Supabase migrations shipped with this build, in apply order. */
export function loadMigrations(directory) {
  return readdirSync(directory)
    .map(file => {
      const match = file.match(/^(\d{14})_(.+)\.sql$/)
      return match ? { version: match[1], name: match[2], file } : null
    })
    .filter(Boolean)
    .sort((left, right) => left.version.localeCompare(right.version))
    .map(migration => ({ ...migration, sql: readFileSync(path.join(directory, migration.file), 'utf8') }))
}
