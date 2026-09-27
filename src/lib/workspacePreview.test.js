import { describe, expect, it } from 'vitest'
import { workspacePreview } from './workspacePreview'
import { getExportableContent } from './workspaceExport'
import { clipboardTextFromHtml, projectTaskText } from './workspaceClipboard'

describe('workspace summaries and clipboard content', () => {
  it('summarizes project progress and foregrounds active work', () => {
    const preview = workspacePreview({ noteType: 'project', noteData: {
      project: { brief: 'Ship the release' },
      columns: [{ id: 'done', tasks: [{ title: 'Finished' }] }, { id: 'inProgress', tasks: [{ title: 'Fix synchronization' }] }],
      milestones: [{ name: 'Launch', completed: false }],
    } })
    expect(preview.summary).toBe('2 tasks · 50% complete · 1 in progress · 0/1 milestones')
    expect(preview.detail).toContain('Fix synchronization')
    expect(preview.detail).not.toContain('Finished')
  })
  it.each([
    ['todo', { tasks: [{ text: 'Review work' }] }, 'Review work'],
    ['shopping', { items: [{ name: 'Milk' }] }, 'Milk'],
    ['meeting', { actionItems: [{ task: 'Send minutes' }] }, 'Send minutes'],
    ['journal', { freeWrite: 'A productive day' }, 'A productive day'],
    ['brainstorm', { ideas: [{ text: 'New direction' }] }, 'New direction'],
    ['weekly', { days: { monday: { events: [{ title: 'Planning' }] } } }, 'Planning'],
    ['standard', null, 'Classic text'],
  ])('projects actual %s content', (noteType, noteData, expected) => {
    expect(workspacePreview({ noteType, noteData, content: '<p>Classic text</p>' }).detail).toContain(expected)
  })
  it.each(['paper', 'canvas', 'brainstorm'])('uses canonical %s objects', (noteType) => {
    const preview = workspacePreview({ noteType }, { pages: [{}], objects: [{ kind: 'text', data: { text: 'Design decisions' } }, { kind: 'stroke', data: {} }] })
    expect(preview.detail).toContain('Design decisions')
    expect(preview.summary).toMatch(/object/)
  })
  it.each(['standard','todo','project','meeting','journal','brainstorm','shopping','weekly','paper','canvas'])('explains an empty %s workspace', (noteType) => {
    expect(workspacePreview({ noteType }).detail).toBeTruthy()
    expect(workspacePreview({ noteType }).detail).not.toMatch(/No content/)
  })
  it('copies title and description verbatim, including multiline code', () => {
    expect(projectTaskText({ title: 'Fix <button>', description: 'First line\nSecond line' })).toBe('Fix <button>\n\nFirst line\nSecond line')
  })
  it('includes descriptions and project context in whole-workspace copies and exports', () => {
    const content = clipboardTextFromHtml(getExportableContent({ noteType: 'project', noteData: {
      project: { brief: 'A < B', risks: 'Missing tests' },
      columns: [{ name: 'To do', tasks: [{ title: 'Fix <button>', description: 'Line one\nLine two', dueDate: '2026-10-01' }] }],
    } }))
    expect(content).toContain('Missing tests')
    expect(content).toContain('Fix <button>')
    expect(content).toContain('Line one')
    expect(content).toContain('Line two')
    expect(content).toContain('A < B')
  })
})
