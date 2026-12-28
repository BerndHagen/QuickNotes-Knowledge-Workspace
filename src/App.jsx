import toast from 'react-hot-toast'
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Sidebar from './components/Sidebar'
import ErrorBoundary from './components/ErrorBoundary'
import ReminderModal from './components/ReminderModal'
import { ThemeProvider } from './components/ThemeProvider'
import AuthScreen from './components/AuthScreen'
import { useNotesStore, useUIStore } from './store'
import { onConnectionChange } from './lib/utils'
import { backend, isBackendConfigured } from './lib/backend'
import { listenForDesktopAuthLinks } from './lib/desktopAuthLinks'
import { bridgeDesktopUpdates } from './lib/desktopUpdates'
import { createLocalUser, hasLocalSession, subscribeToLocalSession } from './lib/localSession'
import { useCommentMentions, useShareInvitations } from './lib/useCollaboration'
import { useAppShortcuts } from './lib/shortcuts'
import { useLayoutMode } from './hooks/useBreakpoint'
import { useKnowledgeIndexBridge } from './hooks/useKnowledgeIndex'
import { parseInternalNoteHref } from './lib/knowledge/links'
import { subscribeToCaptureCloud } from './lib/capture/cloud'
import { subscribeToDatabaseLifecycle, subscribeToWorkspaceMutations } from './lib/db'
import { AlertTriangle, PanelLeft, CloudOff, Info, RefreshCw } from 'lucide-react'
import { IconButton, Modal, Spinner, useEscapeKey, useFocusTrap } from './components/ui'
import TopChrome from './components/workspace/TopChrome'
import ResizablePane from './components/workspace/ResizablePane'
import InspectorPane from './components/workspace/InspectorPane'
import CatalogConflictBanner from './components/CatalogConflictBanner'
import PersistenceErrorBanner from './components/PersistenceErrorBanner'
import UpdateReadyBanner from './components/UpdateReadyBanner'
import CorruptedDataBanner from './components/CorruptedDataBanner'
import TodayAgenda from './components/workspace/TodayAgenda'

const MOBILE_HISTORY_SURFACE_KEYS = [
  'focusModeOpen',
  'editorSettingsOpen',
  'mobileInspectorOpen',
  'htmlEditorOpen',
  'imageUploadOpen',
  'linkModalOpen',
  'findReplaceOpen',
  'sharedNotesViewOpen',
  'shareModalOpen',
  'translateModalOpen',
  'tagManagerOpen',
  'termsModalOpen',
  'privacyModalOpen',
  'helpModalOpen',
  'noteTypesModalOpen',
  'tasksViewOpen',
  'smartViewModalOpen',
  'templateSaveOpen',
  'shortcutsModalOpen',
  'archiveViewOpen',
  'globalSearchOpen',
  'duplicateModalOpen',
  'versionHistoryOpen',
  'showTrash',
  'reminderModalOpen',
  'importModalOpen',
  'exportModalOpen',
  'settingsOpen',
  'quickNoteOpen',
]

const selectMobileHistorySurface = (state) =>
  MOBILE_HISTORY_SURFACE_KEYS.find((key) => state[key]) || null

const restoreMobileHistorySurface = (surface) => {
  const nextState = Object.fromEntries(MOBILE_HISTORY_SURFACE_KEYS.map((key) => [key, false]))
  if (MOBILE_HISTORY_SURFACE_KEYS.includes(surface)) nextState[surface] = true
  useUIStore.setState(nextState)
}

const NoteEditor = lazy(() => import('./components/NoteEditor'))
const NotesList = lazy(() => import('./components/NotesList'))
const NotesGrid = lazy(() => import('./components/NotesGrid'))
const PasswordRecoveryScreen = lazy(() => import('./components/PasswordRecoveryScreen'))
const QuickNoteModal = lazy(() => import('./components/QuickNoteModal'))
const SettingsModal = lazy(() => import('./components/SettingsModal'))
const ExportModal = lazy(() => import('./components/ExportModal'))
const ImportModal = lazy(() => import('./components/ImportModal'))
const TrashView = lazy(() => import('./components/TrashView'))
const VersionHistoryModal = lazy(() => import('./components/VersionHistoryModal'))
const DuplicateDetectionModal = lazy(() => import('./components/DuplicateDetectionModal'))
const GlobalSearchModal = lazy(() => import('./components/GlobalSearchModal'))
const FocusMode = lazy(() => import('./components/FocusMode'))
const ArchiveView = lazy(() => import('./components/ArchiveView'))
const ShareNoteModal = lazy(() => import('./components/ShareNoteModal'))
const SharedNotesView = lazy(() => import('./components/SharedNotesView'))
const KeyboardShortcutsModal = lazy(() => import('./components/KeyboardShortcutsModal'))
const NoteTypesModal = lazy(() => import('./components/NoteTypesModal'))
const TasksView = lazy(() => import('./components/TasksView'))
const SmartViewModal = lazy(() => import('./components/SmartViewModal'))
const SaveTemplateModal = lazy(() => import('./components/SaveTemplateModal'))
const HelpModal = lazy(() => import('./components/HelpModal'))
const PrivacyModal = lazy(() => import('./components/PrivacyModal'))
const TermsModal = lazy(() => import('./components/TermsModal'))
const TagManagerModal = lazy(() => import('./components/TagManagerModal'))
const TranslateModal = lazy(() => import('./components/TranslateModal'))
const EditorSettingsModal = lazy(() => import('./components/EditorSettingsModal'))

function AppLoading() {
  return (
    <div className="flex min-h-[100dvh] items-center justify-center bg-app">
      <div className="flex items-center gap-3 rounded-control border border-subtle bg-surface-raised px-4 py-3 shadow-sm">
        <Spinner size="lg" label="Loading your workspace" />
        <div>
          <p className="text-ui-md font-semibold text-content">Opening QuickNotes</p>
          <p className="text-ui-sm text-content-muted">Preparing your workspace…</p>
        </div>
      </div>
    </div>
  )
}

function DeferredSurfaceFallback() {
  return (
    <div
      role="status"
      className="fixed inset-0 z-dialog flex items-center justify-center bg-[var(--qn-overlay)]"
    >
      <div className="rounded-card border border-subtle bg-surface-raised px-5 py-4 shadow-lg">
        <Spinner label="Loading this view" />
      </div>
    </div>
  )
}

function EditorLoading() {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center bg-surface-raised">
      <Spinner label="Loading the editor" />
    </div>
  )
}

export default function App() {
  useKnowledgeIndexBridge()
  const {
    notes,
    sharedNotes,
    selectedNoteId,
    setSelectedNote,
    navigateToKnowledgeTarget,
    setIsOnline,
    syncWithBackend,
    isOnline,
    user,
    activateCloudUser,
    activateLocalUser,
    deactivateWorkspace,
    setIsAuthChecked,
  } = useNotesStore()
  const {
    sidebarOpen,
    setSidebarOpen,
    desktopSidebarOpen,
    setDesktopSidebarOpen,
    notesListWidth,
    setNotesListWidth,
    notesListOpen,
    toggleNotesList,
    inspectorOpen,
    setInspectorOpen,
    toggleInspector,
    mobileInspectorOpen,
    setMobileInspectorOpen,
    inspectorWidth,
    setInspectorWidth,
    setNoteTypesModalOpen,
    setFindReplaceOpen,
    setExportModalOpen,
    setImportModalOpen,
    setGlobalSearchOpen,
    setFocusModeOpen,
    focusModeOpen,
    setShortcutsModalOpen,
    setSettingsOpen,
    setQuickNoteOpen,
    setLinkModalOpen,
    mobileView,
    setMobileView,
    viewMode,
    quickNoteOpen,
    settingsOpen,
    exportModalOpen,
    importModalOpen,
    showTrash,
    versionHistoryOpen,
    duplicateModalOpen,
    globalSearchOpen,
    archiveViewOpen,
    shortcutsModalOpen,
    noteTypesModalOpen,
    tasksViewOpen,
    todayAgendaOpen,
    setTodayAgendaOpen,
    smartViewModalOpen,
    templateSaveOpen,
    helpModalOpen,
    privacyModalOpen,
    termsModalOpen,
    tagManagerOpen,
    translateModalOpen,
    shareModalOpen,
    sharedNotesViewOpen,
    editorSettingsOpen,
  } = useUIStore()
  const modalHistorySurface = useUIStore(selectMobileHistorySurface)

  const [isLoading, setIsLoading] = useState(true)
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false)
  const [databaseLifecycle, setDatabaseLifecycle] = useState(null)
  const [updateReady, setUpdateReady] = useState(false)
  const { isCompact, isWide, isXWide, sidebarIsOverlay } = useLayoutMode()
  const sidebarToggleRef = useRef(null)
  const mobileSidebarToggleRef = useRef(null)
  const sidebarRef = useRef(null)
  const mobileHistoryReadyRef = useRef(false)
  const closingSurfaceRef = useRef(false)
  const sidebarOverlayOpen = Boolean(user && sidebarIsOverlay && sidebarOpen)
  const mobileHistorySurface = modalHistorySurface || (sidebarOverlayOpen ? 'sidebar' : null)

  const toggleSidebar = useCallback(() => {
    const nextOpen = !sidebarOpen
    setSidebarOpen(nextOpen)
    if (!sidebarIsOverlay) setDesktopSidebarOpen(nextOpen)
  }, [setDesktopSidebarOpen, setSidebarOpen, sidebarIsOverlay, sidebarOpen])

  useShareInvitations()
  useCommentMentions()

  useEffect(() => subscribeToDatabaseLifecycle(setDatabaseLifecycle), [])

  useEffect(() => subscribeToLocalSession((active) => {
    const currentUser = useNotesStore.getState().user
    if (active) {
      // Never let a browser-only session replace an authenticated cloud
      // account. A signed-out peer tab may join the local workspace.
      if (!currentUser) void activateLocalUser(createLocalUser())
      return
    }

    if (currentUser?.isLocal) {
      // Persist the peer tab's in-memory draft before clearing its workspace.
      // A failed write leaves the workspace open with the normal persistence
      // error instead of pretending that sign-out completed safely.
      void deactivateWorkspace()
    }
  }), [activateLocalUser, deactivateWorkspace])

  useEffect(() => {
    const ready = (event) => setUpdateReady(event.detail || true)
    window.addEventListener('quicknotes:update-ready', ready)
    // The desktop updater feeds the same card as the web service worker.
    const stopDesktopUpdates = bridgeDesktopUpdates()
    return () => {
      window.removeEventListener('quicknotes:update-ready', ready)
      stopDesktopUpdates()
    }
  }, [])

  useEffect(() => {
    if (!user) return undefined
    return subscribeToWorkspaceMutations((mutation) => {
      void useNotesStore.getState().applyExternalWorkspaceMutation(mutation).catch((error) => {
        useNotesStore.setState({
          persistenceError: {
            source: 'indexeddb',
            message: error?.message || 'Another tab changed this workspace, but the update could not be reviewed.',
            occurredAt: new Date().toISOString(),
          },
        })
      })
    })
  }, [user])

  useEffect(() => {
    if (!user || !sidebarIsOverlay) {
      mobileHistoryReadyRef.current = false
      return undefined
    }

    const handlePopState = (event) => {
      // Closing a dialog steps back over its own entry. That is bookkeeping,
      // not the user going back, so whatever was opened since stays open.
      if (closingSurfaceRef.current) {
        closingSurfaceRef.current = false
        if (isCompact && useUIStore.getState().mobileView === 'editor' && event.state?.qnMobileView !== 'editor') {
          window.history.pushState({ ...(event.state || {}), qnMobileView: 'editor' }, document.title)
        }
        return
      }
      if (isCompact) {
        setMobileView(event.state?.qnMobileView === 'editor' ? 'editor' : 'notes')
      }
      const surface = event.state?.qnMobileSurface || null
      restoreMobileHistorySurface(surface)
      setSidebarOpen(surface === 'sidebar')
    }
    window.addEventListener('popstate', handlePopState)

    // The persisted desktop sidebar starts open. Let the responsive sidebar
    // effect close it before history tracking begins, so loading on a phone
    // never creates a phantom drawer entry.
    const readyFrame = requestAnimationFrame(() => {
      const state = window.history.state || {}
      const nextState = { ...state }
      delete nextState.qnMobileSurface
      if (isCompact && !nextState.qnMobileView) nextState.qnMobileView = 'notes'
      window.history.replaceState(nextState, document.title)
      if (isCompact) {
        setMobileView(nextState.qnMobileView === 'editor' ? 'editor' : 'notes')
      }
      mobileHistoryReadyRef.current = true
    })

    return () => {
      cancelAnimationFrame(readyFrame)
      mobileHistoryReadyRef.current = false
      window.removeEventListener('popstate', handlePopState)
    }
  }, [isCompact, setMobileView, setSidebarOpen, sidebarIsOverlay, user])

  useEffect(() => {
    if (!mobileHistoryReadyRef.current) return
    const state = window.history.state || {}
    const currentSurface = state.qnMobileSurface || null
    if (currentSurface === mobileHistorySurface) return

    if (mobileHistorySurface) {
      const nextState = { ...state, qnMobileSurface: mobileHistorySurface }
      if (currentSurface) window.history.replaceState(nextState, document.title)
      else window.history.pushState(nextState, document.title)
      return
    }

    if (!currentSurface) return
    if (isCompact && useUIStore.getState().mobileView === 'editor' && state.qnMobileView !== 'editor') {
      // A note was opened from this surface: its entry becomes the note's.
      const nextState = { ...state, qnMobileView: 'editor' }
      delete nextState.qnMobileSurface
      window.history.replaceState(nextState, document.title)
      return
    }
    closingSurfaceRef.current = true
    window.history.back()
  }, [isCompact, mobileHistorySurface])

  useEffect(() => {
    if (!mobileHistoryReadyRef.current || mobileView !== 'editor') return
    if (window.history.state?.qnMobileView === 'editor') return
    // An open surface hands its entry over when it closes, see above.
    if (window.history.state?.qnMobileSurface) return
    window.history.pushState(
      { ...(window.history.state || {}), qnMobileView: 'editor' },
      document.title
    )
  }, [mobileView])

  useEffect(() => {
    if (mobileInspectorOpen && (!isCompact || viewMode === 'grid' || !selectedNoteId)) {
      setMobileInspectorOpen(false)
    }
  }, [isCompact, mobileInspectorOpen, selectedNoteId, setMobileInspectorOpen, viewMode])

  useEffect(() => {
    let disposed = false

    const finishSessionCheck = () => {
      if (disposed) return
      setIsAuthChecked(true)
      setIsLoading(false)
    }

    const activateStoredLocalWorkspace = async () => {
      if (hasLocalSession()) await activateLocalUser(createLocalUser())
    }

    if (!isBackendConfigured()) {
      void activateStoredLocalWorkspace().finally(finishSessionCheck)
      return () => {
        disposed = true
      }
    }

    const checkSession = async () => {
      try {
        const {
          data: { session },
        } = await backend.auth.getSession()
        if (session?.user) await activateCloudUser(session.user, { adoptUnowned: true })
        // A local workspace outlives a reload even on a cloud-capable build.
        else await activateStoredLocalWorkspace()
      } catch {
        await activateStoredLocalWorkspace()
      } finally {
        finishSessionCheck()
      }
    }

    checkSession()

    const {
      data: { subscription },
    } = backend.auth.onAuthStateChange((event, session) => {
      if ((event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY') && session?.user) {
        if (event === 'PASSWORD_RECOVERY') setIsPasswordRecovery(true)
        // Supabase advises deferring additional client work outside the auth callback.
        setTimeout(() => {
          void activateCloudUser(session.user)
        }, 0)
      } else if (event === 'SIGNED_OUT') {
        setIsPasswordRecovery(false)
        setTimeout(() => {
          void deactivateWorkspace()
        }, 0)
      }
    })

    // Password-reset and email-change links reach the desktop app as
    // quicknotes:// URLs; completing them raises the same auth events.
    const stopDesktopAuthLinks = listenForDesktopAuthLinks(backend, {
      onError: (message) => toast.error(message || 'This sign-in link could not be used. Request a new one.'),
    })

    return () => {
      disposed = true
      subscription?.unsubscribe()
      stopDesktopAuthLinks()
    }
  }, [activateCloudUser, activateLocalUser, deactivateWorkspace, setIsAuthChecked])

  useEffect(() => {
    if (user) useNotesStore.getState().cleanupExpiredTrash()
  }, [user])

  useEffect(() => {
    return onConnectionChange((online) => {
      setIsOnline(online)
      if (online && user && !user.isLocal && !document.hidden) {
        const lastSync = useNotesStore.getState().lastSyncTime
        const elapsed = lastSync ? Date.now() - new Date(lastSync).getTime() : Infinity
        if (elapsed > 30000) syncWithBackend()
      }
    })
  }, [user, setIsOnline, syncWithBackend])

  useEffect(() => {
    if (!isOnline || !user || user.isLocal) return undefined
    let cancelled = false

    const loadWorkspace = async () => {
      await useNotesStore.getState().loadSharedNotes()
      const syncSucceeded = useUIStore.getState().syncOnStartup
        ? await syncWithBackend()
        : false

      if (
        !cancelled &&
        syncSucceeded &&
        useNotesStore.getState().notes.length === 0 &&
        !localStorage.getItem(`quicknotes-setup-${user.id}`)
      ) {
        useNotesStore.getState().initializeStarterContent()
        localStorage.setItem(`quicknotes-setup-${user.id}`, 'true')
        await useNotesStore.getState().syncWithBackend()
      }
    }

    void loadWorkspace()
    return () => {
      cancelled = true
    }
  }, [user, isOnline, syncWithBackend])

  useEffect(() => {
    if (!isOnline || !user || user.isLocal) return undefined
    let refreshTimer = null
    const subscription = subscribeToCaptureCloud(user.id, () => {
      if (refreshTimer) clearTimeout(refreshTimer)
      refreshTimer = setTimeout(() => {
        const state = useNotesStore.getState()
        if (!state.isSyncing && navigator.onLine && document.visibilityState === 'visible') {
          void state.syncWithBackend()
        }
      }, 300)
    })
    return () => {
      if (refreshTimer) clearTimeout(refreshTimer)
      subscription.unsubscribe()
    }
  }, [user, isOnline])

  useEffect(() => {
    if (!user || user.isLocal || !isOnline) return
    const { autoSync, syncInterval } = useUIStore.getState()
    if (!autoSync || !syncInterval) return

    const intervalId = setInterval(
      () => {
        const { autoSync: stillOn } = useUIStore.getState()
        const { isSyncing } = useNotesStore.getState()
        if (stillOn && !isSyncing && navigator.onLine) syncWithBackend()
      },
      syncInterval * 60 * 1000
    )
    return () => clearInterval(intervalId)
  }, [user, isOnline, syncWithBackend])

  useEffect(() => {
    if (!user) return
    const url = new URL(window.location.href)
    let handledLaunchAction = false

    if (url.searchParams.has('share') && !user.isLocal) {
      useUIStore.getState().setSharedNotesViewOpen(true)
      url.searchParams.delete('share')
      handledLaunchAction = true
    }

    if (url.searchParams.get('action') === 'new') {
      setQuickNoteOpen(true)
      url.searchParams.delete('action')
      handledLaunchAction = true
    }

    if (handledLaunchAction) {
      const search = url.searchParams.toString()
      window.history.replaceState(
        {},
        document.title,
        `${url.pathname}${search ? `?${search}` : ''}${url.hash}`
      )
    }
  }, [setQuickNoteOpen, user])

  useEffect(() => {
    if (!user) return undefined
    const openRoute = () => {
      const target = parseInternalNoteHref(window.location.hash)
      if (target?.noteId) navigateToKnowledgeTarget(target, { replace: true })
    }
    openRoute()
    window.addEventListener('hashchange', openRoute)
    return () => window.removeEventListener('hashchange', openRoute)
  }, [navigateToKnowledgeTarget, notes, sharedNotes, user])

  useEffect(() => {
    if (!user || viewMode === 'grid' || todayAgendaOpen || selectedNoteId || notes.length === 0) return
    const firstAvailableNote = notes.find((note) => !note.deleted && !note.archived)
    if (firstAvailableNote) setSelectedNote(firstAvailableNote.id)
  }, [notes, selectedNoteId, setSelectedNote, todayAgendaOpen, user, viewMode])

  // Today has no selected note, so any note that becomes selected was opened
  // on purpose (from the agenda, My Tasks, search, history or a new note) and
  // must replace the agenda instead of loading behind it.
  useLayoutEffect(() => {
    if (todayAgendaOpen && selectedNoteId) setTodayAgendaOpen(false)
  }, [selectedNoteId, setTodayAgendaOpen, todayAgendaOpen])

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible' || !user || user.isLocal || !isOnline) return
      if (!useUIStore.getState().autoSync) return
      const lastSync = useNotesStore.getState().lastSyncTime
      const elapsed = lastSync ? Date.now() - new Date(lastSync).getTime() : Infinity
      if (elapsed > 300000) syncWithBackend()
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [user, isOnline, syncWithBackend])

  /**
   * Shortcut handlers are resolved against the user's saved bindings and
   * suppressed while typing unless the binding opts in — see
   * lib/shortcuts.js.
   */
  const shortcutHandlers = useMemo(
    () => ({
      newNote: () => setQuickNoteOpen(true),
      globalSearch: () => setGlobalSearchOpen(true),
      findReplace: () => setFindReplaceOpen(true),
      toggleSidebar: () => toggleSidebar(),
      focusMode: () => setFocusModeOpen(true),
      settings: () => setSettingsOpen(true),
      shortcuts: () => setShortcutsModalOpen(true),
      templates: () => setNoteTypesModalOpen(true),
      export: () => setExportModalOpen(true),
      import: () => setImportModalOpen(true),
      insertLink: () => setLinkModalOpen(true),
      duplicate: () => {
        const { selectedNoteId, duplicateNote } = useNotesStore.getState()
        if (selectedNoteId) duplicateNote(selectedNoteId)
      },
      archive: () => {
        const { selectedNoteId, archiveNote } = useNotesStore.getState()
        if (selectedNoteId) archiveNote(selectedNoteId)
      },
    }),
    [
      setQuickNoteOpen,
      setGlobalSearchOpen,
      setFindReplaceOpen,
      toggleSidebar,
      setFocusModeOpen,
      setSettingsOpen,
      setShortcutsModalOpen,
      setNoteTypesModalOpen,
      setExportModalOpen,
      setImportModalOpen,
      setLinkModalOpen,
    ]
  )

  useAppShortcuts(shortcutHandlers, { enabled: !!user })

  /**
   * On compact and medium layouts the sidebar overlays the workspace, so
   * it must start closed — otherwise it covers the note list on load.
   */
  useEffect(() => {
    setSidebarOpen(sidebarIsOverlay ? false : desktopSidebarOpen)
  }, [desktopSidebarOpen, sidebarIsOverlay, setSidebarOpen])

  const closeSidebarAfterNavigation = useCallback(() => {
    if (!sidebarIsOverlay) return
    setSidebarOpen(false)
    requestAnimationFrame(() => sidebarToggleRef.current?.focus())
  }, [sidebarIsOverlay, setSidebarOpen])

  const closeSidebarOverlay = useCallback(() => {
    if (sidebarIsOverlay) setSidebarOpen(false)
  }, [setSidebarOpen, sidebarIsOverlay])

  const returnToMobileNotes = useCallback(() => {
    if (isCompact && window.history.state?.qnMobileView === 'editor') {
      window.history.back()
      return
    }
    setMobileView('notes')
  }, [isCompact, setMobileView])

  useFocusTrap(sidebarRef, sidebarOverlayOpen)
  useEscapeKey(sidebarOverlayOpen, closeSidebarOverlay)

  if (databaseLifecycle) {
    const blocked = databaseLifecycle.type === 'blocked'
    return (
      <ThemeProvider>
        <main className="flex min-h-[100dvh] items-center justify-center bg-app p-5 text-content">
          <section role="alert" className="w-full max-w-xl border border-warning-border bg-surface-raised p-5 shadow-lg">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning-text" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <h1 className="text-ui-lg font-semibold">Reload QuickNotes to continue</h1>
                <p className="mt-2 text-ui-md text-content-muted">
                  {blocked
                    ? 'Another open QuickNotes tab is preventing a required local database upgrade. Close or reload the other tab, then reload this one.'
                    : 'A newer QuickNotes tab upgraded the local database. This tab stopped editing so it cannot save through an outdated schema.'}
                </p>
                <button
                  type="button"
                  className="mt-4 inline-flex min-h-9 items-center gap-2 rounded-control bg-accent px-3 font-medium text-on-accent hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  onClick={() => window.location.reload()}
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  Reload application
                </button>
              </div>
            </div>
          </section>
        </main>
      </ThemeProvider>
    )
  }

  if (isLoading) {
    return (
      <ThemeProvider>
        <AppLoading />
      </ThemeProvider>
    )
  }

  if (!user) {
    return (
      <ThemeProvider>
        <AuthScreen />
        <Suspense fallback={<DeferredSurfaceFallback />}>
          {helpModalOpen && <HelpModal />}
          {privacyModalOpen && <PrivacyModal />}
          {termsModalOpen && <TermsModal />}
        </Suspense>
      </ThemeProvider>
    )
  }

  if (isPasswordRecovery) {
    return (
      <ThemeProvider>
        <Suspense fallback={<AppLoading />}>
          <PasswordRecoveryScreen
            onComplete={() => setIsPasswordRecovery(false)}
            onCancel={() => backend.auth.signOut()}
          />
        </Suspense>
      </ThemeProvider>
    )
  }

  const showList = isCompact ? mobileView === 'notes' : notesListOpen
  const showEditor = !isCompact || mobileView === 'editor'
  const compactEditorActive = isCompact && (
    showEditor || (viewMode === 'grid' && Boolean(selectedNoteId))
  )
  const showTodayAgenda = todayAgendaOpen
  const showInspector = viewMode !== 'grid' && isXWide && inspectorOpen && Boolean(selectedNoteId)

  const topSidebarToggle = (
    <IconButton
      ref={sidebarToggleRef}
      icon={PanelLeft}
      tone="onBanner"
      active={sidebarOpen}
      label={sidebarOpen ? 'Hide navigation' : 'Show navigation'}
      aria-pressed={sidebarOpen}
      aria-expanded={sidebarOpen}
      aria-controls="qn-sidebar"
      data-dialog-return-focus
      onClick={toggleSidebar}
    />
  )

  const mobileSidebarToggle = (
    <IconButton
      ref={mobileSidebarToggleRef}
      icon={PanelLeft}
      active={sidebarOpen}
      label={sidebarOpen ? 'Hide navigation' : 'Show navigation'}
      aria-pressed={sidebarOpen}
      aria-expanded={sidebarOpen}
      aria-controls="qn-sidebar"
      data-dialog-return-focus
      onClick={toggleSidebar}
    />
  )

  const notesList = (
    <Suspense fallback={<EditorLoading />}>
      <NotesList
        sidebarToggle={isCompact ? mobileSidebarToggle : null}
        onOpenNote={() => isCompact && setMobileView('editor')}
      />
    </Suspense>
  )

  return (
    <ThemeProvider>
      <div className={`qn-workspace-frame flex h-[100dvh] flex-col overflow-hidden bg-app text-content ${compactEditorActive ? 'qn-compact-editor-active' : ''}`}>
        <a href="#qn-main" className="qn-skip-link">
          Skip to content
        </a>

        <TopChrome
          inactive={sidebarOverlayOpen}
          navigationToggle={topSidebarToggle}
          collectionOpen={notesListOpen}
          onToggleCollection={toggleNotesList}
          showCollectionControl={viewMode !== 'grid'}
          inspectorOpen={inspectorOpen}
          onToggleInspector={toggleInspector}
          showInspectorControl={viewMode !== 'grid' && isXWide && Boolean(selectedNoteId)}
        />

        <CatalogConflictBanner />
        <PersistenceErrorBanner />
        <CorruptedDataBanner />
        <UpdateReadyBanner ready={updateReady} />

        {sidebarIsOverlay && sidebarOpen && (
          <div
            className="qn-sidebar-scrim fixed inset-x-0 bottom-0 z-drawer animate-fade-in bg-[var(--qn-overlay)]"
            onClick={() => setSidebarOpen(false)}
            aria-hidden="true"
          />
        )}

        <div className="flex min-h-0 flex-1">
          <div
            ref={sidebarRef}
            id="qn-sidebar"
            /**
             * A closed drawer is translated off-screen but still rendered, so
             * without `inert` its buttons stay in the tab order and a keyboard
             * user can focus controls they cannot see.
             *
             * `inert` takes a string because React 18 passes unknown
             * attributes through verbatim.
             */
            inert={sidebarIsOverlay && !sidebarOpen ? '' : undefined}
            aria-hidden={sidebarIsOverlay && !sidebarOpen ? 'true' : undefined}
            role={sidebarOverlayOpen ? 'dialog' : undefined}
            aria-modal={sidebarOverlayOpen ? 'true' : undefined}
            aria-label={sidebarOverlayOpen ? 'Navigation' : undefined}
            className={[
              'qn-sidebar-frame shrink-0 border-r border-subtle transition-transform duration-base ease-qn-out',
              sidebarIsOverlay
                ? `fixed bottom-0 left-0 z-drawer w-[min(84vw,var(--qn-sidebar-width))] shadow-lg ${
                    sidebarOpen ? 'translate-x-0' : '-translate-x-full'
                  }`
                : `relative w-sidebar ${sidebarOpen ? '' : 'hidden'}`,
            ].join(' ')}
          >
            <Sidebar onNavigate={closeSidebarAfterNavigation} />
          </div>

          <div
            inert={sidebarOverlayOpen ? '' : undefined}
            aria-hidden={sidebarOverlayOpen ? 'true' : undefined}
            className="flex min-w-0 flex-1"
          >
            <div
              id="qn-main"
              tabIndex={-1}
              className="flex min-w-0 flex-1 flex-col outline-none"
            >
              {viewMode === 'grid' ? (
                <div className="min-h-0 flex-1 overflow-hidden">
                  <Suspense fallback={<EditorLoading />}>
                    <NotesGrid sidebarToggle={isCompact ? mobileSidebarToggle : null} />
                  </Suspense>
                </div>
              ) : (
                <div className="flex min-h-0 flex-1">
                  {showList && (
                    isCompact ? (
                      <div id="qn-collection-pane" className="qn-note-list-pane flex min-h-0 w-full shrink-0 flex-col">
                        {notesList}
                      </div>
                    ) : (
                      <ResizablePane
                        id="qn-collection-pane"
                        label="note list"
                        width={notesListWidth}
                        minWidth={280}
                        maxWidth={isWide ? 420 : 360}
                        onResizeEnd={setNotesListWidth}
                        className="qn-note-list-pane flex flex-col border-r border-subtle"
                      >
                        {notesList}
                      </ResizablePane>
                    )
                  )}

                  <main className={`qn-editor-pane min-w-0 flex-1 ${showEditor ? 'flex' : 'hidden'}`}>
                    <ErrorBoundary>
                      {showTodayAgenda ? (
                        <section className="flex min-h-0 w-full flex-1 flex-col overflow-y-auto bg-surface-base" aria-label="Today">
                          {isCompact && (
                            <button
                              type="button"
                              className="border-b border-subtle px-4 py-3 text-left text-ui-sm font-semibold text-content-muted hover:bg-surface-hover"
                              onClick={() => {
                                setTodayAgendaOpen(false)
                                returnToMobileNotes()
                              }}
                            >
                              Back to notes
                            </button>
                          )}
                          <div className="w-full px-4 py-5 sm:px-6">
                            <h1 className="mx-auto mb-4 max-w-3xl text-title-md font-semibold text-content">Today</h1>
                            <TodayAgenda />
                          </div>
                        </section>
                      ) : (
                        <Suspense fallback={<EditorLoading />}>
                          <NoteEditor onBack={returnToMobileNotes} showBack={isCompact} />
                        </Suspense>
                      )}
                    </ErrorBoundary>
                  </main>
                </div>
              )}
            </div>

            {showInspector && (
              <ResizablePane
                label="inspector"
                width={inspectorWidth}
                minWidth={260}
                maxWidth={380}
                edge="left"
                onResizeEnd={setInspectorWidth}
                className="border-l border-subtle"
              >
                <InspectorPane onClose={() => setInspectorOpen(false)} />
              </ResizablePane>
            )}
          </div>
        </div>

        <Modal
          open={Boolean(isCompact && viewMode !== 'grid' && selectedNoteId && mobileInspectorOpen)}
          onClose={() => setMobileInspectorOpen(false)}
          title="Note details"
          description="Properties, outline, and connected notes."
          icon={Info}
          size="lg"
          bodyPadding="none"
          contentClassName="h-[min(90dvh,760px)]"
        >
          <InspectorPane embedded onClose={() => setMobileInspectorOpen(false)} />
        </Modal>

        <ReminderModal />
        <Suspense fallback={<DeferredSurfaceFallback />}>
          {quickNoteOpen && <QuickNoteModal />}
          {settingsOpen && <SettingsModal />}
          {exportModalOpen && <ExportModal />}
          {importModalOpen && <ImportModal />}
          {showTrash && <TrashView />}
          {versionHistoryOpen && <VersionHistoryModal />}
          {duplicateModalOpen && <DuplicateDetectionModal />}
          {globalSearchOpen && <GlobalSearchModal />}
          {archiveViewOpen && <ArchiveView />}
          {shortcutsModalOpen && <KeyboardShortcutsModal />}
          {noteTypesModalOpen && (
            <NoteTypesModal onCreated={() => isCompact && setMobileView('editor')} />
          )}
          {tasksViewOpen && <TasksView />}
          {smartViewModalOpen && <SmartViewModal />}
          {templateSaveOpen && <SaveTemplateModal />}
          {helpModalOpen && <HelpModal />}
          {privacyModalOpen && <PrivacyModal />}
          {termsModalOpen && <TermsModal />}
          {tagManagerOpen && <TagManagerModal />}
          {translateModalOpen && <TranslateModal />}
          {shareModalOpen && <ShareNoteModal />}
          {sharedNotesViewOpen && <SharedNotesView />}
          {editorSettingsOpen && <EditorSettingsModal />}
          {focusModeOpen && <FocusMode />}
        </Suspense>

        {!isOnline && !user.isLocal && (
          <div
            role="status"
            className="qn-safe-bottom fixed bottom-4 left-1/2 z-toast flex -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--qn-warning-border)] bg-warning-soft px-4 py-2 text-ui-md font-medium text-warning-text shadow-md"
          >
            <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            Offline — changes are saved on this device
          </div>
        )}
      </div>
    </ThemeProvider>
  )
}
