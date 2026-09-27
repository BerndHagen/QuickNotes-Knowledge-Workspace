import { useState } from 'react'
import { FileText, FileCode, File, Download, Check } from 'lucide-react'
import { useNotesStore, useUIStore } from '../store'
import { useTranslation } from '../lib/useTranslation'
import { getExportableContent } from '../lib/workspaceExport'
import toast from 'react-hot-toast'
import LegacyDialog from './ui/LegacyDialog'
import DialogHeader from './ui/DialogHeader'
import Button from './ui/Button'
import Checkbox from './ui/Checkbox'
import { escapeHtml, sanitizeNoteHtml } from '../lib/sanitizeHtml'
import { htmlToMarkdown, htmlToPlainText } from '../lib/noteTransfer'
import { escapePdfFilename, exportNotesToPdf } from '../lib/pdfExport'

export { getExportableContent } from '../lib/workspaceExport'

export const getLiveNotes = (notes) => notes.filter((note) => !note.deleted)

const safeMarkdownText = (value) => escapeHtml(String(value || ''))

export const buildMarkdownExport = (noteItem, exportContent) =>
  `# ${safeMarkdownText(noteItem.title)}\n\n${noteItem.tags?.length ? `Tags: ${noteItem.tags.map((tag) => `#${safeMarkdownText(tag)}`).join(' ')}\n\n---\n\n` : ''}${htmlToMarkdown(exportContent)}`

export const buildPlainTextExport = (noteItem, exportContent) =>
  `${noteItem.title}\n${'='.repeat(noteItem.title.length)}\n\n${noteItem.tags?.length ? `Tags: ${noteItem.tags.join(', ')}\n\n` : ''}${htmlToPlainText(exportContent)}`

export const buildHtmlExportDocument = (noteItem, exportContent) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob: https: http:; style-src 'unsafe-inline'">
  <title>${escapeHtml(noteItem.title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 800px; margin: 0 auto; padding: 40px; line-height: 1.6; }
    h1 { border-bottom: 2px solid #326f7a; padding-bottom: 12px; }
    .tags { margin-bottom: 20px; }
    .tag { background: #eef9fa; color: #285e68; padding: 2px 8px; border-radius: 12px; font-size: 12px; margin-right: 4px; }
    pre { background: #f3f4f6; padding: 12px; border-radius: 6px; overflow-x: auto; }
    code { background: #f3f4f6; padding: 2px 6px; border-radius: 4px; }
    blockquote { border-left: 4px solid #326f7a; margin: 16px 0; padding: 8px 16px; background: #f9fafb; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    th, td { border: 1px solid #e5e7eb; padding: 8px; text-align: left; }
    th { background: #f3f4f6; font-weight: 600; }
  </style>
</head>
<body${noteItem.tags?.length ? ` data-tags="${escapeHtml(noteItem.tags.join(','))}"` : ''}>
  <h1>${escapeHtml(noteItem.title)}</h1>
  ${noteItem.tags?.length ? `<div class="tags">${noteItem.tags.map((tag) => `<span class="tag">#${escapeHtml(tag)}</span>`).join(' ')}</div>` : ''}
  <div class="content">${sanitizeNoteHtml(exportContent)}</div>
</body>
</html>`
const downloadFile = (content, filename, mimeType) => {
  // Add UTF-8 BOM to ensure proper encoding when opening in external apps
  const bom = '\uFEFF'
  const blob = new Blob([bom + content], { type: `${mimeType};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

const exportFormats = [
  {
    id: 'pdf',
    name: 'PDF',
    description: 'Portable Document Format - best for printing and sharing',
    icon: FileText,
    extension: '.pdf',
    color: '#ef4444',
  },
  {
    id: 'markdown',
    name: 'Markdown',
    description: 'Markdown format - compatible with most editors',
    icon: FileCode,
    extension: '.md',
    color: '#3b82f6',
  },
  {
    id: 'txt',
    name: 'Plain Text',
    description: 'Simple text format - universal compatibility',
    icon: File,
    extension: '.txt',
    color: '#6b7280',
  },
  {
    id: 'html',
    name: 'HTML',
    description: 'Web format - preserves all formatting',
    icon: FileCode,
    extension: '.html',
    color: '#f97316',
  },
]

export default function ExportModal() {
  const { exportModalOpen, setExportModalOpen } = useUIStore()
  const { getSelectedNote, notes } = useNotesStore()
  const [selectedFormat, setSelectedFormat] = useState('pdf')
  const [exportAll, setExportAll] = useState(false)
  const [isExporting, setIsExporting] = useState(false)
  const [exportSuccess, setExportSuccess] = useState(false)
  const { t } = useTranslation()

  const note = getSelectedNote()
  const liveNotes = getLiveNotes(notes)

  const localizedFormats = exportFormats.map(f => ({
    ...f,
    description: f.id === 'pdf' ? t('exportModal.pdfDesc') :
                 f.id === 'markdown' ? t('exportModal.markdownDesc') :
                 f.id === 'txt' ? t('exportModal.plainTextDesc') :
                 f.id === 'html' ? t('exportModal.htmlDesc') : f.description,
    name: f.id === 'txt' ? t('exportModal.plainText') : f.name,
  }))

  if (!exportModalOpen) return null

  const handleExport = async () => {
    setIsExporting(true)
    
    try {
      const notesToExport = exportAll ? liveNotes : note && !note.deleted ? [note] : []
      if (notesToExport.length === 0) throw new Error('There are no notes available to export.')

      if (selectedFormat === 'pdf') {
        const preparedNotes = notesToExport.map((noteItem) => ({
          ...noteItem,
          content: getExportableContent(noteItem),
        }))
        const filename = exportAll
          ? 'QuickNotes_export.pdf'
          : escapePdfFilename(notesToExport[0].title)
        await exportNotesToPdf(preparedNotes, filename)
      }
      
      for (const noteItem of selectedFormat === 'pdf' ? [] : notesToExport) {
        const safeTitle = noteItem.title.replace(/[^a-z0-9]/gi, '_').substring(0, 50) || 'QuickNotes_note'
        const exportContent = getExportableContent(noteItem)
        
        switch (selectedFormat) {
          case 'markdown': {
            const markdown = buildMarkdownExport(noteItem, exportContent)
            downloadFile(markdown, `${safeTitle}.md`, 'text/markdown')
            break
          }

          case 'txt': {
            const plainText = buildPlainTextExport(noteItem, exportContent)
            downloadFile(plainText, `${safeTitle}.txt`, 'text/plain')
            break
          }

          case 'html': {
            const html = buildHtmlExportDocument(noteItem, exportContent)
            downloadFile(html, `${safeTitle}.html`, 'text/html')
            break
          }
        }
        if (exportAll && notesToExport.length > 1) {
          await new Promise(resolve => setTimeout(resolve, 300))
        }
      }
      
      setExportSuccess(true)
      setTimeout(() => {
        setExportSuccess(false)
        if (!exportAll) {
          setExportModalOpen(false)
        }
      }, 1500)
    } catch (error) {
      toast.error(`Export failed: ${error?.message || 'Unknown error'}`)
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <LegacyDialog label="Export notes" onClose={() => setExportModalOpen(false)} align="center">
      <div 
        className="flex max-h-full w-full min-w-0 max-w-md flex-col overflow-hidden rounded-dialog border border-subtle bg-surface-raised shadow-dialog modal-animate"
        onClick={(e) => e.stopPropagation()}
      >
        <DialogHeader
          title={t('exportModal.title')}
          description={t('exportModal.subtitle')}
          icon={Download}
          onClose={() => setExportModalOpen(false)}
          closeLabel={t('common.close', 'Close export')}
        />
        <div className="min-h-0 min-w-0 overflow-y-auto overscroll-contain p-4 sm:p-6">
        {note && (
          <div className="mb-4 p-3 bg-surface-sunken rounded-lg">
            <p className="text-sm font-medium text-content truncate">{note.title}</p>
            <p className="text-xs text-content">
              {(() => {
                const content = getExportableContent(note)
                return content ? htmlToPlainText(content).substring(0, 60) + '...' : t('exportModal.emptyNote')
              })()}
            </p>
          </div>
        )}
        <label className="flex items-center gap-3 mb-4 p-3 bg-surface-sunken rounded-lg cursor-pointer hover:bg-surface-hover transition-colors">
          <Checkbox
            checked={exportAll}
            onChange={(e) => setExportAll(e.target.checked)}
          />
          <div>
            <p className="text-sm font-medium text-content">{t('exportModal.exportAll')}</p>
            <p className="text-xs text-content">{liveNotes.length} {t('exportModal.notesWillBeExported')}</p>
          </div>
        </label>
        <div className="mb-6 space-y-2" role="group" aria-label={t('exportModal.selectFormat')}>
          <p className="text-sm font-medium text-content-muted mb-2">{t('exportModal.selectFormat')}</p>
          {localizedFormats.map((format) => (
            <button
              key={format.id}
              type="button"
              aria-pressed={selectedFormat === format.id}
              onClick={() => setSelectedFormat(format.id)}
              className={`flex w-full min-w-0 items-center gap-3 rounded-lg border-2 p-3 transition-[background-color,border-color,box-shadow] duration-fast ${
 selectedFormat === format.id
 ? 'border-accent bg-accent-soft'
                  : 'border-subtle hover:border-subtle dark:hover:border-subtle'
              }`}
            >
              <div 
                className="shrink-0 rounded-lg p-2"
                style={{ backgroundColor: `${format.color}20` }}
              >
                <format.icon className="h-5 w-5" style={{ color: format.color }} aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1 text-left">
                <p className="font-medium text-content">{format.name}</p>
                <p className="text-xs text-content">{format.description}</p>
              </div>
              {selectedFormat === format.id && (
                <Check className="h-5 w-5 shrink-0 text-accent-text" aria-hidden="true" />
              )}
            </button>
          ))}
        </div>
        <Button
          onClick={handleExport}
          disabled={isExporting || (exportAll ? liveNotes.length === 0 : !note || note.deleted)}
          loading={isExporting}
          variant="primary"
          size="lg"
          fullWidth
          icon={exportSuccess ? Check : Download}
        >
          {exportSuccess ? (
            t('exportModal.exported')
          ) : isExporting ? (
            t('exportModal.exporting')
          ) : (
            exportAll ? t('exportModal.exportAllNotes') : t('exportModal.exportNote')
          )}
        </Button>
        </div>
      </div>
    </LegacyDialog>
  )
}
