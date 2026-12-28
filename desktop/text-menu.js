const MAX_SUGGESTIONS = 5

/** The only edits the workspace may ask for. */
const COMMANDS = {
  undo: (contents) => contents.undo(),
  redo: (contents) => contents.redo(),
  cut: (contents) => contents.cut(),
  copy: (contents) => contents.copy(),
  paste: (contents) => contents.paste(),
  selectAll: (contents) => contents.selectAll(),
  replaceMisspelling: (contents, value) => contents.replaceMisspelling(value),
  addToDictionary: (contents, value) => contents.session.addWordToSpellCheckerDictionary(value),
}
const NEEDS_VALUE = new Set(['replaceMisspelling', 'addToDictionary'])

/** What the workspace needs to draw the menu, or null where there is nothing to edit or copy. */
export function describeTextContext(params) {
  const flags = params.editFlags || {}
  const hasSelection = Boolean(params.selectionText?.trim())
  if (!params.isEditable && !hasSelection) return null
  return {
    editable: Boolean(params.isEditable),
    misspelledWord: params.isEditable ? params.misspelledWord || '' : '',
    suggestions: params.isEditable ? (params.dictionarySuggestions || []).slice(0, MAX_SUGGESTIONS) : [],
    can: {
      undo: Boolean(flags.canUndo),
      redo: Boolean(flags.canRedo),
      cut: Boolean(flags.canCut),
      copy: Boolean(flags.canCopy),
      paste: Boolean(flags.canPaste),
      selectAll: Boolean(flags.canSelectAll),
    },
  }
}

export function runTextCommand(contents, request) {
  const { command, value } = request || {}
  if (typeof command !== 'string' || !Object.hasOwn(COMMANDS, command)) return false
  if (NEEDS_VALUE.has(command) && (typeof value !== 'string' || !value || value.length > 200)) return false
  COMMANDS[command](contents, value)
  return true
}

/**
 * Electron shows no context menu of its own. Unlike a browser it would leave
 * every field without Cut, Copy, Paste and spelling corrections.
 */
export function attachTextMenu(contents) {
  contents.on('context-menu', (_event, params) => {
    const context = describeTextContext(params)
    if (context) contents.send('desktop:text-menu', context)
  })
}

export function registerTextMenuIpc({ ipcMain, isAllowedSender }) {
  ipcMain.handle('desktop:text-command', (event, request) =>
    isAllowedSender(event) && runTextCommand(event.sender, request),
  )
}
