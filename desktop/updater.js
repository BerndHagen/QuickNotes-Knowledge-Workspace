import { app, ipcMain } from 'electron'
import electronUpdater from 'electron-updater'

const { autoUpdater } = electronUpdater

const FIRST_CHECK_DELAY = 15_000
const CHECK_INTERVAL = 6 * 60 * 60 * 1000

/**
 * Updates from GitHub Releases (configured by electron-builder's `publish`
 * setting). Downloads happen in the background and are verified against the
 * SHA-512 in the release's latest.yml; nothing installs until the user
 * restarts from the update card, or quits QuickNotes. Each install keeps the
 * user's data: it lives in %APPDATA%, outside the installation folder.
 */
export function startUpdater({ getWindow, isAllowedSender }) {
  let readyVersion = null

  // Registered in every run, so the page can always ask; without updates
  // (development, tests, QUICKNOTES_DISABLE_UPDATES) the answer is "none".
  ipcMain.handle('desktop:update-state', (event) =>
    isAllowedSender(event) ? { readyVersion } : null)
  ipcMain.handle('desktop:install-update', (event) => {
    if (!isAllowedSender(event) || !readyVersion) return false
    // isSilent: no installer UI; isForceRunAfter: reopen QuickNotes afterwards.
    setImmediate(() => autoUpdater.quitAndInstall(true, true))
    return true
  })

  if (!app.isPackaged || process.env.QUICKNOTES_DISABLE_UPDATES === '1') return

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true
  autoUpdater.allowPrerelease = false
  autoUpdater.allowDowngrade = false
  autoUpdater.logger = null

  const announce = () => {
    const window = getWindow()
    if (readyVersion && window && !window.isDestroyed()) {
      window.webContents.send('desktop:update-ready', { version: readyVersion })
    }
  }

  autoUpdater.on('update-downloaded', (info) => {
    readyVersion = info.version
    announce()
  })
  // Offline, rate-limited or no release yet: try again at the next interval.
  autoUpdater.on('error', () => {})

  const check = () => void autoUpdater.checkForUpdates().catch(() => {})
  setTimeout(check, FIRST_CHECK_DELAY)
  setInterval(check, CHECK_INTERVAL).unref?.()
}
