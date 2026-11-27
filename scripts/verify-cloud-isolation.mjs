/* global Blob, Buffer, console, process */
// Verifies, against a real Supabase project, that one QuickNotes account can
// never read or change another account's data, and that an anonymous visitor
// holding the public key can do neither.
//
//   QN_URL=https://<ref>.supabase.co QN_PUBLISHABLE_KEY=sb_publishable_...
//   QN_A_EMAIL=... QN_A_PASSWORD=... QN_B_EMAIL=... QN_B_PASSWORD=...
//   node scripts/verify-cloud-isolation.mjs
//
// Account A creates a folder, tag, note and a PDF resource with its stored
// file. Account B and an anonymous client then try every direct
// route to them: reads, filtered reads by id, updates, deletes, inserts
// impersonating A, storage reads, listings, overwrites and removals, and the
// sharing RPCs. A then shares the note read-only with B: B must see exactly
// that note and still be unable to change it, and lose it on revocation.
// Everything A created is deleted at the end, also after a failure.
import { randomUUID } from 'node:crypto'

import { createClient } from '@supabase/supabase-js'

const env = (name) => {
  const value = process.env[name]
  if (!value) throw new Error(`Set ${name}.`)
  return value
}
const url = env('QN_URL')
const key = env('QN_PUBLISHABLE_KEY')
const client = () => createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

const results = []
const check = (name, passed, detail = '') => {
  results.push({ name, passed })
  console.log(`${passed ? 'PASS' : 'FAIL'}  ${name}${detail && !passed ? `  (${detail})` : ''}`)
}
// A denied write is either an error or zero affected rows; both are safe.
const denied = ({ data, error }) => Boolean(error) || (Array.isArray(data) && data.length === 0) || data === null

async function signIn(prefix) {
  const supabase = client()
  const { data, error } = await supabase.auth.signInWithPassword({
    email: env(`QN_${prefix}_EMAIL`),
    password: env(`QN_${prefix}_PASSWORD`),
  })
  if (error) throw new Error(`Account ${prefix} could not sign in: ${error.message}`)
  return { supabase, userId: data.user.id }
}

const a = await signIn('A')
const b = await signIn('B')
const anon = client()
if (a.userId === b.userId) throw new Error('QN_A and QN_B must be different accounts.')

const now = new Date().toISOString()
const ids = { folder: randomUUID(), note: randomUUID(), resource: randomUUID() }
const storagePath = `${a.userId}/${ids.resource}`
// Stored files are PDFs and audio (images live inline in their row), so the
// fixture is a minimal one-page PDF, stored the way the application does.
const pdf = Buffer.from([
  '%PDF-1.4',
  '1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj',
  '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj',
  '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 72 72]>>endobj',
  'trailer<</Root 1 0 R>>',
  '%%EOF',
].join(String.fromCharCode(10)) + String.fromCharCode(10))
const pdfBlob = () => new Blob([pdf], { type: 'application/pdf' })
const upload = (storage, path, options) => storage.upload(path, pdfBlob(), { contentType: 'application/pdf', ...options })

try {
  // ---- Account A's private workspace -------------------------------------
  const created = [
    await a.supabase.from('folders').insert({ id: ids.folder, user_id: a.userId, name: 'Isolation folder' }).select(),
    await a.supabase.from('tags').insert({ user_id: a.userId, name: `isolation-${ids.note.slice(0, 8)}` }).select(),
    await a.supabase.from('notes').insert({
      id: ids.note, user_id: a.userId, folder_id: ids.folder, title: 'Private to A', content: '<p>secret</p>',
    }).select(),
  ]
  check('A can create its own folder, tag and note', created.every(result => !result.error && result.data?.length === 1),
    created.map(result => result.error?.message).filter(Boolean).join('; '))

  const stored = await upload(a.supabase.storage.from('quicknotes-resources'), storagePath, { upsert: false })
  const resource = await a.supabase.from('resources').insert({
    id: ids.resource, user_id: a.userId, kind: 'pdf', mime_type: 'application/pdf', name: 'private.pdf',
    byte_size: pdf.length, data: null, schema_version: 1, file_name: 'private.pdf', checksum: '',
    page_count: 1, storage_path: storagePath, created_at: now, updated_at: now,
  }).select()
  check('A can store a private file', !stored.error && !resource.error,
    [stored.error?.message, resource.error?.message].filter(Boolean).join('; '))
  const ownDownload = await a.supabase.storage.from('quicknotes-resources').download(storagePath)
  // Without A's file in place, every denial below would prove nothing.
  if (ownDownload.error || ownDownload.data?.size !== pdf.length) {
    throw new Error(`Fixture invalid: A cannot read its own file (${ownDownload.error?.message || 'size mismatch'})`)
  }
  check('A can read its own file back', true)

  // ---- Account B and an anonymous visitor ---------------------------------
  for (const [label, supabase] of [['B', b.supabase], ['Anonymous', anon]]) {
    for (const table of ['notes', 'folders', 'tags', 'resources', 'note_versions', 'shared_notes', 'accepted_shares']) {
      const all = await supabase.from(table).select('*')
      const leaked = (all.data || []).filter(row => row.user_id === a.userId || row.shared_by === a.userId || row.note_id === ids.note)
      check(`${label} sees none of A's rows in ${table}`, leaked.length === 0, all.error?.message || `${leaked.length} visible`)
    }
    const byId = await supabase.from('notes').select('*').eq('id', ids.note)
    check(`${label} cannot read A's note by id`, (byId.data || []).length === 0)

    check(`${label} cannot update A's note`,
      denied(await supabase.from('notes').update({ title: 'hijacked' }).eq('id', ids.note).select()))
    check(`${label} cannot delete A's note`,
      denied(await supabase.from('notes').delete().eq('id', ids.note).select()))
    check(`${label} cannot create a note in A's name`,
      denied(await supabase.from('notes').insert({ id: randomUUID(), user_id: a.userId, title: 'forged' }).select()))
    check(`${label} cannot create a folder in A's name`,
      denied(await supabase.from('folders').insert({ id: randomUUID(), user_id: a.userId, name: 'forged' }).select()))

    const storage = supabase.storage.from('quicknotes-resources')
    check(`${label} cannot download A's file`, Boolean((await storage.download(storagePath)).error))
    const listing = await storage.list(a.userId)
    check(`${label} cannot list A's files`, Boolean(listing.error) || (listing.data || []).length === 0)
    const overwrite = await upload(storage, storagePath, { upsert: true })
    check(`${label} cannot overwrite A's file`, Boolean(overwrite.error))
    const intruder = await upload(storage, `${a.userId}/${randomUUID()}`)
    check(`${label} cannot place files in A's folder`, Boolean(intruder.error))
    const removal = await storage.remove([storagePath])
    check(`${label} cannot delete A's file`, Boolean(removal.error) || (removal.data || []).length === 0)

    const shared = await supabase.rpc('get_shared_notes')
    check(`${label} gets no shared notes it was not given`,
      Boolean(shared.error) || !(shared.data || []).some(row => row.note_id === ids.note || row.id === ids.note))
    const edit = await supabase.rpc('update_shared_note', { p_note_id: ids.note, p_patch: { title: 'hijacked' } })
    check(`${label} cannot edit A's note through the sharing RPC`, Boolean(edit.error) || edit.data === null || edit.data === false)
  }

  // ---- Read-only sharing: exactly one note, never write access -----------
  const invitation = await a.supabase.rpc('create_share_invitation', {
    p_note_id: ids.note, p_email: env('QN_B_EMAIL'), p_permission: 'view',
  })
  const shareId = invitation.data?.id
  check('A can invite B to view one note', !invitation.error && Boolean(shareId), invitation.error?.message)
  if (shareId) {
    const pending = await b.supabase.rpc('get_pending_share_invitations')
    check('B sees the invitation', (pending.data || []).some(row => row.id === shareId), pending.error?.message)
    const anonAccept = await anon.rpc('accept_share_invitation', { p_share_id: shareId })
    check(`An anonymous visitor cannot accept B's invitation`, Boolean(anonAccept.error) || anonAccept.data !== true)
    const accepted = await b.supabase.rpc('accept_share_invitation', { p_share_id: shareId })
    check('B can accept it', !accepted.error && accepted.data === true, accepted.error?.message)

    const sharedWithB = await b.supabase.rpc('get_shared_notes')
    const sharedRows = sharedWithB.data || []
    check('B now sees exactly the shared note', sharedRows.length === 1 && sharedRows[0].note_id === ids.note,
      sharedWithB.error?.message || `${sharedRows.length} rows`)
    const folderLeak = await b.supabase.from('folders').select('id').eq('id', ids.folder)
    check(`Sharing a note does not expose A's folders`, (folderLeak.data || []).length === 0)
    const viewerEdit = await b.supabase.rpc('update_shared_note', { p_note_id: ids.note, p_patch: { title: 'viewer edit' } })
    check('B cannot edit a note shared read-only (RPC)', Boolean(viewerEdit.error) || viewerEdit.data !== true)
    check('B cannot edit a note shared read-only (table)',
      denied(await b.supabase.from('notes').update({ title: 'viewer edit' }).eq('id', ids.note).select()))
    check('B cannot delete a note shared with it',
      denied(await b.supabase.from('notes').delete().eq('id', ids.note).select()))
    const bRevokes = await b.supabase.rpc('revoke_share_invitation', { p_share_id: shareId })
    const stillShared = await b.supabase.rpc('get_shared_notes')
    check(`B cannot revoke A's share on A's behalf`,
      (Boolean(bRevokes.error) || bRevokes.data !== true) || (stillShared.data || []).length === 1)

    const revoked = await a.supabase.rpc('revoke_share_invitation', { p_share_id: shareId })
    const afterRevoke = await b.supabase.rpc('get_shared_notes')
    check(`After A revokes, B sees nothing of A's`, !revoked.error && (afterRevoke.data || []).length === 0,
      revoked.error?.message || `${(afterRevoke.data || []).length} rows`)
  }

  const intact = await a.supabase.from('notes').select('title, user_id').eq('id', ids.note).single()
  check(`A's note is unchanged after every attempt`, intact.data?.title === 'Private to A' && intact.data?.user_id === a.userId)
  const fileIntact = await a.supabase.storage.from('quicknotes-resources').download(storagePath)
  check(`A's file is unchanged after every attempt`, !fileIntact.error && fileIntact.data?.size === pdf.length)
} finally {
  await a.supabase.storage.from('quicknotes-resources').remove([storagePath])
  await a.supabase.from('resources').delete().eq('id', ids.resource)
  await a.supabase.from('notes').delete().eq('id', ids.note)
  await a.supabase.from('folders').delete().eq('id', ids.folder)
  await a.supabase.from('tags').delete().like('name', 'isolation-%')
}

const failed = results.filter(result => !result.passed)
console.log(`\n${results.length - failed.length} of ${results.length} checks passed.`)
process.exit(failed.length ? 1 : 0)
