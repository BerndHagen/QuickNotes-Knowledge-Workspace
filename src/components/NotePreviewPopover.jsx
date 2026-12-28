import { cloneElement, useState, useRef, useEffect, useId, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { FileText, Calendar, Tag, Folder, Pin, Star } from 'lucide-react'
import { useNotesStore } from '../store'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../lib/db'
import { workspacePreview } from '../lib/workspacePreview'
import { fetchRemoteSpatialWorkspace } from '../lib/spatial/cloud'

const supportsHoverPreview = () =>
  typeof window === 'undefined' ||
  typeof window.matchMedia !== 'function' ||
  window.matchMedia('(hover: hover) and (pointer: fine)').matches

export default function NotePreviewPopover({ noteId, children, position = 'right' }) {
  const [isVisible, setIsVisible] = useState(false)
  const [canPreview, setCanPreview] = useState(supportsHoverPreview)
  const [coords, setCoords] = useState({ x: 0, y: 0 })
  const triggerRef = useRef(null)
  const popoverRef = useRef(null)
  const timeoutRef = useRef(null)
  // A press opens the note itself; its preview would only cover the text.
  const pressedRef = useRef(false)
  const previewId = useId()

  const { notes, folders } = useNotesStore()
  const note = notes.find((n) => n.id === noteId)
  const spatial = useLiveQuery(async () => {
    if (!isVisible || !['paper', 'canvas', 'brainstorm'].includes(note?.noteType)) return null
    const document = await db.spatialDocuments.get(noteId)
    if (!document) return fetchRemoteSpatialWorkspace(noteId).catch(() => null)
    const [pages, objects] = await Promise.all([
      db.spatialPages.where('noteId').equals(noteId).toArray(),
      db.spatialObjects.where('noteId').equals(noteId).toArray(),
    ])
    return { pages, objects }
  }, [isVisible, noteId, note?.noteType], null)

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
    }
  }, [])

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined
    const query = window.matchMedia('(hover: hover) and (pointer: fine)')
    const handleChange = () => {
      const enabled = query.matches
      setCanPreview(enabled)
      if (!enabled) {
        if (timeoutRef.current) clearTimeout(timeoutRef.current)
        setIsVisible(false)
      }
    }
    handleChange()
    query.addEventListener?.('change', handleChange)
    return () => query.removeEventListener?.('change', handleChange)
  }, [])

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return

    const rect = triggerRef.current.getBoundingClientRect()
    const padding = 10
    const gap = 10
    const popoverWidth = Math.min(320, Math.max(window.innerWidth - padding * 2, 0))
    const popoverHeight = Math.min(popoverRef.current?.getBoundingClientRect().height || 320, Math.max(window.innerHeight - padding * 2, 0))
    const leftX = rect.left - popoverWidth - gap
    const rightX = rect.right + gap
    const preferredX = position === 'left' ? leftX : rightX
    const fallbackX = position === 'left' ? rightX : leftX
    const fits = (x) => x >= padding && x + popoverWidth <= window.innerWidth - padding
    const x = Math.min(
      Math.max(fits(preferredX) ? preferredX : fits(fallbackX) ? fallbackX : preferredX, padding),
      Math.max(padding, window.innerWidth - popoverWidth - padding)
    )
    const y = Math.min(
      Math.max(rect.top, padding),
      Math.max(padding, window.innerHeight - popoverHeight - padding)
    )

    setCoords({ x, y })
  }, [position])

  const showPreview = (delay = 500) => {
    if (!canPreview || pressedRef.current) return
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
    }

    timeoutRef.current = setTimeout(() => {
      updatePosition()
      setIsVisible(true)
    }, delay)
  }

  const hidePreview = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
    }
    
    timeoutRef.current = setTimeout(() => {
      setIsVisible(false)
    }, 100)
  }

  useEffect(() => {
    if (!isVisible) return
    updatePosition()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updatePosition)
    if (popoverRef.current) observer?.observe(popoverRef.current)
    const handleViewportChange = () => updatePosition()
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setIsVisible(false)
    }
    window.addEventListener('resize', handleViewportChange)
    window.addEventListener('scroll', handleViewportChange, true)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', handleViewportChange)
      window.removeEventListener('scroll', handleViewportChange, true)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isVisible, updatePosition])

  const getFolder = () => {
    if (!note?.folderId) return null
    return folders.find((f) => f.id === note.folderId)
  }

  const formatDate = (dateString) => {
    if (!dateString) return ''
    const date = new Date(dateString)
    if (Number.isNaN(date.getTime())) return 'Date unavailable'
    return date.toLocaleDateString(undefined, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  if (!note) return children

  const folder = getFolder()
  const preview = workspacePreview(note, spatial)
  const childRef = children.ref
  const setTriggerRef = (node) => {
    triggerRef.current = node
    if (typeof childRef === 'function') childRef(node)
    else if (childRef) childRef.current = node
  }

  return (
    <>
      {cloneElement(children, {
        ref: setTriggerRef,
        'aria-describedby': isVisible
          ? [children.props['aria-describedby'], previewId].filter(Boolean).join(' ')
          : children.props['aria-describedby'],
        onMouseEnter: (event) => {
          children.props.onMouseEnter?.(event)
          showPreview()
        },
        onMouseLeave: (event) => {
          children.props.onMouseLeave?.(event)
          pressedRef.current = false
          hidePreview()
        },
        onPointerDownCapture: (event) => {
          children.props.onPointerDownCapture?.(event)
          pressedRef.current = true
          if (timeoutRef.current) clearTimeout(timeoutRef.current)
          setIsVisible(false)
        },
        onFocus: (event) => {
          children.props.onFocus?.(event)
          showPreview(0)
        },
        onBlur: (event) => {
          children.props.onBlur?.(event)
          hidePreview()
        },
      })}

      {isVisible && createPortal(
        <div
          ref={popoverRef}
          id={previewId}
          role="tooltip"
          className="fixed z-50 w-[min(20rem,calc(100vw-1.25rem))] overflow-hidden rounded-card border border-strong bg-surface-raised shadow-md animate-menu-in"
          style={{ left: coords.x, top: coords.y, maxHeight: 'calc(100vh - 20px)', overflowY: 'auto' }}
          onMouseEnter={() => {
            if (timeoutRef.current) {
              clearTimeout(timeoutRef.current)
            }
          }}
          onMouseLeave={hidePreview}
        >
          <div className="px-4 py-3 bg-surface-sunken border-b border-subtle">
            <div className="flex items-start gap-2">
              <div className="min-w-0">
                <h4 className="font-medium text-content truncate">
                  {note.title}
                </h4>
                <div className="flex items-center gap-3 mt-1 text-xs text-content-muted">
                  {folder && (
                    <span className="flex items-center gap-1">
                      <Folder className="w-3 h-3" />
                      {folder.name}
                    </span>
                  )}
                  <span className="flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    {formatDate(note.updatedAt)}
                  </span>
                </div>
              </div>
            </div>
          </div>
          <div className="p-4">
            <p className="mb-2 text-sm font-medium text-content">{preview.summary}</p>
            <p className="whitespace-pre-line text-sm text-content-muted leading-relaxed line-clamp-6">
              {preview.detail}
            </p>
          </div>
          {note.tags && note.tags.length > 0 && (
            <div className="px-4 pb-3 flex items-center gap-2 flex-wrap">
              <Tag className="w-3 h-3 text-content-subtle" />
              {note.tags.slice(0, 5).map((tag) => (
                <span
                  key={tag}
                  className="px-2 py-0.5 bg-surface-sunken text-content-muted rounded text-xs"
                >
                  {tag}
                </span>
              ))}
              {note.tags.length > 5 && (
                <span className="text-xs text-content-subtle">
                  +{note.tags.length - 5}
                </span>
              )}
            </div>
          )}
          <div className="px-4 py-2 bg-surface-sunken border-t border-subtle flex items-center justify-between text-xs text-content-muted">
            <span className="flex items-center gap-1">
              <FileText className="w-3 h-3" />
              {note.noteType === 'standard' || !note.noteType ? 'Note' : 'Workspace'}
            </span>
            {note.starred && (
              <span className="inline-flex items-center gap-1 text-warning">
                <Star className="h-3 w-3 fill-current" aria-hidden="true" />
                Favorite
              </span>
            )}
            {note.pinned && (
              <span className="inline-flex items-center gap-1 text-accent-text">
                <Pin className="h-3 w-3 fill-current" aria-hidden="true" />
                Pinned
              </span>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
