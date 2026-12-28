import { forwardRef, useMemo } from 'react'
import { ArrowDown, ArrowUp, MoreHorizontal, Pin, Star } from 'lucide-react'
import { useNotesStore, useUIStore } from '../store'
import { useTranslation } from '../lib/useTranslation'
import { formatNoteDate, htmlToPlainText, truncateText, getNoteTypePreview } from '../lib/utils'
import { getFolderIcon } from '../lib/folderIcons'
import { IconButton, TagChip } from './ui'

const CLAMP = { 0: 'hidden', 1: 'line-clamp-1', 2: 'line-clamp-2', 3: 'line-clamp-3', 4: 'line-clamp-4' }

/**
 * A single row in the note list.
 *
 * Rendered as a real `<button>` inside a `<li>` so the list is
 * navigable with Tab and operable with Enter/Space. `aria-current`
 * communicates which note the editor is showing.
 *
 * Honours the `notePreviewLines`, `compactMode` and `dateFormat` settings.
 */
const NoteCard = forwardRef(function NoteCard(
  {
    note,
    isSelected,
    isMultiSelected,
    onClick,
    onContextMenu,
    onMouseEnter,
    onMouseLeave,
    onPointerDownCapture,
    onOpenMenu,
    isDragging,
    dragHandle,
    dragProps,
    reorderControls,
  },
  ref
) {
  const tags = useNotesStore((s) => s.tags)
  const folders = useNotesStore((s) => s.folders)
  const toggleStar = useNotesStore((s) => s.toggleStar)
  const { language } = useTranslation()
  const notePreviewLines = useUIStore((s) => s.notePreviewLines)
  const compactMode = useUIStore((s) => s.compactMode)
  const dateFormat = useUIStore((s) => s.dateFormat)

  const preview = useMemo(() => {
    const special = getNoteTypePreview(note, 140)
    if (special) return special
    return truncateText(htmlToPlainText(note.content), 140)
  }, [note])

  const tagColor = (name) => tags.find((t) => t.name === name)?.color || '#6b7280'
  const folder = note.folderId ? folders.find((f) => f.id === note.folderId) : null
  const FolderIcon = getFolderIcon(folder?.icon)
  const visibleTags = note.tags?.slice(0, 3) || []
  const extraTags = (note.tags?.length || 0) - visibleTags.length

  return (
    <li className={`group relative border-b border-subtle ${dragHandle ? 'qn-note-card--sortable' : ''}`}>
      <div className="relative">
        {dragHandle}
        <button
          ref={ref}
          type="button"
          {...dragProps}
          onClick={onClick}
          onContextMenu={onContextMenu}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
          onPointerDownCapture={onPointerDownCapture}
          aria-current={isSelected ? 'true' : undefined}
          aria-pressed={isMultiSelected || undefined}
          className={[
            'note-card relative flex w-full flex-col gap-1 border-l-[3px] text-left transition-[background-color,border-color] duration-fast',
            compactMode ? 'px-3 py-1.5' : 'px-3 py-2.5',
            isSelected
              ? 'border-l-accent bg-accent-soft'
              : isMultiSelected
                ? 'border-l-info bg-info-soft'
                : 'border-l-transparent bg-transparent hover:bg-surface-hover',
            isDragging ? 'opacity-50' : '',
          ].join(' ')}
        >
          <div className="flex min-w-0 items-center gap-1.5 pr-14">
            <h3
              className={`min-w-0 flex-1 truncate font-semibold text-content ${
                compactMode ? 'text-ui-md' : 'text-title-xs'
              }`}
            >
              {note.title || 'Untitled note'}
            </h3>
            {(note.pinned || note.starred) && (
              <span
                className="ml-auto flex shrink-0 items-center gap-1.5 pl-2"
                aria-label="Note status"
              >
                {note.pinned && (
                  <span className="flex items-center text-accent" title="Pinned">
                    <Pin className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span className="qn-sr-only">Pinned</span>
                  </span>
                )}
                {note.starred && (
                  <span className="flex items-center text-warning" title="Favorite">
                    <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                    <span className="qn-sr-only">Favorite</span>
                  </span>
                )}
              </span>
            )}
          </div>

          {notePreviewLines > 0 && (
            <p
              className={`text-ui-md leading-relaxed text-content-muted ${
                CLAMP[notePreviewLines] || CLAMP[2]
              }`}
            >
              {preview || 'Empty note'}
            </p>
          )}

          {!compactMode && visibleTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {visibleTags.map((tag) => (
                <TagChip key={tag} name={tag} color={tagColor(tag)} />
              ))}
              {extraTags > 0 && (
                <span className="text-ui-xs font-medium text-content-subtle">+{extraTags}</span>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 text-ui-xs font-medium text-content-subtle">
            <time dateTime={note.updatedAt} className="shrink-0 tabular-nums">
              {formatNoteDate(note.updatedAt, language, dateFormat)}
            </time>
            {folder && (
              <span className="flex min-w-0 items-center gap-1">
                <span aria-hidden="true" className="opacity-40">
                  ·
                </span>
                <FolderIcon
                  className="h-3 w-3 shrink-0"
                  style={{ color: folder.color }}
                  aria-hidden="true"
                />
                <span className="truncate">{folder.name}</span>
              </span>
            )}
          </div>
        </button>

        {/* Interactive actions remain siblings of the card button for valid HTML.
            They enter and leave as one group, so an orphan icon never floats in
            the title corner. Persistent state is shown beside the title above. */}
        <div
          className={`qn-card-actions absolute right-2 flex items-center gap-0.5 rounded-control bg-surface-raised p-0.5 opacity-100 transition-opacity duration-fast sm:pointer-events-none sm:opacity-0 sm:group-hover:pointer-events-auto sm:group-hover:opacity-100 sm:group-focus-within:pointer-events-auto sm:group-focus-within:opacity-100 ${compactMode ? 'top-1' : 'top-2'}`}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              toggleStar(note.id)
            }}
            aria-label={
              note.starred
                ? `Remove ${note.title} from favorites`
                : `Add ${note.title} to favorites`
            }
            aria-pressed={!!note.starred}
            className={`qn-card-action qn-card-action--star qn-inline-target flex h-6 w-6 items-center justify-center rounded-control transition-colors duration-fast hover:bg-surface-active ${
              note.starred ? 'text-warning' : 'text-content-subtle hover:text-content'
            }`}
          >
            <Star
              className={`h-3.5 w-3.5 ${note.starred ? 'fill-current text-warning' : ''}`}
              aria-hidden="true"
            />
          </button>
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              const rect = event.currentTarget.getBoundingClientRect()
              onOpenMenu?.({ x: rect.right, y: rect.bottom })
            }}
            aria-label={`More actions for ${note.title || 'Untitled note'}`}
            className="qn-card-action qn-inline-target flex h-6 w-6 items-center justify-center rounded-control text-content-subtle transition-colors duration-fast hover:bg-surface-active hover:text-content"
          >
            <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {reorderControls && (
        <div
          role="group"
          aria-label={`Move ${note.title || 'Untitled note'} in manual order`}
          className="mt-1 flex min-h-11 items-center justify-end gap-1"
        >
          <span className="mr-auto text-ui-xs font-medium text-content-subtle">
            Position {reorderControls.position} of {reorderControls.total}
          </span>
          <IconButton
            icon={ArrowUp}
            size="sm"
            label={`Move ${note.title || 'Untitled note'} up`}
            disabled={!reorderControls.canMoveUp}
            onClick={reorderControls.onMoveUp}
          />
          <IconButton
            icon={ArrowDown}
            size="sm"
            label={`Move ${note.title || 'Untitled note'} down`}
            disabled={!reorderControls.canMoveDown}
            onClick={reorderControls.onMoveDown}
          />
        </div>
      )}
    </li>
  )
})

export default NoteCard
