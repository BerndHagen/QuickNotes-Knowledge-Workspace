import { useEffect, useState } from 'react'
import { EmptyState, buttonClasses } from './ui'
import { Tag, Trash2, Edit2, Check, Plus, Hash } from 'lucide-react'
import { useNotesStore, useUIStore } from '../store'
import { useTranslation } from '../lib/useTranslation'
import LegacyDialog from './ui/LegacyDialog'
import DialogHeader from './ui/DialogHeader'
import { MAX_TAG_NAME_LENGTH } from '../lib/dataValidation'
import toast from 'react-hot-toast'

const TAG_COLORS = [
  // Reds
  '#fca5a5', '#f87171', '#ef4444', '#dc2626',
  // Rose
  '#fda4af', '#f43f5e', '#e11d48',
  // Oranges
  '#fdba74', '#f97316', '#ea580c',
  // Amber
  '#fcd34d', '#f59e0b', '#d97706',
  // Yellow
  '#fde047', '#eab308',
  // Lime
  '#bef264', '#84cc16', '#65a30d',
  // Green
  '#86efac', '#22c55e', '#16a34a',
  // Emerald
  '#6ee7b7', '#10b981', '#059669',
  // Teal
  '#5eead4', '#14b8a6', '#0d9488',
  // Cyan
  '#67e8f9', '#06b6d4', '#0891b2',
  // Sky
  '#7dd3fc', '#0ea5e9',
  // Blue
  '#93c5fd', '#3b82f6', '#2563eb',
  // Indigo
  '#a5b4fc', '#6366f1', '#4f46e5',
  // Violet
  '#c4b5fd', '#8b5cf6', '#7c3aed',
  // Purple
  '#d8b4fe', '#a855f7', '#9333ea',
  // Fuchsia
  '#e879f9', '#d946ef',
  // Pink
  '#f9a8d4', '#ec4899', '#db2777',
  // Slate
  '#94a3b8', '#64748b', '#475569',
  // Gray
  '#9ca3af', '#4b5563',
]

function handleColorKeyDown(event, index, onChange) {
  let nextIndex
  if (event.key === 'Home') nextIndex = 0
  else if (event.key === 'End') nextIndex = TAG_COLORS.length - 1
  else if (['ArrowRight', 'ArrowDown'].includes(event.key)) nextIndex = (index + 1) % TAG_COLORS.length
  else if (['ArrowLeft', 'ArrowUp'].includes(event.key)) nextIndex = (index - 1 + TAG_COLORS.length) % TAG_COLORS.length
  else return

  event.preventDefault()
  onChange(TAG_COLORS[nextIndex])
  event.currentTarget.parentElement?.querySelectorAll('[role="radio"]')[nextIndex]?.focus()
}

function TagColourChoice({ color, selected, index, onChange }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={`Color ${color}`}
      title={color}
      tabIndex={selected ? 0 : -1}
      onClick={() => onChange(color)}
      onKeyDown={(event) => handleColorKeyDown(event, index, onChange)}
      className="qn-square-control flex h-11 w-11 items-center justify-center rounded-full transition-transform hover:scale-105"
    >
      <span
        className={`h-6 w-6 rounded-full ${
          selected ? 'ring-2 ring-gray-400 ring-offset-2 dark:ring-gray-500' : ''
        }`}
        style={{ backgroundColor: color }}
        aria-hidden="true"
      />
    </button>
  )
}

export default function TagManagerModal() {
  const { t } = useTranslation()
  const { tagManagerOpen, setTagManagerOpen } = useUIStore()
  const { tags, notes, deleteTag, updateTag, createTag } = useNotesStore()
  
  const [editingTagId, setEditingTagId] = useState(null)
  const [editingName, setEditingName] = useState('')
  const [editingColor, setEditingColor] = useState('')
  const [showNewTag, setShowNewTag] = useState(false)
  const [newTagName, setNewTagName] = useState('')
  const [newTagColor, setNewTagColor] = useState('#3b82f6')
  const [deleteConfirmId, setDeleteConfirmId] = useState(null)
  const managedTags = Array.isArray(tags)
    ? tags.filter((tag) => tag?.id && typeof tag.name === 'string')
    : []
  const availableNotes = Array.isArray(notes) ? notes.filter(Boolean) : []

  useEffect(() => {
    if (!tagManagerOpen) return
    setEditingTagId(null)
    setEditingName('')
    setEditingColor('')
    setShowNewTag(false)
    setNewTagName('')
    setNewTagColor('#3b82f6')
    setDeleteConfirmId(null)
  }, [tagManagerOpen])

  if (!tagManagerOpen) return null

  const getNotesCountForTag = (tagName) => {
    return availableNotes.filter(n => n.tags?.includes(tagName) && !n.deleted).length
  }

  const handleStartEdit = (tag) => {
    setEditingTagId(tag.id)
    setEditingName(String(tag.name || ''))
    setEditingColor(TAG_COLORS.includes(tag.color) ? tag.color : '#3b82f6')
  }

  const handleSaveEdit = () => {
    if (editingName.trim() && editingTagId) {
      try {
        updateTag(editingTagId, {
          name: editingName,
          color: editingColor,
        })
        setEditingTagId(null)
        setEditingName('')
        setEditingColor('')
      } catch (error) {
        toast.error(error.message)
      }
    }
  }

  const handleCancelEdit = () => {
    setEditingTagId(null)
    setEditingName('')
    setEditingColor('')
  }

  const handleDeleteTag = (tagId) => {
    try {
      deleteTag(tagId)
      setDeleteConfirmId(null)
    } catch (error) {
      toast.error(error?.message || 'The tag could not be deleted')
    }
  }

  const handleCreateTag = () => {
    if (newTagName.trim()) {
      const alreadyExists = managedTags.some(
        (tag) => String(tag?.name || '').toLowerCase() === newTagName.trim().toLowerCase()
      )
      if (alreadyExists) {
        toast.error('A tag with this name already exists')
        return
      }
      try {
        createTag({ name: newTagName.trim(), color: newTagColor })
        setNewTagName('')
        setNewTagColor('#3b82f6')
        setShowNewTag(false)
      } catch (error) {
        toast.error(error?.message || 'The tag could not be created')
      }
    }
  }

  return (
    <LegacyDialog label="Manage tags" onClose={() => setTagManagerOpen(false)} align="center">
      <div 
        className="flex max-h-full min-h-0 w-full max-w-lg flex-col overflow-hidden rounded-dialog border border-subtle bg-surface-raised shadow-dialog modal-animate"
        onClick={(e) => e.stopPropagation()}
      >
        <DialogHeader
          title={t('tags.manageTitle', 'Manage Tags')}
          description="Organize your notes with tags"
          icon={Tag}
          onClose={() => setTagManagerOpen(false)}
          closeLabel={t('common.close', 'Close')}
        />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
          {!showNewTag && (
            <button
              type="button"
              onClick={() => setShowNewTag(true)}
              className={buttonClasses({ variant: 'secondary', fullWidth: true }) + ' mb-4'}
            >
              <Plus className="w-5 h-5" />
              <span>{t('tags.addNew', 'Add New Tag')}</span>
            </button>
          )}
          {showNewTag && (
            <div className="mb-4 border-y border-subtle py-4">
              <div className="flex items-center gap-3 mb-3">
                <div className="relative flex-1">
                  <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-content-subtle" />
                  <input
                    type="text"
                    maxLength={MAX_TAG_NAME_LENGTH}
                    value={newTagName}
                    onChange={(e) => setNewTagName(e.target.value)}
                    placeholder={t('tags.tagName', 'Tag name')}
                    aria-label={t('tags.tagName', 'Tag name')}
                    className="w-full rounded-lg border border-subtle bg-surface-raised py-2 pl-9 pr-3 text-sm"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleCreateTag()
                      if (e.key === 'Escape') setShowNewTag(false)
                    }}
                  />
                </div>
              </div>
              <div role="radiogroup" aria-label="New tag color" className="flex flex-wrap gap-1.5 mb-3">
                {TAG_COLORS.map((color, index) => (
                  <TagColourChoice
                    key={color}
                    color={color}
                    selected={newTagColor === color}
                    index={index}
                    onChange={setNewTagColor}
                  />
                ))}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleCreateTag}
                  disabled={!newTagName.trim()}
                  className={buttonClasses({ variant: 'primary' }) + ' flex-1'}
                >
                  <Check className="w-4 h-4" />
                  {t('common.create', 'Create')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewTag(false)
                    setNewTagName('')
                  }}
                  className={buttonClasses({ variant: 'secondary' })}
                >
                  {t('common.cancel', 'Cancel')}
                </button>
              </div>
            </div>
          )}
          {managedTags.length === 0 ? (
            <EmptyState
              icon={Tag}
              title={t('tags.noTags', 'No tags yet')}
              description={t('tags.createFirst', 'Create your first tag to organize notes')}
              size="sm"
            />
          ) : (
            <div className="divide-y divide-[var(--qn-border-subtle)] border-y border-subtle">
              {managedTags.map((tag) => (
                <div
                  key={tag.id}
                  className="py-3"
                >
                  {editingTagId === tag.id ? (
                    <div>
                      <div className="flex items-center gap-3 mb-3">
                        <div className="relative flex-1">
                          <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-content-subtle" />
                          <input
                            type="text"
                            maxLength={MAX_TAG_NAME_LENGTH}
                            value={editingName}
                            aria-label={`Tag name for ${tag.name || 'tag'}`}
                            onChange={(e) => setEditingName(e.target.value)}
                            className="w-full rounded-lg border border-subtle bg-surface-raised py-2 pl-9 pr-3 text-sm"
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveEdit()
                              if (e.key === 'Escape') handleCancelEdit()
                            }}
                          />
                        </div>
                      </div>
                      <div role="radiogroup" aria-label={`Colour for ${tag.name || 'tag'}`} className="flex flex-wrap gap-1.5 mb-3">
                        {TAG_COLORS.map((color, index) => (
                          <TagColourChoice
                            key={color}
                            color={color}
                            selected={editingColor === color}
                            index={index}
                            onChange={setEditingColor}
                          />
                        ))}
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleSaveEdit}
                          disabled={!editingName.trim()}
                          className={buttonClasses({ variant: 'primary' }) + ' flex-1'}
                        >
                          <Check className="w-4 h-4" />
                          {t('common.save', 'Save')}
                        </button>
                        <button
                          type="button"
                          onClick={handleCancelEdit}
                          className={buttonClasses({ variant: 'secondary' })}
                        >
                          {t('common.cancel', 'Cancel')}
                        </button>
                      </div>
                    </div>
                  ) : deleteConfirmId === tag.id ? (
                    <div>
                      <p className="text-sm text-content-muted mb-3">
                        {t('tags.deleteConfirm', 'Delete this tag? It will be removed from all notes.')}
                      </p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleDeleteTag(tag.id)}
                          className={buttonClasses({ variant: 'danger', fullWidth: true })}
                        >
                          {t('common.delete', 'Delete')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(null)}
                          className={buttonClasses({ variant: 'secondary' })}
                        >
                          {t('common.cancel', 'Cancel')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-3">
                        <div
                          className="w-4 h-4 rounded-full flex-shrink-0"
                          style={{ backgroundColor: tag.color }}
                        />
                        <span className="truncate font-medium text-content">
                          #{tag.name}
                        </span>
                        <span className="text-sm text-content-muted">
                          {getNotesCountForTag(tag.name)} {getNotesCountForTag(tag.name) === 1 
                            ? (t('notes.note', 'note')) 
                            : (t('notes.notes', 'notes'))}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(tag)}
                          aria-label={`${t('common.edit', 'Edit')} ${tag.name || 'tag'}`}
                          className="p-2 hover:bg-surface-sunken dark:hover:bg-surface-sunken rounded-lg transition-colors text-content-muted hover:text-content dark:hover:text-content-subtle"
                          title={t('common.edit', 'Edit')}
                        >
                          <Edit2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(tag.id)}
                          aria-label={`${t('common.delete', 'Delete')} ${tag.name || 'tag'}`}
                          className="rounded-lg p-2 text-content-muted transition-colors hover:bg-danger-soft hover:text-danger-text active:bg-[var(--qn-danger-soft-active)]"
                          title={t('common.delete', 'Delete')}
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </LegacyDialog>
  )
}
