/* global __QUICKNOTES_SCHEMA_VERSION__ */

/**
 * Whether the connected project's database matches this build.
 *
 * Migrations are additive, so a newer database still serves an older client;
 * an older (or absent) schema does not, because this client would write
 * columns and call functions the database does not have yet. Synchronization
 * therefore stops for OUTDATED and MISSING, while local editing continues.
 */

export const REQUIRED_SCHEMA_VERSION = __QUICKNOTES_SCHEMA_VERSION__

export const SchemaState = Object.freeze({
  CURRENT: 'current',
  NEWER: 'newer',
  OUTDATED: 'outdated',
  MISSING: 'missing',
})

const VERSION_PATTERN = /^\d{14}$/

const isMissingFunction = (error) =>
  error?.code === 'PGRST202' || /could not find the function/i.test(error?.message || '')
const isMissingTable = (error) =>
  error?.code === 'PGRST205' || error?.code === '42P01' || /could not find the table|does not exist/i.test(error?.message || '')

export function classifySchemaVersion(remoteVersion, requiredVersion = REQUIRED_SCHEMA_VERSION) {
  if (remoteVersion === null) return SchemaState.MISSING
  // A QuickNotes schema from before the version contract.
  if (remoteVersion === 'legacy' || !VERSION_PATTERN.test(remoteVersion)) return SchemaState.OUTDATED
  if (remoteVersion === requiredVersion) return SchemaState.CURRENT
  return remoteVersion > requiredVersion ? SchemaState.NEWER : SchemaState.OUTDATED
}

/**
 * Reads the schema version through any Supabase client: the anonymous public
 * client is enough, the function reveals nothing but the version string.
 * Returns a version, 'legacy' for a pre-contract QuickNotes schema, or null
 * for a project without QuickNotes tables. Network failures throw.
 */
export async function readSchemaVersion(client) {
  const { data, error } = await client.rpc('quicknotes_schema_version')
  if (!error) return typeof data === 'string' ? data : 'legacy'
  if (!isMissingFunction(error)) throw error

  const probe = await client.from('notes').select('id', { head: true }).limit(1)
  if (!probe.error) return 'legacy'
  if (isMissingTable(probe.error)) return null
  throw probe.error
}

export async function inspectSchema(client, requiredVersion = REQUIRED_SCHEMA_VERSION) {
  const remoteVersion = await readSchemaVersion(client)
  const state = classifySchemaVersion(remoteVersion, requiredVersion)
  return {
    state,
    remoteVersion,
    requiredVersion,
    syncAllowed: state === SchemaState.CURRENT || state === SchemaState.NEWER,
  }
}

export function describeSchemaState({ state }) {
  switch (state) {
    case SchemaState.MISSING:
      return 'This Supabase project has no QuickNotes database yet. Set it up before syncing.'
    case SchemaState.OUTDATED:
      return 'The QuickNotes database in this project needs an update. Sync is paused until it is updated; your notes stay safe on this device.'
    case SchemaState.NEWER:
      return 'This project was updated by a newer QuickNotes. Update this app to use every feature.'
    default:
      return ''
  }
}
