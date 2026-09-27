import 'fake-indexeddb/auto'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'

const cloud = vi.hoisted(() => ({ note: null, beforeWrite: null, permission: 'edit', revoked: false, writes: [], offline: false, loseResponse: false }))
vi.mock('../lib/backend', () => ({
  backend: {},
  isBackendConfigured: () => true,
  getPendingShares: async () => [],
  getSharedNotes: async () => {
    if (cloud.offline) throw new Error('Offline')
    return cloud.revoked ? [] : [{ note_id: 'shared', owner_id: 'author', permission: cloud.permission, notes: structuredClone(cloud.note) }]
  },
  updateSharedNote: async (id, patch, expected, mutationId, previousMutationId) => {
    if (cloud.offline) throw new Error('Offline')
    cloud.writes.push({ id, patch, expected })
    if (cloud.beforeWrite) await cloud.beforeWrite()
    if (cloud.note.updated_at !== expected && (!previousMutationId || cloud.note.client_mutation_id !== previousMutationId)) {
      const error = new Error('Conflict')
      error.remoteNote = structuredClone(cloud.note)
      throw error
    }
    cloud.note = { ...cloud.note, title: patch.title ?? cloud.note.title, content: patch.content ?? cloud.note.content,
      note_data: patch.noteData ?? cloud.note.note_data, client_mutation_id: mutationId,
      updated_at: new Date(Date.parse(cloud.note.updated_at) + 1000).toISOString() }
    if (cloud.loseResponse) { cloud.loseResponse = false; cloud.offline = true; throw new Error('Lost response') }
    return structuredClone(cloud.note)
  },
}))

import { clearLocalData, db } from '../lib/db'
import { useNotesStore } from './index'

const state = () => useNotesStore.getState()
describe('shared workspace save lifecycle', () => {
  beforeEach(async () => {
    await clearLocalData()
    cloud.note = { id: 'shared', user_id: 'author', title: 'Project', content: '', note_type: 'project', note_data: { columns: [] }, updated_at: '2026-09-01T12:00:00.000Z' }
    cloud.beforeWrite = null
    cloud.permission = 'edit'
    cloud.revoked = false
    cloud.writes = []
    cloud.offline = false
    cloud.loseResponse = false
    useNotesStore.setState({ user: { id: 'viewer' }, cacheOwnerId: 'viewer', hydratedWorkspaceOwnerId: null, notes: [], sharedNotes: [], sharedDraftRevisions: {}, collaborationConflicts: [], collaborationConflict: null })
    await state().loadSharedNotes()
  })
  afterEach(async () => { await clearLocalData() })

  it('ignores unchanged cloud refreshes while a structured draft is dirty', async () => {
    state().updateNoteDraft('shared', { noteData: { columns: [{ id: 'todo', tasks: [{ title: 'New task' }] }] } })
    await state().loadSharedNotes()
    expect(state().sharedNotes[0].notes.noteData.columns[0].tasks[0].title).toBe('New task')
    expect(state().collaborationConflicts).toEqual([])
  })

  it('serializes saves and does not replace newer drafts with an older response or echo', async () => {
    let release
    cloud.beforeWrite = () => new Promise((resolve) => { release = resolve })
    state().updateNoteDraft('shared', { title: 'First edit' })
    const first = state().updateNote('shared', { title: 'First edit' })
    await vi.waitFor(() => expect(cloud.writes).toHaveLength(1))
    state().updateNoteDraft('shared', { title: 'Second edit' })
    const second = state().updateNote('shared', { title: 'Second edit' })
    state().applyExternalUpdate('shared', { title: 'First edit', updatedAt: '2026-09-01T12:00:01.000Z' })
    expect(state().sharedNotes[0].notes.title).toBe('Second edit')
    expect(state().collaborationConflicts).toEqual([])
    cloud.beforeWrite = null
    release()
    await Promise.all([first, second])
    expect(cloud.writes[1].expected).toBe('2026-09-01T12:00:01.000Z')
    expect(cloud.note.title).toBe('Second edit')
    expect(state().sharedNotes[0].notes.title).toBe('Second edit')
    expect(state().sharedDraftRevisions.shared.dirty).toBe(false)
    await vi.waitFor(async () => expect(await db.sharedDrafts.count()).toBe(0))
  })

  it('restores a durable unsynced draft after reload and retries it against its original baseline', async () => {
    state().updateNoteDraft('shared', { title: 'Recover me' })
    await vi.waitFor(async () => expect(await db.sharedDrafts.count()).toBe(1))
    useNotesStore.setState({ sharedNotes: [], sharedDraftRevisions: {} })
    await state().loadSharedNotes()
    expect(state().sharedNotes[0].notes.title).toBe('Recover me')
    await state().syncSharedDrafts()
    expect(cloud.note.title).toBe('Recover me')
  })

  it('preserves both sides of a real competing save', async () => {
    state().updateNoteDraft('shared', { title: 'My work' })
    cloud.note = { ...cloud.note, title: 'Their work', updated_at: '2026-09-01T12:00:02.000Z' }
    await expect(state().updateNote('shared', { title: 'My work' })).rejects.toThrow('Conflict')
    expect(state().sharedNotes[0].notes.title).toBe('My work')
    expect(state().collaborationConflict.remote.title).toBe('Their work')
    await state().resolveCollaborationConflict('incoming', 'shared')
    expect(state().sharedNotes[0].notes.title).toBe('Their work')
    expect(await db.noteVersions.count()).toBe(1)
    expect(await db.sharedDrafts.count()).toBe(0)
  })

  it('recovers repeated network failures after a committed save without discarding a newer draft', async () => {
    state().updateNoteDraft('shared', { title: 'First save' })
    cloud.loseResponse = true
    await expect(state().updateNote('shared', { title: 'First save' })).rejects.toThrow('Lost response')
    state().updateNoteDraft('shared', { title: 'Newer draft' })
    await expect(state().updateNote('shared', { title: 'Newer draft' })).rejects.toThrow('Offline')
    cloud.offline = false
    await state().syncSharedDrafts()
    expect(cloud.note.title).toBe('Newer draft')
    expect(state().collaborationConflicts).toEqual([])
    expect(state().sharedDraftRevisions.shared.dirty).toBe(false)
  })

  it('removes revoked caches and drafts and refuses view-only edits', async () => {
    cloud.permission = 'view'
    await state().loadSharedNotes()
    await expect(state().updateNote('shared', { title: 'Denied' })).rejects.toThrow('permission')
    state().updateNoteDraft('shared', { title: 'Also denied' })
    expect(state().sharedNotes[0].notes.title).toBe('Project')
    expect(state().sharedDraftRevisions.shared?.dirty).toBeFalsy()
    cloud.revoked = true
    await state().loadSharedNotes()
    expect(state().sharedNotes).toEqual([])
    expect(await db.sharedDrafts.count()).toBe(0)
    expect(cloud.writes).toEqual([])
  })
})
