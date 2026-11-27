import { useEffect, useState } from 'react'
import { Check, Copy, Database, KeyRound, Link2, RefreshCw, Unplug } from 'lucide-react'
import toast from 'react-hot-toast'

import { backend, getActiveBackend, getBackendSchemaStatus } from '../../lib/backend'
import { projectRefFromUrl } from '../../lib/backendConfig'
import { describeSchemaState, SchemaState } from '../../lib/backendSchema'
import { disconnectBackend, getDesktopSetup } from '../../lib/cloudConnection'
import { useNotesStore } from '../../store'
import { Button, Input } from '../ui'

function CopyRow({ icon: Icon, label, value, display = value }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      toast.error('The clipboard is not available.')
    }
  }
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-content">{label}</p>
        <p className="flex items-center gap-1.5 text-xs text-content-muted">
          <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate font-mono" title={display}>{display}</span>
        </p>
      </div>
      <Button variant="secondary" size="sm" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`}>
        {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
        {copied ? 'Copied' : 'Copy'}
      </Button>
    </div>
  )
}

const STATE_LABELS = {
  [SchemaState.CURRENT]: 'Up to date',
  [SchemaState.NEWER]: 'Newer than this app',
  [SchemaState.OUTDATED]: 'Update required',
  [SchemaState.MISSING]: 'Not set up',
}

/**
 * The connected project: what a second computer needs to connect, the
 * database's schema state, and (on the desktop) updating or disconnecting.
 */
export default function SyncProjectPanel() {
  const active = getActiveBackend()
  const schema = useNotesStore((state) => state.backendSchema)
  const syncWithBackend = useNotesStore((state) => state.syncWithBackend)
  const [checkError, setCheckError] = useState('')
  const [token, setToken] = useState('')
  const [updating, setUpdating] = useState(false)
  const [progress, setProgress] = useState('')
  const [confirmDisconnect, setConfirmDisconnect] = useState(false)
  const setup = getDesktopSetup()

  useEffect(() => {
    let current = true
    getBackendSchemaStatus()
      .then((status) => current && useNotesStore.setState({ backendSchema: status }))
      .catch((error) => current && setCheckError(error.message || 'The database could not be checked.'))
    return () => {
      current = false
    }
  }, [])
  useEffect(() => setup?.onProgress((entry) => setProgress(entry.message || '')), [setup])

  if (!active) return null
  const ref = projectRefFromUrl(active.url)
  const fromDevice = active.source === 'device'
  const canUpdate = Boolean(setup && ref && schema && !schema.syncAllowed)

  const updateDatabase = async (event) => {
    event.preventDefault()
    setUpdating(true)
    setProgress('Starting…')
    const response = await setup.updateDatabase({ token: token.trim(), ref })
    setUpdating(false)
    if (response.error) {
      toast.error(response.error.message)
      return
    }
    setToken('')
    const status = await getBackendSchemaStatus({ refresh: true })
    useNotesStore.setState({ backendSchema: status })
    toast.success('The database is up to date.')
    if (status.syncAllowed) void syncWithBackend({ notify: true })
  }

  return (
    <div className="divide-y divide-[var(--qn-border-subtle)] border-y border-subtle">
      <h4 className="pt-3 text-sm font-medium text-content">Sync project</h4>
      <CopyRow icon={Link2} label="Project URL" value={active.url} />
      <CopyRow
        icon={KeyRound}
        label="Publishable key"
        value={active.publicKey}
        display={`${active.publicKey.slice(0, 18)}…${active.publicKey.slice(-4)}`}
      />
      <div className="py-3">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-content">Database</p>
            <p className="flex items-center gap-1.5 text-xs text-content-muted">
              <Database className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              {checkError || (schema ? `${STATE_LABELS[schema.state]} · version ${schema.remoteVersion ?? 'none'}` : 'Checking…')}
            </p>
          </div>
        </div>
        {schema && !schema.syncAllowed && (
          <p className="mt-2 text-xs text-warning-text">{describeSchemaState(schema)}</p>
        )}
        {canUpdate && (
          <form onSubmit={updateDatabase} className="mt-3 flex flex-wrap items-end gap-2">
            <label className="min-w-56 flex-1">
              <span className="mb-1 block text-xs font-medium text-content-muted">Supabase access token (used once, not stored)</span>
              <Input type="password" value={token} onChange={(event) => setToken(event.target.value)} placeholder="sbp_…" autoComplete="off" spellCheck={false} />
            </label>
            <Button type="submit" variant="primary" disabled={updating || !token.trim()}>
              {updating && <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Update database
            </Button>
            {updating && <p role="status" className="w-full text-xs text-content-muted">{progress}</p>}
          </form>
        )}
      </div>
      {fromDevice && (
        <div className="flex items-center justify-between gap-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-content">Disconnect this computer</p>
            <p className="text-xs text-content-muted">
              Signs out here only. Changes not yet synced stay on this computer and upload when you reconnect.
            </p>
          </div>
          <Button
            variant={confirmDisconnect ? 'danger' : 'secondary'}
            onClick={() => (confirmDisconnect
              ? void disconnectBackend({ client: backend, url: active.url })
              : setConfirmDisconnect(true))}
            onBlur={() => setConfirmDisconnect(false)}
          >
            <Unplug className="h-4 w-4" aria-hidden="true" />
            {confirmDisconnect ? 'Confirm disconnect' : 'Disconnect'}
          </Button>
        </div>
      )}
    </div>
  )
}
