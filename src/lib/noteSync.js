import { extractContentDescriptorFromNoteData } from './contentModel'

// JSONB does not preserve object key order. Compare values, never serialized
// insertion order, and exclude the transport-only content descriptor.
export const stableJson = (value) => JSON.stringify(value, (_key, item) =>
  item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]))
    : item
)

export function noteContent(note = {}) {
  const noteType = note.noteType || note.note_type || 'standard'
  const { noteData } = extractContentDescriptorFromNoteData(noteType, note.noteData ?? note.note_data)
  const { reminders: _reminders, ...data } = noteData || {}
  return { title: note.title || '', content: note.content || '', noteType, noteData: Object.keys(data).length ? data : null }
}

export const sameNoteContent = (left, right) => stableJson(noteContent(left)) === stableJson(noteContent(right))

export const compareCloudRevision = (left, right) => {
  const seconds = Math.floor(Date.parse(left) / 1000) - Math.floor(Date.parse(right) / 1000)
  const fraction = (value) => Number((String(value).match(/\.(\d+)/)?.[1] || '').padEnd(6, '0').slice(0, 6))
  return seconds || fraction(left) - fraction(right)
}
export const sameCloudRevision = (left, right) => !left || !right ? left === right : compareCloudRevision(left, right) === 0

export function cloudBaseline(note) {
  return note.cloudUpdatedAt ?? (note.syncStatus === 'synced' ? note.updatedAt : null)
}

export function remoteNoteChanged(note, remote) {
  const baseline = cloudBaseline(note)
  if (baseline) return !sameCloudRevision(baseline, remote.updated_at)
  // Legacy pending caches have no accepted revision. Only an identical payload
  // is safe to acknowledge; never infer causality from the client's wall clock.
  return true
}
