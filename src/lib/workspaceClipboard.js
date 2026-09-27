import toast from 'react-hot-toast'
import { getExportableContent } from './workspaceExport'
import { db } from './db'

export const projectTaskText = (task) => [task.title, task.description].filter(Boolean).join('\n\n')

export function clipboardTextFromHtml(html) {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  parsed.querySelectorAll('script, style').forEach((node) => node.remove())
  parsed.querySelectorAll('br').forEach((node) => node.replaceWith('\n'))
  parsed.querySelectorAll('td, th').forEach((node) => node.append('\t'))
  parsed.querySelectorAll('p, div, h1, h2, h3, h4, h5, h6, li, tr, blockquote, pre').forEach((node) => {
    node.prepend('\n')
    node.append('\n')
  })
  return (parsed.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim()
}

export async function copyText(text, success = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text)
    toast.success(success)
    return true
  } catch {
    toast.error('Could not access the clipboard. Select the text and copy it using your browser.')
    return false
  }
}

export async function copyWorkspaceContent(note) {
  try {
    let body
    if (['paper', 'canvas', 'brainstorm'].includes(note.noteType)) {
      const [pages, objects] = await Promise.all([
        db.spatialPages.where('noteId').equals(note.id).sortBy('order'),
        db.spatialObjects.where('noteId').equals(note.id).sortBy('zIndex'),
      ])
      const objectText = (object) => [object.data?.title, object.data?.text, object.data?.label].filter(Boolean).join('\n')
      body = note.noteType === 'paper'
        ? pages.map((page, index) => `## ${page.name || `Page ${index + 1}`}\n\n${objects.filter((object) => object.pageId === page.id).map(objectText).filter(Boolean).join('\n\n')}`).join('\n\n')
        : objects.map(objectText).filter(Boolean).join('\n\n')
      if (note.noteType === 'brainstorm') {
        body = [clipboardTextFromHtml(getExportableContent(note)), body ? `Canvas\n\n${body}` : ''].filter(Boolean).join('\n\n')
      }
      if (!body?.trim()) {
        toast.error('This workspace has no text to copy. Use Export to save drawings and images.')
        return false
      }
    } else {
      body = clipboardTextFromHtml(getExportableContent(note))
    }
    return copyText(`${note.title || 'Untitled'}\n\n${body}`, 'Workspace content copied')
  } catch {
    toast.error('Could not read this workspace for copying. Please try again.')
    return false
  }
}
