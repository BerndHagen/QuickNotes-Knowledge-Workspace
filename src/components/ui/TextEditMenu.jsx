import { ClipboardPaste, Copy, MousePointer2, Redo, Scissors, Undo } from 'lucide-react'
import { formatShortcut } from '../../lib/shortcuts'
import { Menu, MenuItem, MenuSeparator } from './Menu'

/** The one menu for editing text, in single fields and in documents alike. */
export default function TextEditMenu({ point, onClose, label = 'Text actions', can, run, spelling, editable = true }) {
  const act = (command, value) => () => {
    onClose()
    void run(command, value)
  }
  const word = spelling?.misspelledWord
  const item = (command, icon, key, text) => (
    <MenuItem icon={icon} shortcut={formatShortcut({ key, ctrl: true })} disabled={!can[command]} onClick={act(command)}>
      {text}
    </MenuItem>
  )

  return (
    <Menu open={Boolean(point)} point={point} onClose={onClose} label={label} width={220} keepFocus>
      {word && (
        <>
          {spelling.suggestions.map((suggestion) => (
            <MenuItem key={suggestion} onClick={act('replaceMisspelling', suggestion)}>
              <strong className="font-semibold">{suggestion}</strong>
            </MenuItem>
          ))}
          {spelling.suggestions.length === 0 && <MenuItem disabled>No spelling suggestions</MenuItem>}
          <MenuItem onClick={act('addToDictionary', word)}>Add to dictionary</MenuItem>
          <MenuSeparator />
        </>
      )}
      {editable && (
        <>
          {item('undo', Undo, 'z', 'Undo')}
          {item('redo', Redo, 'y', 'Redo')}
          <MenuSeparator />
          {item('cut', Scissors, 'x', 'Cut')}
        </>
      )}
      {item('copy', Copy, 'c', 'Copy')}
      {editable && item('paste', ClipboardPaste, 'v', 'Paste')}
      {editable && (
        <>
          <MenuSeparator />
          {item('selectAll', MousePointer2, 'a', 'Select all')}
        </>
      )}
    </Menu>
  )
}
