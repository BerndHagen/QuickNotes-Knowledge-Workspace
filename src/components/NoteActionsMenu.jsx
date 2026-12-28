import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, MoreHorizontal, Plus } from 'lucide-react'
import { Menu, MenuItem, MenuSeparator } from './ui'

/** Where each command of a note sits, on a computer and on a phone. */
const DROPDOWN = [
  ['copy', 'find', 'star', 'pin', 'tags', 'details'],
  ['duplicate', 'template', 'share', 'move'],
  ['comments', 'attachments', 'export', 'import', 'history', 'reminder'],
  ['link', 'image', 'focus', 'voice'],
  ['archive', 'trash'],
]
const QUICK = ['star', 'pin', 'tags', 'move']
const SHEET = [
  ['share', 'reminder', 'attachments', 'comments', 'find', 'export'],
  ['insert', 'more'],
  ['archive', 'trash'],
]
const PANELS = {
  insert: { title: 'Insert', icon: Plus, items: ['link', 'image', 'voice'] },
  more: { title: 'More', icon: MoreHorizontal, items: ['details', 'copy', 'duplicate', 'template', 'import', 'history', 'focus'] },
}

/**
 * The commands of a note. `actions` maps the names above to
 * `{ icon, label, shortLabel, onSelect, danger, active }`; what is missing or
 * empty is not offered. A phone gets the same commands as a sheet at the
 * bottom of the screen, with the rarer ones one step further in.
 */
export default function NoteActionsMenu({ open, onClose, anchorRef, label, actions, sheet = false }) {
  const [panel, setPanel] = useState(null)
  useEffect(() => { if (!open) setPanel(null) }, [open])

  const select = (action) => {
    onClose()
    action.onSelect()
  }
  const item = (name) => {
    const action = actions[name]
    return action && (
      <MenuItem key={name} icon={action.icon} tone={action.danger ? 'danger' : 'default'} onClick={() => select(action)}>
        {action.label}
      </MenuItem>
    )
  }
  const panelItem = (name) => {
    const { title, icon, items } = PANELS[name]
    if (!items.some((entry) => actions[entry])) return null
    return (
      <MenuItem
        key={name}
        icon={icon}
        aria-haspopup="menu"
        trailing={<ChevronRight className="h-4 w-4 shrink-0 text-content-subtle" aria-hidden="true" />}
        onClick={() => setPanel(name)}
      >
        {title}
      </MenuItem>
    )
  }
  const groups = (layout) => layout
    .map((names) => names.map((name) => PANELS[name] && sheet ? panelItem(name) : item(name)).filter(Boolean))
    .filter((group) => group.length)
    .flatMap((group, index) => index ? [<MenuSeparator key={`separator-${index}`} />, ...group] : group)

  if (!sheet) {
    return (
      <Menu open={open} onClose={onClose} anchorRef={anchorRef} placement="bottom-end" label={label} width={230}>
        {groups(DROPDOWN)}
      </Menu>
    )
  }

  const quick = QUICK.filter((name) => actions[name])
  return (
    <Menu open={open} onClose={onClose} anchorRef={anchorRef} label={label} sheet view={panel}>
      {panel ? (
        <>
          <MenuItem icon={ChevronLeft} aria-label={`Back from ${PANELS[panel].title}`} onClick={() => setPanel(null)}>
            <strong className="font-semibold">{PANELS[panel].title}</strong>
          </MenuItem>
          <MenuSeparator />
          {PANELS[panel].items.map(item)}
        </>
      ) : (
        <>
          {quick.length > 0 && (
            <div className="qn-sheet-quick">
              {quick.map((name) => {
                const { icon: Icon, label: fullLabel, shortLabel, active } = actions[name]
                return (
                  <button
                    key={name}
                    type="button"
                    role="menuitem"
                    aria-label={fullLabel}
                    data-active={active || undefined}
                    onClick={() => select(actions[name])}
                  >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                    <span>{shortLabel}</span>
                  </button>
                )
              })}
            </div>
          )}
          {groups(SHEET)}
        </>
      )}
    </Menu>
  )
}
