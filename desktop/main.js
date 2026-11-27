import path from 'node:path'

import { app, BrowserWindow, ipcMain, Menu, protocol, screen, session, shell } from 'electron'

import { APP_HOST, APP_ORIGIN, APP_SCHEME, appSchemePrivileges, createAppProtocolHandler } from './app-protocol.js'
import { loadWindowState, saveWindowState, WINDOW_MIN_SIZE } from './window-state.js'

const DEEP_LINK_SCHEME = 'quicknotes'
const APP_USER_MODEL_ID = 'io.github.berndhagen.quicknotes'
// Matches the application chrome so the first painted frame is final.
const WINDOW_BACKGROUND = '#162327'

// Bundled to CommonJS (dist-electron/main.cjs), where __dirname is defined.
const here = __dirname
const rendererRoot = path.join(here, '..', 'dist')
const preloadPath = path.join(here, 'preload.cjs')

protocol.registerSchemesAsPrivileged([appSchemePrivileges])

// Automated tests run against a throwaway profile. Setting it before the
// single-instance lock also gives each test run its own lock, so a test never
// talks to, or is blocked by, the user's real installation.
if (process.env.QUICKNOTES_USER_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.QUICKNOTES_USER_DATA_DIR))
}
// Tests drive the window through the DevTools protocol and never put it on
// the user's screen.
const keepWindowHidden = process.env.QUICKNOTES_HIDDEN_WINDOW === '1'

/** @type {BrowserWindow | null} */
let mainWindow = null
const pendingDeepLinks = []

const isDeepLink = (value) => typeof value === 'string' && value.toLowerCase().startsWith(`${DEEP_LINK_SCHEME}://`)

function deliverDeepLink(url) {
  if (!isDeepLink(url) || url.length > 4096) return
  pendingDeepLinks.push(url)
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop:deep-link-available')
  }
}

function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

// Compared by scheme and host: Node's URL reports the origin of a custom
// scheme as "null", so an origin comparison would never match.
const isAppUrl = (value) => {
  try {
    const url = new URL(value)
    return url.protocol === `${APP_SCHEME}:` && url.host === APP_HOST
  } catch {
    return false
  }
}

function openExternally(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    return
  }
  if (url.protocol === 'https:' || url.protocol === 'http:' || url.protocol === 'mailto:') {
    void shell.openExternal(url.href)
  }
}

// Only what the workspace actually uses: recording, reminders, the editor's
// clipboard commands and presentation full screen.
const ALLOWED_PERMISSIONS = new Set([
  'media',
  'notifications',
  'clipboard-read',
  'clipboard-sanitized-write',
  'fullscreen',
])

/**
 * Electron spell-checks only the operating-system locale by default, so on a
 * German Windows every English word was flagged. Check the user's Windows
 * display languages plus English: Chromium flags a word only when every
 * active dictionary rejects it, so mixed-language notes are checked correctly.
 */
function configureSpellChecking(appSession) {
  const available = new Set(appSession.availableSpellCheckerLanguages)
  const pick = (tag) => {
    if (available.has(tag)) return tag
    const base = tag.split('-')[0]
    return available.has(base) ? base : null
  }
  const languages = [...new Set([...app.getPreferredSystemLanguages(), 'en-US'].map(pick).filter(Boolean))]
  if (languages.length > 0) appSession.setSpellCheckerLanguages(languages.slice(0, 4))
}

function configureSession() {
  const appSession = session.defaultSession
  appSession.protocol.handle(APP_SCHEME, createAppProtocolHandler(rendererRoot))
  configureSpellChecking(appSession)

  appSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    if (!isAppUrl(details.requestingUrl || webContents.getURL())) return callback(false)
    if (permission === 'media') {
      const types = details.mediaTypes || []
      return callback(types.length > 0 && types.every(type => type === 'audio'))
    }
    callback(ALLOWED_PERMISSIONS.has(permission))
  })
  appSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) =>
    isAppUrl(requestingOrigin) && ALLOWED_PERMISSIONS.has(permission),
  )
}

function createMainWindow() {
  const state = loadWindowState(app.getPath('userData'), screen)
  mainWindow = new BrowserWindow({
    ...(state.x === undefined ? {} : { x: state.x, y: state.y }),
    width: state.width,
    height: state.height,
    minWidth: WINDOW_MIN_SIZE.width,
    minHeight: WINDOW_MIN_SIZE.height,
    show: false,
    paintWhenInitiallyHidden: true,
    backgroundColor: WINDOW_BACKGROUND,
    title: 'QuickNotes',
    icon: path.join(rendererRoot, 'icons', 'icon-512x512.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      spellcheck: true,
      additionalArguments: [`--quicknotes-version=${app.getVersion()}`],
    },
  })

  mainWindow.once('ready-to-show', () => {
    if (keepWindowHidden) return
    if (state.maximized) mainWindow.maximize()
    mainWindow.show()
  })

  const persist = () => saveWindowState(app.getPath('userData'), mainWindow)
  mainWindow.on('close', persist)

  const { webContents } = mainWindow
  webContents.setWindowOpenHandler(({ url }) => {
    openExternally(url)
    return { action: 'deny' }
  })
  webContents.on('will-navigate', (event, url) => {
    if (isAppUrl(url)) return
    event.preventDefault()
    openExternally(url)
  })
  webContents.on('will-attach-webview', event => event.preventDefault())

  // Developer tools stay reachable for diagnosis without a visible menu.
  webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    const devtools = input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')
    if (devtools && (!app.isPackaged || process.env.QUICKNOTES_DEVTOOLS === '1')) {
      webContents.toggleDevTools()
      event.preventDefault()
    }
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  void mainWindow.loadURL(`${APP_ORIGIN}/`)
}

function registerIpc() {
  ipcMain.handle('desktop:take-deep-links', (event) => {
    if (!isAppUrl(event.senderFrame?.url || '')) return []
    return pendingDeepLinks.splice(0, pendingDeepLinks.length)
  })
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.setAppUserModelId(APP_USER_MODEL_ID)
  // The installer registers quicknotes:// as well; registering again keeps a
  // moved installation working. Development runs never touch the registry.
  if (app.isPackaged) app.setAsDefaultProtocolClient(DEEP_LINK_SCHEME)

  app.on('second-instance', (_event, argv) => {
    argv.filter(isDeepLink).forEach(deliverDeepLink)
    focusMainWindow()
  })

  process.argv.filter(isDeepLink).forEach(deliverDeepLink)

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null)
    configureSession()
    registerIpc()
    createMainWindow()
  })

  app.on('window-all-closed', () => {
    app.quit()
  })
}
