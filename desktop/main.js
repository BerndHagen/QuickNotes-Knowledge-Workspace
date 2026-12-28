import path from 'node:path'

import { app, BrowserWindow, ipcMain, Menu, protocol, screen, session, shell } from 'electron'

import { APP_HOST, APP_ORIGIN, APP_SCHEME, appSchemePrivileges, createAppProtocolHandler } from './app-protocol.js'
import { loadMigrations } from './migrations.js'
import {
  applyMigrations,
  createManagementClient,
  listSetupTargets,
  provisionProject,
  ProvisioningError,
} from './provisioning.js'
import { attachTextMenu, registerTextMenuIpc } from './text-menu.js'
import { startUpdater } from './updater.js'
import { loadWindowState, saveWindowState, WINDOW_MIN_SIZE } from './window-state.js'

const DEEP_LINK_SCHEME = 'quicknotes'
const APP_USER_MODEL_ID = 'io.github.berndhagen.quicknotes'
// Matches the application chrome so the first painted frame is final.
const WINDOW_BACKGROUND = '#162327'

// Bundled to CommonJS (dist-electron/main.cjs), where __dirname is defined.
const here = __dirname
const rendererRoot = path.join(here, '..', 'dist')
const preloadPath = path.join(here, 'preload.cjs')
const migrationsDirectory = path.join(here, '..', 'supabase', 'migrations')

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
  attachTextMenu(webContents)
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

const isString = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max

function readAccount(account) {
  if (account === null) return null
  if (!account || !isString(account.email, 254) || !/^\S+@\S+\.\S+$/.test(account.email)) {
    throw new ProvisioningError('account_invalid', 'Enter a valid email address.')
  }
  if (!isString(account.password, 72) || account.password.length < 8) {
    throw new ProvisioningError('account_invalid', 'Choose a password of at least 8 characters.')
  }
  if (account.username !== undefined && account.username !== '' && !isString(account.username, 32)) {
    throw new ProvisioningError('account_invalid', 'The username is too long.')
  }
  return { email: account.email.trim(), password: account.password, username: account.username || '' }
}

function readTarget(target) {
  if (target && /^[a-z0-9]{20}$/.test(target.ref || '')) return { ref: target.ref }
  if (target?.create && isString(target.create.organization, 64)) {
    return {
      create: {
        organization: target.create.organization,
        name: isString(target.create.name, 64) ? target.create.name : 'QuickNotes',
        regionGroup: ['emea', 'americas', 'apac'].includes(target.create.regionGroup) ? target.create.regionGroup : 'emea',
      },
    }
  }
  throw new ProvisioningError('target_invalid', 'Choose a Supabase project to set up.')
}

/**
 * Requests are accepted only from the bundled workspace, and failures cross
 * the boundary as plain `{ error: { code, message } }` objects so no stack,
 * token or request detail is ever exposed to the page.
 */
function handleSetup(channel, run) {
  ipcMain.handle(channel, async (event, payload) => {
    if (!isAppUrl(event.senderFrame?.url || '')) return { error: { code: 'forbidden', message: 'Not allowed.' } }
    try {
      return { result: await run(payload ?? {}, event) }
    } catch (error) {
      const known = error instanceof ProvisioningError
      return {
        error: {
          code: known ? error.code : 'unexpected',
          message: known ? error.message : 'Setup stopped unexpectedly. Nothing was saved on this device.',
        },
      }
    }
  })
}

function registerIpc() {
  registerTextMenuIpc({ ipcMain, isAllowedSender: (event) => isAppUrl(event.senderFrame?.url || '') })

  ipcMain.handle('desktop:take-deep-links', (event) => {
    if (!isAppUrl(event.senderFrame?.url || '')) return []
    return pendingDeepLinks.splice(0, pendingDeepLinks.length)
  })

  handleSetup('setup:list-targets', ({ token }) => listSetupTargets(createManagementClient(token)))

  handleSetup('setup:provision', ({ token, target, account }, event) =>
    provisionProject({
      client: createManagementClient(token),
      target: readTarget(target),
      account: readAccount(account),
      migrations: loadMigrations(migrationsDirectory),
      onProgress: (progress) => {
        if (!event.sender.isDestroyed()) event.sender.send('setup:progress', progress)
      },
    }),
  )

  handleSetup('setup:update-database', async ({ token, ref }, event) => {
    const target = readTarget({ ref })
    const applied = await applyMigrations(createManagementClient(token), target.ref, loadMigrations(migrationsDirectory), {
      onProgress: (progress) => {
        if (!event.sender.isDestroyed()) event.sender.send('setup:progress', progress)
      },
    })
    return { appliedVersions: applied }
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
    startUpdater({
      getWindow: () => mainWindow,
      isAllowedSender: (event) => isAppUrl(event.senderFrame?.url || ''),
    })
  })

  app.on('window-all-closed', () => {
    app.quit()
  })
}
