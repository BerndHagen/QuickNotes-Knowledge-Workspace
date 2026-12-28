import { describe, expect, it, vi } from 'vitest'
import { describeTextContext, runTextCommand } from './text-menu.js'

describe('desktop text menu', () => {
  it('reports what can be done and at most five suggestions', () => {
    const context = describeTextContext({
      isEditable: true,
      selectionText: '',
      misspelledWord: 'pritner',
      dictionarySuggestions: ['a', 'b', 'c', 'd', 'e', 'f'],
      editFlags: { canPaste: true, canCut: false },
    })
    expect(context.can).toEqual({ undo: false, redo: false, cut: false, copy: false, paste: true, selectAll: false })
    expect(context.misspelledWord).toBe('pritner')
    expect(context.suggestions).toHaveLength(5)
  })

  it('stays away where there is nothing to edit or copy', () => {
    expect(describeTextContext({ isEditable: false, selectionText: '  ', editFlags: {} })).toBeNull()
    expect(describeTextContext({ isEditable: false, selectionText: 'text', editFlags: { canCopy: true } }))
      .toMatchObject({ editable: false, can: { copy: true } })
  })

  it('runs only the listed commands with a valid value', () => {
    const contents = { paste: vi.fn(), replaceMisspelling: vi.fn(), executeJavaScript: vi.fn() }
    expect(runTextCommand(contents, { command: 'paste' })).toBe(true)
    expect(runTextCommand(contents, { command: 'replaceMisspelling', value: 'printer' })).toBe(true)
    expect(contents.replaceMisspelling).toHaveBeenCalledWith('printer')
    expect(runTextCommand(contents, { command: 'replaceMisspelling' })).toBe(false)
    expect(runTextCommand(contents, { command: 'executeJavaScript', value: '1' })).toBe(false)
    expect(runTextCommand(contents, { command: 'constructor' })).toBe(false)
    expect(runTextCommand(contents, null)).toBe(false)
  })
})
