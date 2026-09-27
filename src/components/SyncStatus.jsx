import { Check, CloudOff, HardDrive, Loader2, RefreshCw, AlertTriangle } from 'lucide-react'
import { useNotesStore } from '../store'
import { useTranslation } from '../lib/useTranslation'
import { formatSyncTime } from '../lib/utils'
import { isBackendConfigured } from '../lib/backend'
import { IconButton } from './ui'

/**
 * Derives a single sync status from the three signals the store exposes:
 * connectivity, the pending-write count, and the last attempt's outcome.
 */
export function useSyncStatus() {
  const isOnline = useNotesStore((s) => s.isOnline)
  const isSyncing = useNotesStore((s) => s.isSyncing)
  const lastSyncTime = useNotesStore((s) => s.lastSyncTime)
  const lastSyncError = useNotesStore((s) => s.lastSyncError)
  const persistenceError = useNotesStore((s) => s.persistenceError)
  const isLocalWorkspace = useNotesStore((s) => !!s.user?.isLocal)
  const pendingCount = useNotesStore(
    (s) => s.notes.filter((n) => n.syncStatus === 'pending').length
      + Object.values(s.sharedDraftRevisions || {}).filter((draft) => draft.dirty).length
  )

  if (persistenceError?.source === 'indexeddb') {
    return {
      state: 'storage-error',
      pendingCount,
      lastSyncTime,
      persistenceError,
    }
  }
  // A local workspace never uploads, so a pending queue is not a backlog.
  if (!isBackendConfigured() || isLocalWorkspace) {
    return { state: 'local', pendingCount: 0, lastSyncTime }
  }
  if (!isOnline) return { state: 'offline', pendingCount, lastSyncTime }
  if (isSyncing) return { state: 'syncing', pendingCount, lastSyncTime }
  if (lastSyncError) return { state: 'error', pendingCount, lastSyncTime, lastSyncError }
  if (pendingCount > 0) return { state: 'pending', pendingCount, lastSyncTime }
  return { state: 'synced', pendingCount, lastSyncTime }
}

const CONFIG = {
  local: { icon: HardDrive, tone: 'text-success-text', key: 'sync.local', fallback: 'Saved locally' },
  synced: { icon: Check, tone: 'text-success-text', key: 'sync.synced', fallback: 'Synced' },
  syncing: { icon: Loader2, tone: 'text-accent-text', key: 'sync.syncing', fallback: 'Syncing…', spin: true },
  pending: { icon: RefreshCw, tone: 'text-warning-text', key: 'sync.pending', fallback: 'Unsynced changes' },
  offline: { icon: CloudOff, tone: 'text-content-subtle', key: 'sync.offline', fallback: 'Offline' },
  error: { icon: AlertTriangle, tone: 'text-danger-text', key: 'sync.error', fallback: 'Sync failed' },
  'storage-error': { icon: AlertTriangle, tone: 'text-danger-text', key: 'sync.storageError', fallback: 'Local save failed' },
}

/**
 * Compact sync affordance for the sidebar footer.
 *
 * Doubles as the manual "sync now" trigger. The label is not
 * colour-only: the icon changes shape per state as well.
 */
export function SyncStatusPill({ className = '', compact = false }) {
  const { t } = useTranslation()
  const { state, pendingCount, lastSyncTime, lastSyncError, persistenceError } = useSyncStatus()
  const syncWithBackend = useNotesStore((s) => s.syncWithBackend)
  const config = CONFIG[state]
  const Icon = config.icon
  const translatedLabel = t(config.key)
  const label =
    !translatedLabel || translatedLabel === config.key ? config.fallback : translatedLabel
  const canSync = !['local', 'offline', 'syncing', 'storage-error'].includes(state)

  const title =
    state === 'storage-error'
      ? `${label}: ${persistenceError?.detail || persistenceError?.message || 'Browser storage rejected the write'}`
      : state === 'local'
      ? t('sync.localHint', 'Notes are saved privately in this browser')
      : state === 'offline'
      ? t('sync.offlineHint', 'Changes are saved locally and will sync when you reconnect')
      : state === 'error'
      ? `${label}: ${lastSyncError}`
      : `${label} · ${formatSyncTime(lastSyncTime)}`

  if (compact) {
    return (
      <IconButton
        icon={Icon}
        label={canSync ? `${label}. Sync now` : label}
        onClick={canSync ? () => syncWithBackend({ notify: true }) : undefined}
        disabled={!canSync}
        data-sync-state={state}
        title={title}
        iconClassName={config.spin ? 'animate-spin' : ''}
        className={`qn-top-sync ${config.tone} ${className}`}
      >
        <span aria-live="polite" className="qn-sr-only">{label}</span>
      </IconButton>
    )
  }

  return (
    <button
      type="button"
      aria-label={canSync ? `${label}. Sync now` : label}
      onClick={canSync ? () => syncWithBackend({ notify: true }) : undefined}
      disabled={!canSync}
      data-sync-state={state}
      title={title}
      className={`min-w-0 gap-1.5 rounded-control px-1.5 py-1 flex items-center text-ui-xs font-medium transition-colors duration-fast disabled:cursor-default ${
 canSync ? 'hover:bg-surface-hover' : ''
 } ${config.tone} ${className}`}
    >
      <Icon className={`h-3.5 w-3.5 shrink-0 ${config.spin ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span className="truncate">
        {label}
        {state === 'pending' && pendingCount > 0 ? ` (${pendingCount})` : ''}
      </span>
      {/* Announced to screen readers when the state changes, not on every render. */}
      <span aria-live="polite" className="qn-sr-only">
        {label}
      </span>
    </button>
  )
}

/**
 * Per-note durability status. `syncStatus: pending` means IndexedDB already
 * has the change and the cloud has not acknowledged it; it must never be
 * presented as an indefinite local "Saving…" operation.
 */
export function SaveStatus({ note, className = '' }) {
  const { t } = useTranslation()
  const isLocalWorkspace = useNotesStore((state) => Boolean(state.user?.isLocal))
  const sync = useSyncStatus()
  const persistenceError = useNotesStore((state) => state.persistenceError)
  const sharedPending = useNotesStore((state) => Boolean(state.sharedDraftRevisions?.[note?.id]?.dirty))
  const pending = note?.syncStatus === 'pending' || sharedPending

  if (!note) return null

  if (persistenceError?.source === 'indexeddb') {
    return (
      <span className={`inline-flex items-center gap-1.5 text-ui-sm text-danger-text ${className}`}>
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        <span role="alert">{t('editor.localSaveFailed', 'Local save failed')}</span>
      </span>
    )
  }

  if (!isBackendConfigured() || isLocalWorkspace) {
    return (
      <span className={`inline-flex items-center gap-1.5 text-ui-sm text-success-text ${className}`}>
        <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t('editor.savedLocally', 'Saved locally')}</span>
      </span>
    )
  }

  let Icon = Check
  let tone = 'text-success-text'
  let spin = false
  let label = t('sync.synced', 'Synchronized')

  if (pending && sync.state === 'syncing') {
    Icon = Loader2
    tone = 'text-accent-text'
    spin = true
    label = t('sync.syncing', 'Synchronizing…')
  } else if (pending && sync.state === 'offline') {
    Icon = CloudOff
    tone = 'text-content-muted'
    label = t('editor.savedOffline', 'Saved locally · Offline')
  } else if (pending && sync.state === 'error') {
    Icon = AlertTriangle
    tone = 'text-danger-text'
    label = t('editor.savedSyncFailed', 'Saved locally · Sync failed')
  } else if (pending) {
    Icon = RefreshCw
    tone = 'text-warning-text'
    label = t('editor.waitingToSync', 'Saved locally · Waiting to sync')
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-ui-sm ${tone} ${className}`}>
      <Icon className={`h-3.5 w-3.5 ${spin ? 'animate-spin' : ''}`} aria-hidden="true" />
      <span aria-live="polite">{label}</span>
      {!pending && (
        <span className="hidden text-content-subtle sm:inline">
          · {formatSyncTime(note.updatedAt)}
        </span>
      )}
    </span>
  )
}
