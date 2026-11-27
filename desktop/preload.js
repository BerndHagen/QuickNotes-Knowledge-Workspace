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

  /** Calls `listener` whenever a new deep link is waiting; returns an unsubscribe. */
  onDeepLinkAvailable: (listener) => {
    if (typeof listener !== 'function') return () => {}
    const handler = () => listener()
    ipcRenderer.on('desktop:deep-link-available', handler)
    return () => ipcRenderer.removeListener('desktop:deep-link-available', handler)
  },
}))
