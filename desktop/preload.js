import { contextBridge, ipcRenderer } from 'electron'

const versionArgument = process.argv.find(argument => argument.startsWith('--quicknotes-version='))

/**
 * The renderer's only window into the desktop shell. It exposes data and
 * narrowly scoped requests; it never exposes ipcRenderer, Node.js or Electron
 * objects themselves.
 */
contextBridge.exposeInMainWorld('quicknotesDesktop', Object.freeze({
  isDesktop: true,
  platform: process.platform,
  version: versionArgument ? versionArgument.slice('--quicknotes-version='.length) : '',

  /** Returns and clears `quicknotes://` links received by the shell. */
  takeDeepLinks: () => ipcRenderer.invoke('desktop:take-deep-links'),

  /**
   * Cloud setup through the Supabase Management API, performed by the main
   * process. Each call takes the access token for that call only; results are
   * `{ result }` or `{ error: { code, message } }`.
   */
  setup: Object.freeze({
    listTargets: (token) => ipcRenderer.invoke('setup:list-targets', { token }),
    provision: (request) => ipcRenderer.invoke('setup:provision', request),
    updateDatabase: (request) => ipcRenderer.invoke('setup:update-database', request),
    onProgress: (listener) => {
      if (typeof listener !== 'function') return () => {}
      const handler = (_event, progress) => listener(progress)
      ipcRenderer.on('setup:progress', handler)
      return () => ipcRenderer.removeListener('setup:progress', handler)
    },
  }),

  /**
   * Right-click in text. Chromium reports what is possible at that point; the
   * workspace draws the menu and names one of a fixed set of edits in return.
   */
  textMenu: Object.freeze({
    onOpen: (listener) => {
      if (typeof listener !== 'function') return () => {}
      const handler = (_event, context) => listener(context)
      ipcRenderer.on('desktop:text-menu', handler)
      return () => ipcRenderer.removeListener('desktop:text-menu', handler)
    },
    run: (command, value) => ipcRenderer.invoke('desktop:text-command', { command, value }),
  }),

  /** Application updates: a downloaded update installs on `installUpdate()`. */
  updates: Object.freeze({
    getState: () => ipcRenderer.invoke('desktop:update-state'),
    installUpdate: () => ipcRenderer.invoke('desktop:install-update'),
    onReady: (listener) => {
      if (typeof listener !== 'function') return () => {}
      const handler = (_event, update) => listener(update)
      ipcRenderer.on('desktop:update-ready', handler)
      return () => ipcRenderer.removeListener('desktop:update-ready', handler)
    },
  }),

  /** Calls `listener` whenever a new deep link is waiting; returns an unsubscribe. */
  onDeepLinkAvailable: (listener) => {
    if (typeof listener !== 'function') return () => {}
    const handler = () => listener()
    ipcRenderer.on('desktop:deep-link-available', handler)
    return () => ipcRenderer.removeListener('desktop:deep-link-available', handler)
  },
}))
