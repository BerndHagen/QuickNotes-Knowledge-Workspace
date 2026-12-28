import { useCallback, useEffect, useState } from 'react'
import { onDesktopTextMenu, runDesktopTextCommand } from '../lib/desktopTextMenu'
import { TextEditMenu } from './ui'

/** Gives every text field of the desktop app the menu a browser would show. */
export default function DesktopTextMenu() {
  const [menu, setMenu] = useState(null)
  const close = useCallback(() => setMenu(null), [])

  useEffect(() => onDesktopTextMenu(({ target, point, context }) => {
    // Documents open the same menu themselves: they own their undo history.
    if (target?.closest?.('[data-editor-canvas]')) return
    setMenu({ point, context })
  }), [])

  if (!menu) return null
  return (
    <TextEditMenu
      point={menu.point}
      onClose={close}
      can={menu.context.can}
      editable={menu.context.editable}
      spelling={menu.context}
      run={runDesktopTextCommand}
    />
  )
}
