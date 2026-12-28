import { describe, expect, it } from 'vitest'
import { getDatedPage, listDatedPages, openingPageKey, recoverDatedPages, replaceDatedPages, startDatedNote, updateDatedPage } from './datedPages'
import { weekStartKey } from './dateKeys'
import { getDefaultData, normalizeNoteData } from '../components/editors/noteTypes'
import { collectWorkspaceTasks, getTaskPageTarget, toggleWorkspaceTask } from './workspaceTasks'
import { getExportableContent } from './workspaceExport'
import { workspacePreview } from './workspacePreview'

const journal = (fields) => ({ ...getDefaultData('journal'), date: '2026-12-28', ...fields })
const at = (day) => new Date(2026, 11, day, 12)

describe('pages of a journal or planner', () => {
  it('keeps every day apart and stores the first where it always was', () => {
    const first = journal({ freeWrite: 'Monday' })
    const both = updateDatedPage('journal', first, '2026-12-27', { freeWrite: 'Sunday' })
    expect(both.freeWrite).toBe('Monday')
    expect(both.date).toBe('2026-12-28')
    expect(getDatedPage('journal', both, '2026-12-27')).toMatchObject({ date: '2026-12-27', freeWrite: 'Sunday' })
    expect(getDatedPage('journal', both, '2026-12-26').freeWrite).toBe('')
    expect(listDatedPages('journal', both).map((page) => page.key)).toEqual(['2026-12-27', '2026-12-28'])
  })

  it('does not keep a page without entries', () => {
    const written = updateDatedPage('journal', journal(), '2026-12-27', { freeWrite: ' ' })
    expect(written.pages).toHaveProperty('2026-12-27')
    expect(updateDatedPage('journal', written, '2026-12-27', { freeWrite: '' }).pages).toEqual({})
    expect(updateDatedPage('journal', journal(), '2026-12-27', { freeWrite: '' })).not.toHaveProperty('pages')
  })

  it('opens on the current page, or on the latest one before it', () => {
    const data = updateDatedPage('journal', journal({ freeWrite: 'Monday' }), '2026-12-30', { freeWrite: 'Wednesday' })
    expect(openingPageKey('journal', data, at(28))).toBe('2026-12-28')
    expect(openingPageKey('journal', data, at(29))).toBe('2026-12-28')
    expect(openingPageKey('journal', data, at(31))).toBe('2026-12-30')
    expect(openingPageKey('journal', journal(), at(31))).toBe('2026-12-28')
  })

  it('finds the Monday of a week, Sundays included', () => {
    expect(weekStartKey(new Date(2027, 0, 3, 23, 30))).toBe('2026-12-28')
    expect(weekStartKey(new Date(2026, 11, 28))).toBe('2026-12-28')
  })

  it('leaves a note from an earlier version as it is', () => {
    const old = normalizeNoteData('journal', { date: '2026-08-01', freeWrite: 'Old' })
    expect(old).not.toHaveProperty('pages')
    expect(old).toMatchObject({ date: '2026-08-01', freeWrite: 'Old' })
  })

  it('joins two pages when an earlier version moved the first onto the date of another', () => {
    const data = normalizeNoteData('journal', {
      date: '2026-12-27',
      freeWrite: 'Moved here',
      goals: [{ id: 'a', text: 'First' }],
      pages: { '2026-12-27': { freeWrite: 'Already here', mood: 4, goals: [{ id: 'b', text: 'Second' }] }, nonsense: { freeWrite: 'x' } },
    })
    expect(data.pages).toEqual({})
    expect(data.freeWrite).toBe('Moved here\n\nAlready here')
    expect(data.mood).toBe(4)
    expect(data.goals.map((goal) => goal.id)).toEqual(['a', 'b'])
  })

  it('keeps a restored version from before the pages apart from one an earlier version saved', () => {
    const current = { noteType: 'journal', noteData: updateDatedPage('journal', journal(), '2026-12-27', { freeWrite: 'Sunday' }) }
    const older = journal({ freeWrite: 'Monday' })
    expect(recoverDatedPages(current, { noteType: 'journal', noteData: older }).pages).toEqual(current.noteData.pages)
    const restored = replaceDatedPages(current, 'journal', older)
    expect(restored.pages).toEqual({})
    expect(recoverDatedPages(current, { noteType: 'journal', noteData: restored })).toBeNull()
    expect(recoverDatedPages(current, { noteType: 'standard', noteData: null })).toBeNull()
  })

  it('lists and completes tasks of every week', () => {
    const base = { ...getDefaultData('weekly'), weekStart: '2026-12-28' }
    const next = getDatedPage('weekly', base, '2027-01-04')
    const noteData = updateDatedPage('weekly', base, '2027-01-04', {
      days: { ...next.days, tuesday: { ...next.days.tuesday, tasks: [{ id: 't', text: 'Later', timeBlock: 'morning', completed: false }] } },
    })
    const note = { id: 'n', noteType: 'weekly', title: 'Plan', noteData }
    const [task] = collectWorkspaceTasks([note])
    expect(task).toMatchObject({ title: 'Later', dueDate: '2027-01-05' })
    expect(getTaskPageTarget(task)).toEqual({ noteId: 'n', pageKey: '2027-01-04', dayKey: 'tuesday' })
    const patched = { ...note, ...toggleWorkspaceTask(note, task) }
    expect(collectWorkspaceTasks([patched])[0].completed).toBe(true)
    expect(patched.noteData.weekStart).toBe('2026-12-28')
    expect(patched.noteData.days).toEqual(base.days)
  })

  it('exports every written page and previews the one a note opens with', () => {
    const noteData = updateDatedPage('journal', journal({ freeWrite: 'Monday text' }), '2026-12-27', { freeWrite: 'Sunday <b>text' })
    const html = getExportableContent({ noteType: 'journal', title: 'J', noteData })
    expect(html.indexOf('Sunday &lt;b&gt;text')).toBeGreaterThan(-1)
    expect(html.indexOf('Monday text')).toBeGreaterThan(html.indexOf('Sunday'))
    const past = updateDatedPage('journal', { ...journal({ freeWrite: 'First' }), date: '2020-01-01' }, '2020-01-02', { freeWrite: 'Second' })
    expect(workspacePreview({ noteType: 'journal', noteData: past }).detail).toContain('Second')
  })

  it('starts a copy from a template today, with one page', () => {
    const noteData = updateDatedPage('journal', journal({ freeWrite: 'Outline' }), '2026-12-20', { freeWrite: 'Private' })
    const fresh = startDatedNote('journal', noteData, at(31))
    expect(fresh).toMatchObject({ date: '2026-12-31', freeWrite: 'Outline' })
    expect(fresh).not.toHaveProperty('pages')
  })
})
