const bridge = () => globalThis.window?.quicknotesDesktop?.textMenu

/** Browsers bring their own menu for text; only the desktop app needs ours. */
export const hasDesktopTextMenu = () => Boolean(bridge())

export const runDesktopTextCommand = (command, value) => bridge()?.run(command, value)

/**
 * Calls `listener({ target, point, context })` for every right-click in text.
 * The page knows where it happened, the shell what is possible there; both
 * belong to the same `contextmenu` event.
 */
export function onDesktopTextMenu(listener) {
  const menu = bridge()
  if (!menu) return () => {}
  let origin = null
  const remember = (event) => {
    origin = { target: event.target, point: { x: event.clientX, y: event.clientY } }
  }
  document.addEventListener('contextmenu', remember, true)
  const stop = menu.onOpen((context) => {
    if (origin) listener({ ...origin, context })
  })
  return () => {
    stop()
    document.removeEventListener('contextmenu', remember, true)
  }
}
