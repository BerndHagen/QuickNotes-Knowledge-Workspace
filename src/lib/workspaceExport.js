import { hasDatedPages, writtenDatedPages } from './datedPages'
import { escapeHtml, sanitizeNoteHtml } from './sanitizeHtml'

const noteDataToHtml = (noteType, noteData, noteTitle) => {
  if (!noteData) return '<p>No content</p>'

  switch (noteType) {
    case 'todo': {
      const tasks = noteData.tasks || []
      if (tasks.length === 0) return '<p>No tasks</p>'
      const done = tasks.filter(t => t.completed).length
      let html = `<p><strong>Progress:</strong> ${done}/${tasks.length} completed</p>`
      html += '<table style="width:100%;border-collapse:collapse;margin:12px 0"><thead><tr>'
      html += '<th style="border:1px solid #e5e7eb;padding:8px;text-align:left;background:#f3f4f6">Status</th>'
      html += '<th style="border:1px solid #e5e7eb;padding:8px;text-align:left;background:#f3f4f6">Task</th>'
      html += '<th style="border:1px solid #e5e7eb;padding:8px;text-align:left;background:#f3f4f6">Priority</th>'
      html += '<th style="border:1px solid #e5e7eb;padding:8px;text-align:left;background:#f3f4f6">Due Date</th>'
      html += '</tr></thead><tbody>'
      tasks.forEach(task => {
        const status = task.completed ? '✅' : '⬜'
        const priority = {
          high: '🔴 High',
          medium: '🟡 Medium',
          low: '🟢 Low',
          none: 'No priority',
        }[task.priority] || 'No priority'
        const due = task.dueDate || '-'
        html += `<tr><td style="border:1px solid #e5e7eb;padding:8px">${status}</td>`
        html += `<td style="border:1px solid #e5e7eb;padding:8px">${task.text || task.title || ''}</td>`
        html += `<td style="border:1px solid #e5e7eb;padding:8px">${priority}</td>`
        html += `<td style="border:1px solid #e5e7eb;padding:8px">${due}</td></tr>`
        if (task.subtasks?.length) {
          html += `<tr><td></td><td colspan="3" style="border:1px solid #e5e7eb;padding:8px"><strong>Subtasks:</strong><ul>`
          task.subtasks.forEach(subtask => {
            html += `<li>${subtask.completed ? '✅' : '⬜'} ${subtask.text || ''}</li>`
          })
          html += '</ul></td></tr>'
        }
        if (task.notes) {
          html += `<tr><td></td><td colspan="3" style="border:1px solid #e5e7eb;padding:8px"><strong>Notes:</strong> ${task.notes}</td></tr>`
        }
      })
      html += '</tbody></table>'
      return html
    }

    case 'shopping': {
      const items = noteData.items || []
      const budget = noteData.budget
      const currency = noteData.currency || 'USD'
      if (items.length === 0) return '<p>No items</p>'
      const checked = items.filter(i => i.checked).length
      let html = `<p><strong>${checked}/${items.length} items checked</strong></p>`
      if (budget) html += `<p><strong>Budget:</strong> ${currency} ${budget}</p>`
      const categories = {}
      items.forEach(item => {
        const cat = item.category || 'other'
        if (!categories[cat]) categories[cat] = []
        categories[cat].push(item)
      })
      Object.entries(categories).forEach(([cat, catItems]) => {
        const categoryName = noteData.categories?.find(category => category.id === cat)?.name
          || cat.charAt(0).toUpperCase() + cat.slice(1)
        html += `<h3>${categoryName}</h3>`
        html += '<table style="width:100%;border-collapse:collapse;margin:8px 0"><thead><tr>'
        html += '<th style="border:1px solid #e5e7eb;padding:6px;background:#f3f4f6">✓</th>'
        html += '<th style="border:1px solid #e5e7eb;padding:6px;background:#f3f4f6">Item</th>'
        html += '<th style="border:1px solid #e5e7eb;padding:6px;background:#f3f4f6">Qty</th>'
        html += '<th style="border:1px solid #e5e7eb;padding:6px;background:#f3f4f6">Price</th>'
        html += '</tr></thead><tbody>'
        catItems.forEach(item => {
          html += `<tr><td style="border:1px solid #e5e7eb;padding:6px">${item.checked ? '✅' : '⬜'}</td>`
          html += `<td style="border:1px solid #e5e7eb;padding:6px">${item.name || ''}</td>`
          html += `<td style="border:1px solid #e5e7eb;padding:6px">${item.quantity || 1} ${item.unit || 'pcs'}</td>`
          html += `<td style="border:1px solid #e5e7eb;padding:6px">${item.price ? `${currency} ${item.price}` : '-'}</td></tr>`
          if (item.note) {
            html += `<tr><td></td><td colspan="3" style="border:1px solid #e5e7eb;padding:6px"><em>${item.note}</em></td></tr>`
          }
        })
        html += '</tbody></table>'
      })
      const total = items.reduce((sum, i) => sum + ((i.price || 0) * (i.quantity || 1)), 0)
      if (total > 0) html += `<p><strong>Total: ${currency} ${total.toFixed(2)}</strong></p>`
      return html
    }

    case 'meeting': {
      let html = ''
      if (noteTitle || noteData.title) html += `<h2>${noteTitle || noteData.title}</h2>`
      if (noteData.date) html += `<p><strong>Date:</strong> ${noteData.date}</p>`
      if (noteData.startTime || noteData.endTime) {
        html += `<p><strong>Time:</strong> ${noteData.startTime || '—'}${noteData.endTime ? `–${noteData.endTime}` : ''}</p>`
      }
      if (noteData.location) html += `<p><strong>Location:</strong> ${noteData.location}</p>`
      const attendees = noteData.attendees || []
      if (attendees.length > 0) {
        html += `<h3>Attendees (${attendees.length})</h3><ul>`
        attendees.forEach(a => {
          const name = typeof a === 'string' ? a : (a.name || a.email || '')
          const role = typeof a === 'object' && a.role ? ` — ${a.role}` : ''
          const attendance = typeof a === 'object' && a.present === false ? ' (absent)' : ''
          html += `<li>${name}${role}${attendance}</li>`
        })
        html += '</ul>'
      }
      const agenda = noteData.agenda || []
      if (agenda.length > 0) {
        html += '<h3>Agenda</h3><ol>'
        agenda.forEach(item => {
          if (typeof item === 'string') {
            html += `<li>${item}</li>`
            return
          }
          const meta = [
            item.duration ? `${item.duration} min` : '',
            item.presenter || '',
          ].filter(Boolean).join(' · ')
          html += `<li>${item.completed ? '✅ ' : ''}${item.topic || item.text || item.title || ''}${meta ? ` <em>(${meta})</em>` : ''}${item.notes ? `<p>${item.notes}</p>` : ''}</li>`
        })
        html += '</ol>'
      }
      if (noteData.notes) html += `<h3>Notes</h3><div>${noteData.notes}</div>`
      const actions = noteData.actionItems || []
      if (actions.length > 0) {
        html += '<h3>Action Items</h3><ul>'
        actions.forEach(a => {
          const text = typeof a === 'string' ? a : (a.task || a.text || a.title || '')
          const assignee = a.owner || a.assignee ? ` — ${a.owner || a.assignee}` : ''
          const dueDate = a.dueDate ? ` · due ${a.dueDate}` : ''
          const done = a.completed ? '✅ ' : '⬜ '
          html += `<li>${done}${text}${assignee}${dueDate}</li>`
        })
        html += '</ul>'
      }
      const decisions = noteData.decisions || []
      if (decisions.length > 0) {
        html += '<h3>Decisions</h3><ul>'
        decisions.forEach(d => { html += `<li>${typeof d === 'string' ? d : (d.text || '')}</li>` })
        html += '</ul>'
      }
      return html || '<p>No meeting data</p>'
    }

    case 'journal': {
      let html = ''
      if (noteData.date) html += `<p><strong>Date:</strong> ${noteData.date}</p>`
      if (noteData.mood) html += `<p><strong>Mood:</strong> ${noteData.mood}/5</p>`
      if (noteData.energy) html += `<p><strong>Energy:</strong> ${noteData.energy}/5</p>`
      if (noteData.weather) html += `<p><strong>Weather:</strong> ${noteData.weather}</p>`
      const goals = noteData.goals || []
      if (goals.length > 0) {
        html += '<h3>Daily goals</h3><ul>'
        goals.forEach(goal => {
          html += `<li>${goal.completed ? '✅' : '⬜'} ${goal.text || goal}</li>`
        })
        html += '</ul>'
      }
      const gratitude = (noteData.gratitude || []).filter(g => g)
      if (gratitude.length > 0) {
        html += '<h3>Gratitude</h3><ul>'
        gratitude.forEach(g => { html += `<li>${g}</li>` })
        html += '</ul>'
      }
      const highlights = noteData.highlights || []
      if (highlights.length > 0) {
        html += '<h3>Highlights</h3><ul>'
        highlights.forEach(h => { html += `<li>${typeof h === 'string' ? h : (h.text || '')}</li>` })
        html += '</ul>'
      }
      if (noteData.challenges) html += `<h3>Challenges</h3><p>${noteData.challenges}</p>`
      if (noteData.lessons) html += `<h3>Lessons</h3><p>${noteData.lessons}</p>`
      if (noteData.freeWrite) html += `<h3>Free Write</h3><p>${noteData.freeWrite}</p>`
      if (noteData.tags?.length) html += `<p><strong>Tags:</strong> ${noteData.tags.map(tag => `#${tag}`).join(' ')}</p>`
      return html || '<p>No journal entry</p>'
    }

    case 'brainstorm': {
      let html = ''
      if (noteData.topic) html += `<p><strong>Topic:</strong> ${noteData.topic}</p>`
      if (noteData.question) html += `<p><strong>Question:</strong> ${noteData.question}</p>`
      const ideas = noteData.ideas || []
      if (ideas.length > 0) {
        html += `<h3>Ideas (${ideas.length})</h3>`
        ideas.forEach((idea, i) => {
          const title = typeof idea === 'string' ? idea : (idea.title || idea.text || `Idea ${i + 1}`)
          const category = typeof idea === 'object'
            ? noteData.categories?.find(item => item.id === idea.category)?.name
            : ''
          html += `<h4>${i + 1}. ${idea.starred ? '★ ' : ''}${title}</h4>`
          if (category) html += `<p><em>Category: ${category}</em></p>`
          if (idea.description) html += `<p>${idea.description}</p>`
          if (idea.notes) html += `<p>${idea.notes}</p>`
          if (typeof idea === 'object') html += `<p><em>Score: ${idea.votes || 0}</em></p>`
        })
      }
      return html || '<p>No ideas yet</p>'
    }

    case 'project': {
      let html = ''
      const project = noteData.project || {}
      for (const [key, label] of Object.entries({ brief: 'Project brief', status: 'Status', priority: 'Priority', startDate: 'Start date', targetDate: 'Target date', goals: 'Goals', decisions: 'Decisions', risks: 'Risks' })) {
        if (project[key]) html += `<h3>${label}</h3><p>${project[key].replaceAll('\n', '<br>')}</p>`
      }
      const columns = noteData.columns || []
      columns.forEach(col => {
        html += `<h3>${col.name} (${(col.tasks || []).length})</h3>`
        if (col.tasks && col.tasks.length > 0) {
          html += '<ul>'
          col.tasks.forEach(task => {
            const text = typeof task === 'string' ? task : (task.title || task.text || '')
            const assigneeName = noteData.team?.find(member => member.id === task.assignee)?.name
            const assignee = task.assignee ? ` [${assigneeName || task.assignee}]` : ''
            const details = [task.priority ? `Priority: ${task.priority}` : '', task.dueDate ? `Due: ${task.dueDate}` : ''].filter(Boolean).join(' · ')
            html += `<li>${text}${assignee}${details ? `<p>${details}</p>` : ''}${task.description ? `<p>${task.description.replaceAll('\n', '<br>')}</p>` : ''}</li>`
          })
          html += '</ul>'
        } else {
          html += '<p><em>No tasks</em></p>'
        }
      })
      const milestones = noteData.milestones || []
      if (milestones.length > 0) {
        html += '<h3>Milestones</h3><ul>'
        milestones.forEach(m => {
          const text = typeof m === 'string' ? m : (m.name || m.title || m.text || '')
          const date = m.date || m.dueDate ? ` (${m.date || m.dueDate})` : ''
          const done = m.completed ? '✅ ' : '⬜ '
          html += `<li>${done}${text}${date}</li>`
        })
        html += '</ul>'
      }
      return html || '<p>No project data</p>'
    }

    case 'weekly': {
      let html = ''
      if (noteData.weekStart) html += `<p><strong>Week starting:</strong> ${noteData.weekStart}</p>`
      const goals = noteData.weeklyGoals || noteData.goals || []
      if (goals.length > 0) {
        html += '<h3>Weekly Goals</h3><ul>'
        goals.forEach(g => {
          const text = typeof g === 'string' ? g : (g.text || g.title || '')
          const done = g.completed ? '✅ ' : '⬜ '
          html += `<li>${done}${text}</li>`
        })
        html += '</ul>'
      }
      const days = noteData.days || {}
      const dayNames = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
      dayNames.forEach(dayName => {
        const day = days[dayName]
        if (!day) return
        const hasTasks = day.tasks && day.tasks.length > 0
        const hasEvents = day.events && day.events.length > 0
        if (!hasTasks && !hasEvents && !day.note && !day.rating) return
        html += `<h3>${dayName.charAt(0).toUpperCase() + dayName.slice(1)}</h3>`
        if (hasEvents) {
          html += '<p><strong>Events:</strong></p><ul>'
          day.events.forEach(e => {
            const text = typeof e === 'string' ? e : (e.title || e.text || '')
            const time = e.time ? `${e.time} - ` : ''
            html += `<li>${time}${text}</li>`
          })
          html += '</ul>'
        }
        if (hasTasks) {
          html += '<p><strong>Tasks:</strong></p><ul>'
          day.tasks.forEach(t => {
            const text = typeof t === 'string' ? t : (t.text || t.title || '')
            const done = t.completed ? '✅ ' : '⬜ '
            html += `<li>${done}${text}</li>`
          })
          html += '</ul>'
        }
        if (day.note) html += `<p><strong>Notes:</strong> ${day.note}</p>`
        if (day.rating) html += `<p><strong>Day rating:</strong> ${day.rating}/5</p>`
      })
      const review = noteData.review
      if (review) {
        if (review.accomplishments) html += `<h3>Accomplishments</h3><p>${review.accomplishments}</p>`
        if (review.challenges) html += `<h3>Challenges</h3><p>${review.challenges}</p>`
        if (review.lessons) html += `<h3>Lessons</h3><p>${review.lessons}</p>`
        if (review.nextWeekFocus) html += `<h3>Next week’s focus</h3><p>${review.nextWeekFocus}</p>`
        if (review.highlight) html += `<h3>Weekly Highlight</h3><p>${review.highlight}</p>`
        if (review.wins && review.wins.length > 0) {
          html += '<h3>Wins</h3><ul>'
          review.wins.forEach(w => { html += `<li>${typeof w === 'string' ? w : (w.text || '')}</li>` })
          html += '</ul>'
        }
        if (review.improvements && review.improvements.length > 0) {
          html += '<h3>Improvements</h3><ul>'
          review.improvements.forEach(imp => { html += `<li>${typeof imp === 'string' ? imp : (imp.text || '')}</li>` })
          html += '</ul>'
        }
      }
      return html || '<p>No weekly plan data</p>'
    }

    default:
      return '<p>No content</p>'
  }
}

export const getExportableContent = (noteItem) => {
  if (!noteItem) return ''
  const escapeData = (value) => typeof value === 'string' ? escapeHtml(value)
    : Array.isArray(value) ? value.map(escapeData)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, escapeData(item)])) : value
  const structuredHtml = () => {
    const data = escapeData(noteItem.noteData)
    const title = escapeHtml(noteItem.title || '')
    if (!data || !hasDatedPages(noteItem.noteType)) return noteDataToHtml(noteItem.noteType, data, title)
    return writtenDatedPages(noteItem.noteType, data)
      .map((page) => noteDataToHtml(noteItem.noteType, page.data, title))
      .join('<hr>')
  }
  const rawContent = ['todo', 'shopping', 'project', 'meeting', 'journal', 'brainstorm', 'weekly'].includes(noteItem.noteType)
    ? structuredHtml()
    : noteItem.content || ''
  return sanitizeNoteHtml(rawContent)
}
