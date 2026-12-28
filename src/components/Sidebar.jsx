import { useMemo, useRef, useState } from 'react'
import {
  Archive,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  HelpCircle,
  Copy,
  FolderOpen,
  Keyboard,
  BookOpenText,
  ListChecks,
  ListFilter,
  LogOut,
  Monitor,
  Moon,
  Pencil,
  Plus,
  Settings,
  Star,
  Sun,
  Trash2,
  Users,
  X,
} from 'lucide-react'
import { useNotesStore, useThemeStore, useUIStore } from '../store'
import { useTranslation } from '../lib/useTranslation'
import { getFolderIcon } from '../lib/folderIcons'
import { isBackendConfigured } from '../lib/backend'
import { collectTodayAgenda } from '../lib/today'
import { collectWorkspaceTasks, getTaskSummary } from '../lib/workspaceTasks'
import { filterNotes } from '../lib/filterNotes'
import { filterBySmartView, getSmartViewScope } from '../lib/smartViews'
import { Avatar, Menu, MenuItem, MenuSeparator, TagChip } from './ui'
import { FolderDialog, ConfirmDialog } from './FolderDialogs'

/**
 * Navigation row. A real `<button>`, so the rail is reachable by Tab and
 * operable with Enter/Space.
 */
function NavItem({ icon: Icon, label, count, showCount = false, selected, onClick, iconColor, trailing }) {
  return (
    <div className="group relative flex items-center">
      <button
        type="button"
        onClick={onClick}
        aria-current={selected ? 'page' : undefined}
        className={`qn-touch-target flex w-full items-center gap-3 rounded-control px-2.5 py-[7px] text-left transition-colors duration-fast ${
 selected
 ? 'bg-nav-active text-nav-active-text'
            : 'text-nav-muted hover:bg-nav-hover hover:text-nav-text'
        }`}
      >
        <Icon
          className="h-[17px] w-[17px] shrink-0"
          style={iconColor ? { color: iconColor } : undefined}
          aria-hidden="true"
        />
        <span className={`min-w-0 flex-1 truncate text-ui-lg ${selected ? 'font-semibold' : 'font-medium'}`}>
          {label}
        </span>
        {(showCount || count > 0) && (
          <span className="shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-ui-xs font-semibold tabular-nums text-nav-muted">
            {count > 999 ? '999+' : count}
          </span>
        )}
      </button>
      {trailing}
    </div>
  )
}

function SectionHeader({ label, expanded, onToggle, action }) {
  return (
    <div className="flex items-center justify-between gap-1 pl-1.5 pr-1">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={expanded}
        className="qn-touch-target flex min-w-0 flex-1 items-center gap-1.5 rounded-control py-1 pr-1 text-ui-xs font-semibold uppercase tracking-[0.08em] text-nav-subtle transition-colors duration-fast hover:text-nav-muted"
      >
        <ChevronDown
          className={`h-3 w-3 shrink-0 transition-transform duration-fast ${expanded ? '' : '-rotate-90'}`}
          aria-hidden="true"
        />
        <span className="truncate">{label}</span>
      </button>
      {action}
    </div>
  )
}

/** The rail's only icon control; every icon on it answers the pointer alike. */
function NavIconButton({ icon: Icon, label, onClick, className = '' }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`qn-square-control inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-control text-nav-subtle transition-colors duration-fast hover:bg-nav-active hover:text-nav-text ${className}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
    </button>
  )
}

/** One full-width divider for every section boundary in the navigation rail. */
function NavSeparator({ className = '' }) {
  return <div aria-hidden="true" className={`qn-nav-separator border-t border-nav-border ${className}`} />
}

export default function Sidebar({ onNavigate }) {
  const { t } = useTranslation()
  const {
    folders,
    tags,
    savedViews,
    notes,
    selectedFolderId,
    selectedTagFilter,
    selectedSmartViewId,
    createFolder,
    updateFolder,
    deleteFolder,
    setSelectedFolder,
    setSelectedTagFilter,
    setSelectedSmartView,
    setSelectedNote,
    user,
    sharedNotes,
    pendingShares,
    logout,
  } = useNotesStore()

  const { theme, setTheme } = useThemeStore()
  const {
    setSidebarOpen,
    setSettingsOpen,
    setShowTrash,
    setDuplicateModalOpen,
    setArchiveViewOpen,
    setNoteTypesModalOpen,
    setTasksViewOpen,
    todayAgendaOpen,
    setTodayAgendaOpen,
    setMobileView,
    setTagManagerOpen,
    setSharedNotesViewOpen,
    setHelpModalOpen,
    setShortcutsModalOpen,
    setSmartViewModalOpen,
  } = useUIStore()

  const [sections, setSections] = useState({ smartViews: true, folders: true, tags: true })
  const [folderDialog, setFolderDialog] = useState(null)
  const [folderMenu, setFolderMenu] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const [isSigningOut, setIsSigningOut] = useState(false)
  const accountRef = useRef(null)
  const [accountOpen, setAccountOpen] = useState(false)

  /**
   * Every count the rail shows, from a single pass over `notes` — a row
   * filtering the array itself would cost one full scan per folder and tag
   * on every render.
   */
  const counts = useMemo(() => {
    const byFolder = new Map()
    const byTag = new Map()
    let all = 0
    let favorites = 0
    let trash = 0
    let archive = 0

    for (const note of notes) {
      if (note.deleted) {
        trash += 1
        continue
      }
      if (note.folderId) byFolder.set(note.folderId, (byFolder.get(note.folderId) || 0) + 1)
      for (const tag of note.tags || []) byTag.set(tag, (byTag.get(tag) || 0) + 1)
      if (note.archived) {
        archive += 1
        continue
      }
      all += 1
      if (note.starred) favorites += 1
    }
    return { byFolder, byTag, all, favorites, trash, archive }
  }, [notes])
  const taskSummary = useMemo(
    () => getTaskSummary(collectWorkspaceTasks(notes)),
    [notes]
  )
  const todayCount = useMemo(() => {
    const agenda = collectTodayAgenda(notes)
    return agenda.dueTasks.length + agenda.reminders.length + agenda.meetings.length
  }, [notes])
  const sharedCount = useMemo(() => {
    const accepted = (Array.isArray(sharedNotes) ? sharedNotes : [])
      .filter((share) => share?.notes?.id && !share.notes.deleted).length
    const pending = (Array.isArray(pendingShares) ? pendingShares : [])
      .filter((share) => share?.id && (share?.notes || share)?.id).length
    return accepted + pending
  }, [pendingShares, sharedNotes])
  const smartViewCounts = useMemo(() => new Map(savedViews.map((view) => {
    const scoped = filterNotes(notes, { scope: getSmartViewScope(view) })
    return [view.id, filterBySmartView(scoped, view).length]
  })), [notes, savedViews])

  const go = (fn) => () => {
    setTodayAgendaOpen(false)
    fn()
    onNavigate?.()
  }

  const cycleTheme = () => {
    const order = ['light', 'dark', 'system']
    setTheme(order[(order.indexOf(theme) + 1) % order.length])
  }

  const ThemeIcon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor
  const themeLabel =
    theme === 'light'
      ? t('settings.themeLight')
      : theme === 'dark'
        ? t('settings.themeDark')
        : t('settings.themeSystem')

  const accountName = user?.username || user?.user_metadata?.username || 'Account'
  const accountDetail = user?.isLocal ? t('auth.localWorkspace', 'Saved on this device') : user?.email
  // Today is a page of its own, so the list beside it is not marked as well.
  const isAllNotes = !todayAgendaOpen && !selectedFolderId && !selectedTagFilter && !selectedSmartViewId
  const cloudEnabled = isBackendConfigured()

  const openToday = () => {
    setSelectedFolder(null)
    setSelectedTagFilter(null)
    setSelectedNote(null)
    setMobileView('editor')
    setTodayAgendaOpen(true)
    onNavigate?.()
  }

  return (
    <nav
      aria-label="Workspace"
      className="qn-nav-surface flex h-full w-full flex-col bg-nav text-nav-text"
    >
      <div className="qn-sidebar-close flex shrink-0 justify-end px-3 pt-3">
        <NavIconButton
          icon={X}
          label={t('common.close', 'Close navigation')}
          onClick={() => setSidebarOpen(false)}
        />
      </div>

      {/* Scrollable navigation */}
      <div className="qn-sidebar-scroll min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 pb-4 pt-4">
        <ul className="space-y-0.5">
          <li>
            <NavItem
              icon={FolderOpen}
              label={t('sidebar.allNotes')}
              count={counts.all}
              selected={isAllNotes}
              onClick={go(() => {
                setSelectedFolder(null)
                setSelectedTagFilter(null)
              })}
            />
          </li>
          <li>
            <NavItem
              icon={CalendarDays}
              label={t('sidebar.today', 'Today')}
              count={todayCount}
                showCount
                selected={todayAgendaOpen}
                onClick={openToday}
            />
          </li>
          <li>
            <NavItem
              icon={ListChecks}
              label={t('sidebar.tasks', 'My Tasks')}
              count={taskSummary.open}
              onClick={go(() => setTasksViewOpen(true))}
            />
          </li>
          <li>
            <NavItem
              icon={Star}
              iconColor="var(--qn-warning)"
              label={t('sidebar.favorites')}
              count={counts.favorites}
                showCount
              selected={selectedTagFilter === '__starred__'}
              onClick={go(() => setSelectedTagFilter('__starred__'))}
            />
          </li>
          {cloudEnabled && (
            <li>
              <NavItem
                icon={Users}
                label={t('sidebar.sharedNotes', 'Shared with me')}
                count={sharedCount}
                onClick={go(() => setSharedNotesViewOpen(true))}
              />
            </li>
          )}
          <li className="py-2">
            <NavSeparator />
          </li>
          <li>
            <NavItem
              icon={Trash2}
              label={t('sidebar.trash')}
              count={counts.trash}
              onClick={go(() => setShowTrash(true))}
            />
          </li>
          <li>
            <NavItem
              icon={Archive}
              label={t('sidebar.archive')}
              count={counts.archive}
              onClick={go(() => setArchiveViewOpen(true))}
            />
          </li>
          <li className="py-2">
            <NavSeparator />
          </li>
          <li>
            <NavItem
              icon={BookOpenText}
              label={t('sidebar.noteTypes', 'Workspaces')}
              onClick={go(() => setNoteTypesModalOpen(true))}
            />
          </li>
          <li>
            <NavItem
              icon={Copy}
              label={t('sidebar.findDuplicates')}
              onClick={go(() => setDuplicateModalOpen(true))}
            />
          </li>
        </ul>

        <section aria-label="Smart views">
          <SectionHeader
            label="Smart views"
            expanded={sections.smartViews}
            onToggle={() => setSections((state) => ({ ...state, smartViews: !state.smartViews }))}
            action={
              <NavIconButton
                icon={Plus}
                label="New smart view"
                onClick={go(() => setSmartViewModalOpen(true))}
              />
            }
          />
          {sections.smartViews && (
            <ul className="mt-1 space-y-0.5">
              {savedViews.length === 0 && (
                <li className="px-2.5 py-1.5 text-ui-md text-nav-subtle">
                  Live collections appear here
                </li>
              )}
              {[...savedViews]
                .sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999))
                .map((view) => (
                  <li key={view.id}>
                    <NavItem
                      icon={ListFilter}
                      iconColor={view.color}
                      label={view.name}
                      count={smartViewCounts.get(view.id) || 0}
                      selected={selectedSmartViewId === view.id}
                      onClick={go(() => setSelectedSmartView(view.id))}
                      trailing={
                        <NavIconButton
                          icon={Pencil}
                          label={`Edit ${view.name}`}
                          onClick={go(() => setSmartViewModalOpen(true, view.id))}
                          className="qn-nav-row-action absolute right-1.5 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
                        />
                      }
                    />
                  </li>
                ))}
            </ul>
          )}
        </section>

        {/* Folders */}
        <section aria-label={t('sidebar.folders')}>
          <SectionHeader
            label={t('sidebar.folders')}
            expanded={sections.folders}
            onToggle={() => setSections((s) => ({ ...s, folders: !s.folders }))}
            action={
              <NavIconButton
                icon={Plus}
                label={t('folders.createFolder', 'New folder')}
                onClick={go(() => setFolderDialog({}))}
              />
            }
          />
          {sections.folders && (
            <ul className="mt-1 space-y-0.5">
              {folders.length === 0 && (
                <li className="px-2.5 py-1.5 text-ui-md text-nav-subtle">
                  {t('folders.empty', 'No folders yet')}
                </li>
              )}
              {folders.map((folder) => {
                const Icon = getFolderIcon(folder.icon)
                return (
                  <li
                    key={folder.id}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      setFolderMenu({ folder, point: { x: e.clientX, y: e.clientY } })
                    }}
                  >
                    <NavItem
                      icon={Icon}
                      iconColor={folder.color}
                      label={folder.name}
                      count={counts.byFolder.get(folder.id) || 0}
                      selected={selectedFolderId === folder.id}
                      onClick={go(() => setSelectedFolder(folder.id))}
                      trailing={
                        <NavIconButton
                          icon={Pencil}
                          label={`${t('common.edit', 'Edit')} ${folder.name}`}
                          onClick={go(() => setFolderDialog({ folder }))}
                          className="qn-nav-row-action absolute right-1.5 opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
                        />
                      }
                    />
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* Tags */}
        <section aria-label={t('sidebar.tags')}>
          <SectionHeader
            label={t('sidebar.tags')}
            expanded={sections.tags}
            onToggle={() => setSections((s) => ({ ...s, tags: !s.tags }))}
            action={
              <NavIconButton
                icon={Settings}
                label={t('tags.manage', 'Manage tags')}
                onClick={go(() => setTagManagerOpen(true))}
              />
            }
          />
          {sections.tags && (
            <div className="mt-1.5 flex flex-wrap gap-1.5 px-1.5">
              {tags.length === 0 && (
                <p className="text-ui-md text-nav-subtle">{t('tags.empty', 'No tags yet')}</p>
              )}
              {tags.map((tag) => {
                const active = selectedTagFilter === tag.name
                return (
                  <TagChip
                    key={tag.id}
                    as="button"
                    type="button"
                    surface="dark"
                    aria-pressed={active}
                    onClick={go(() => setSelectedTagFilter(tag.name))}
                    name={tag.name}
                    color={tag.color}
                    count={counts.byTag.get(tag.name) || 0}
                    className={active ? 'ring-1 ring-white/40' : ''}
                  />
                )
              })}
            </div>
          )}
        </section>
      </div>

      {/* Footer */}
      <div className="qn-safe-bottom shrink-0 px-3 pb-3">
        <NavSeparator />
        <ul className="space-y-0.5 pt-2">
          <li>
            <NavItem
              icon={Settings}
              label={t('sidebar.settings', 'Settings')}
              onClick={go(() => setSettingsOpen(true))}
            />
          </li>
          <li>
            <NavItem
              icon={Keyboard}
              label={t('sidebar.keyboardShortcuts', 'Keyboard shortcuts')}
              onClick={go(() => setShortcutsModalOpen(true))}
            />
          </li>
          <li>
            <NavItem
              icon={HelpCircle}
              label={t('sidebar.help', 'Help & Support')}
              onClick={go(() => setHelpModalOpen(true))}
              trailing={
                <ChevronRight
                  className="pointer-events-none absolute right-3 h-3.5 w-3.5 text-nav-subtle"
                  aria-hidden="true"
                />
              }
            />
          </li>
        </ul>

        <NavSeparator className="mt-2" />
        <button
          ref={accountRef}
          type="button"
          onClick={() => setAccountOpen((v) => !v)}
          aria-expanded={accountOpen}
          aria-haspopup="menu"
          className="mt-2 flex w-full items-center gap-2.5 rounded-control px-2 py-1.5 text-left transition-colors duration-fast hover:bg-nav-hover"
        >
          <Avatar user={user} size="md" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-ui-lg font-semibold text-nav-text">{accountName}</span>
            <span className="block truncate text-ui-sm text-nav-subtle">{accountDetail}</span>
          </span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-nav-subtle" aria-hidden="true" />
        </button>
      </div>

      <Menu
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        anchorRef={accountRef}
        placement="top-start"
        label="Account"
        width={220}
      >
        <MenuItem
          icon={Settings}
          onClick={() => {
            setAccountOpen(false)
            setSettingsOpen(true)
            onNavigate?.()
          }}
        >
          {t('sidebar.settings', 'Settings')}
        </MenuItem>
        <MenuItem
          icon={ThemeIcon}
          onClick={() => {
            setAccountOpen(false)
            cycleTheme()
          }}
        >
          {`${t('settings.theme', 'Theme')}: ${themeLabel}`}
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          icon={LogOut}
          tone="danger"
          disabled={isSigningOut}
          aria-busy={isSigningOut || undefined}
          onClick={async () => {
            if (isSigningOut) return
            setIsSigningOut(true)
            try {
              const signedOut = await logout()
              if (signedOut) {
                setAccountOpen(false)
                onNavigate?.()
              }
            } finally {
              setIsSigningOut(false)
            }
          }}
        >
          {user?.isLocal
            ? t('auth.closeWorkspace', 'Close workspace')
            : t('auth.signOut', 'Sign out')}
        </MenuItem>
      </Menu>

      <Menu
        open={!!folderMenu}
        onClose={() => setFolderMenu(null)}
        point={folderMenu?.point}
        label={folderMenu?.folder?.name}
        width={190}
      >
        <MenuItem
          icon={Pencil}
          onClick={() => {
            setFolderDialog({ folder: folderMenu.folder })
            setFolderMenu(null)
            onNavigate?.()
          }}
        >
          {t('common.edit', 'Edit folder')}
        </MenuItem>
        <MenuSeparator />
        <MenuItem
          icon={Trash2}
          tone="danger"
          onClick={() => {
            setConfirmDelete(folderMenu.folder)
            setFolderMenu(null)
            onNavigate?.()
          }}
        >
          {t('common.delete', 'Delete folder')}
        </MenuItem>
      </Menu>

      <FolderDialog
        open={!!folderDialog}
        folder={folderDialog?.folder}
        existingNames={folders.map((f) => f.name)}
        onClose={() => setFolderDialog(null)}
        onSubmit={(data) =>
          folderDialog?.folder ? updateFolder(folderDialog.folder.id, data) : createFolder(data)
        }
      />

      <ConfirmDialog
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => deleteFolder(confirmDelete.id)}
        icon={Trash2}
        title={t('folders.deleteFolder', 'Delete folder?')}
        description={
          confirmDelete
            ? `"${confirmDelete.name}" will be removed. Its ${
                counts.byFolder.get(confirmDelete.id) || 0
              } note(s) are kept and moved out of the folder.`
            : ''
        }
        confirmLabel={t('common.delete', 'Delete folder')}
        cancelLabel={t('common.cancel', 'Cancel')}
      />

    </nav>
  )
}
