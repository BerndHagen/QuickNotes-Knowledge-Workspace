import { db } from '../db'

// Serialize by account and note, including acknowledgements. An older save
// response must never erase a draft typed while it was in flight.
const writes = new Map()
export function persistSharedDraft(ownerId, note, revision, dirty) {
  if (!ownerId || !note?.id) return Promise.resolve()
  const key = `${ownerId}:${note.id}`
  const previous = writes.get(key) || Promise.resolve()
  const write = previous.catch(() => undefined).then(() => dirty
    ? db.sharedDrafts.put({ ownerId, noteId: note.id, note: structuredClone(note), revision })
    : db.sharedDrafts.delete([ownerId, note.id]))
  writes.set(key, write)
  void write.finally(() => { if (writes.get(key) === write) writes.delete(key) }).catch(() => undefined)
  return write
}
