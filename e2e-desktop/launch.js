import { mkdtemp, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { _electron as electron, expect } from '@playwright/test'

/** A throwaway desktop profile that survives restarts within one test. */
export async function createProfile() {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'quicknotes-desktop-e2e-'))
  return {
    directory,
    dispose: () => rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }),
  }
}

export async function launchDesktop(profile, { env = {} } = {}) {
  // QUICKNOTES_E2E_EXECUTABLE runs the suite against an installed build
  // instead of the development tree.
  const executablePath = process.env.QUICKNOTES_E2E_EXECUTABLE
  const app = await electron.launch({
    ...(executablePath ? { executablePath, args: [] } : { args: ['.'] }),
    env: {
      ...process.env,
      QUICKNOTES_USER_DATA_DIR: profile.directory,
      QUICKNOTES_HIDDEN_WINDOW: '1',
      ...env,
    },
  })
  const window = await app.firstWindow()
  await window.waitForLoadState('domcontentloaded')
  const errors = []
  window.on('pageerror', error => errors.push(`pageerror: ${error.message}`))
  window.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  return { app, window, errors }
}

/** Opens (or continues) the private local workspace. */
export async function openLocalWorkspace(window) {
  const workspace = window.locator('#qn-main')
  const create = window.getByRole('button', { name: /(?:create|continue to my) local workspace/i })
  const enterLocal = window.getByRole('button', { name: /use a private local workspace/i })
  await expect(workspace.or(create).or(enterLocal)).toBeVisible({ timeout: 30_000 })
  if (await workspace.isVisible().catch(() => false)) return
  if (await enterLocal.isVisible().catch(() => false)) await enterLocal.click()
  await expect(workspace.or(create)).toBeVisible()
  if (!(await workspace.isVisible().catch(() => false))) await create.click()
  await expect(workspace).toBeVisible({ timeout: 30_000 })
}
