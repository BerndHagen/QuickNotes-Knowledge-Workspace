import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import path from 'node:path'

const DEFAULT_SIZE = { width: 1440, height: 900 }
const MIN_SIZE = { width: 960, height: 600 }

const isFiniteNumber = (value) => typeof value === 'number' && Number.isFinite(value)

/**
 * Restores the last window geometry when it is still visible on a connected
 * display; otherwise the window opens centred on the primary work area. A
 * monitor that was unplugged since the last session never strands the window
 * off screen.
 */
export function loadWindowState(userDataDirectory, screen) {
  const workArea = screen.getPrimaryDisplay().workArea
  const fallback = {
    width: Math.min(DEFAULT_SIZE.width, workArea.width),
    height: Math.min(DEFAULT_SIZE.height, workArea.height),
    maximized: false,
  }

  let saved
  try {
    saved = JSON.parse(readFileSync(path.join(userDataDirectory, 'window-state.json'), 'utf8'))
  } catch {
    return fallback
  }
  if (!saved || ![saved.x, saved.y, saved.width, saved.height].every(isFiniteNumber)) return fallback

  const bounds = {
    x: Math.round(saved.x),
    y: Math.round(saved.y),
    width: Math.max(MIN_SIZE.width, Math.round(saved.width)),
    height: Math.max(MIN_SIZE.height, Math.round(saved.height)),
  }
  const display = screen.getDisplayMatching(bounds)
  const area = display.workArea
  const overlapX = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x)
  const overlapY = Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y)
  // At least a usable strip of the title bar must remain reachable.
  if (overlapX < 160 || overlapY < 80) return { ...fallback, maximized: Boolean(saved.maximized) }

  return { ...bounds, maximized: Boolean(saved.maximized) }
}

export function saveWindowState(userDataDirectory, window) {
  if (window.isDestroyed()) return
  const bounds = window.getNormalBounds()
  const state = { ...bounds, maximized: window.isMaximized() }
  const target = path.join(userDataDirectory, 'window-state.json')
  const temporary = `${target}.tmp`
  try {
    writeFileSync(temporary, JSON.stringify(state))
    renameSync(temporary, target)
  } catch {
    // Window geometry is a convenience; failing to persist it must never
    // interfere with closing the application.
  }
}

export const WINDOW_MIN_SIZE = MIN_SIZE
