/**
 * Connects the desktop updater to the update card the web build already uses:
 * a downloaded update raises `quicknotes:update-ready` (with its version), and
 * the card's `quicknotes:activate-update` restarts into the new version after
 * the workspace has been saved.
 */
export function bridgeDesktopUpdates() {
  const updates = globalThis.window?.quicknotesDesktop?.updates
  if (!updates) return () => {}

  const announce = (update) => {
    if (!update?.version) return
    window.dispatchEvent(new CustomEvent('quicknotes:update-ready', { detail: { desktop: true, version: update.version } }))
  }
  const install = () => void updates.installUpdate().catch(() => {})

  updates.getState()
    .then((state) => announce(state?.readyVersion ? { version: state.readyVersion } : null))
    .catch(() => {})
  const stop = updates.onReady(announce)
  window.addEventListener('quicknotes:activate-update', install)
  return () => {
    stop()
    window.removeEventListener('quicknotes:activate-update', install)
  }
}
