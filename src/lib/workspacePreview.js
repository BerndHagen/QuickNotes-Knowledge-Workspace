import { htmlToKnowledgeText } from './knowledge/text'
import { getDatedPage, hasDatedPages, openingPageKey } from './datedPages'
import { formatDateLabel } from './utils'

const list = (value) => Array.isArray(value) ? value : []
const count = (n, label) => `${n} ${label}${n === 1 ? '' : 's'}`
const text = (value) => typeof value === 'string' ? value.trim() : ''
const names = (items) => items.filter(Boolean).map((item) => text(item.title || item.text || item.name || item.topic || item.task || item)).filter(Boolean).slice(0, 3).join('; ')

/** Pure projection of canonical content. No generated sample content or writes. */
export function workspacePreview(note, spatial = null) {
  const type = note?.noteType || 'standard'
  const stored = note?.noteData || {}
  // Journals and planners show the page they open with.
  const data = hasDatedPages(type) ? getDatedPage(type, stored, openingPageKey(type, stored)) : stored
  let summary = ''
  let detail = ''
  switch (type) {
    case 'project': {
      const columns = list(data.columns)
      const tasks = columns.flatMap((column) => list(column.tasks))
      const done = columns.filter((column) => column.id === 'done').flatMap((column) => list(column.tasks)).length
      const active = columns.filter((column) => column.id === 'inProgress').flatMap((column) => list(column.tasks))
      summary = `${count(tasks.length, 'task')} · ${tasks.length ? Math.round(done / tasks.length * 100) : 0}% complete · ${active.length} in progress`
      const milestones = list(data.milestones)
      if (milestones.length) summary += ` · ${milestones.filter((item) => item.completed).length}/${milestones.length} milestones`
      detail = [text(data.project?.brief || data.description), names(active.length ? active : tasks.filter((task) => !columns.find((column) => column.id === 'done')?.tasks?.includes(task))), text(data.project?.goals), text(data.project?.risks)].filter(Boolean).join('\n')
      break
    }
    case 'todo': {
      const tasks = list(data.tasks)
      summary = `${count(tasks.length, 'task')} · ${tasks.filter((task) => task.completed).length} complete`
      detail = names(tasks.filter((task) => !task.completed)) || names(tasks)
      break
    }
    case 'shopping': {
      const items = list(data.items)
      summary = `${count(items.length, 'item')} · ${items.filter((item) => item.checked).length} checked`
      detail = names(items.filter((item) => !item.checked)) || names(items)
      break
    }
    case 'meeting': {
      const actions = list(data.actionItems)
      summary = `${count(list(data.attendees).length, 'attendee')} · ${count(list(data.agenda).length, 'agenda item')} · ${actions.filter((item) => !item.completed).length} open actions`
      detail = [formatDateLabel(data.date), data.location, names(actions.filter((item) => !item.completed)), text(data.notes), names(list(data.decisions))].filter(Boolean).join('\n')
      break
    }
    case 'journal': {
      summary = [formatDateLabel(data.date), data.mood ? `Mood: ${data.mood}/5` : '', `${count(list(data.goals).length, 'goal')}`].filter(Boolean).join(' · ')
      detail = [text(data.freeWrite), names(list(data.highlights)), names(list(data.gratitude).filter(Boolean)), text(data.challenges), text(data.lessons)].filter(Boolean).join('\n')
      break
    }
    case 'brainstorm': {
      const ideas = list(data.ideas)
      summary = `${count(ideas.length, 'idea')} · ${ideas.filter((idea) => idea.starred).length} starred`
      detail = [text(data.topic), names([...ideas].sort((a, b) => Number(b.starred || 0) - Number(a.starred || 0) || (b.votes || 0) - (a.votes || 0)))].filter(Boolean).join('\n')
      if (spatial?.objects?.length) {
        summary += ` · ${count(spatial.objects.length, 'canvas object')}`
        detail = [detail, ...spatial.objects.map((object) => text(object.data?.title || object.data?.text || object.data?.label)).filter(Boolean).slice(0, 3)].filter(Boolean).join('\n')
      }
      break
    }
    case 'weekly': {
      const days = Object.values(data.days || {})
      const tasks = days.flatMap((day) => list(day.tasks))
      const events = days.flatMap((day) => list(day.events))
      summary = `${tasks.filter((task) => task.completed).length}/${tasks.length} tasks complete · ${count(events.length, 'event')} · ${count(list(data.weeklyGoals).length, 'goal')}`
      detail = [data.weekStart && `Week of ${formatDateLabel(data.weekStart)}`, names(tasks.filter((task) => !task.completed)), names(events), ...days.map((day) => text(day.note))].filter(Boolean).join('\n')
      break
    }
    case 'paper':
    case 'canvas': {
      if (!spatial) return { summary: type === 'paper' ? 'Paper workspace' : 'Canvas workspace', detail: 'Preview available when this workspace is loaded.' }
      const objects = list(spatial.objects)
      summary = [type === 'paper' ? count(list(spatial.pages).length, 'page') : 'Canvas', count(objects.filter((object) => object.kind === 'stroke').length, 'stroke'), count(objects.filter((object) => object.kind !== 'stroke').length, 'object')].join(' · ')
      detail = objects.map((object) => text(object.data?.title || object.data?.text || object.data?.label)).filter(Boolean).slice(0, 4).join('\n')
      break
    }
    default: {
      detail = htmlToKnowledgeText(note?.content)
      summary = count(detail.split(/\s+/).filter(Boolean).length, 'word')
    }
  }
  const fallback = type === 'standard' ? 'Start writing in this note.'
    : spatial?.objects?.length ? 'Open this workspace to explore its drawings and visual content.'
    : 'No entries yet in this workspace.'
  return { summary, detail: (detail || fallback).slice(0, 400) }
}
