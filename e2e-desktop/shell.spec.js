import { expect, test } from '@playwright/test'

import { createProfile, launchDesktop, openLocalWorkspace } from './launch'

test.describe('desktop shell', () => {
  let profile
  test.beforeEach(async () => { profile = await createProfile() })
  test.afterEach(async () => { await profile.dispose() })

  test('serves the workspace from its own origin without a service worker or backend', async () => {
    const { app, window, errors } = await launchDesktop(profile)
    try {
      expect(window.url()).toMatch(/^app:\/\/quicknotes\//)
      await expect(window).toHaveTitle(/QuickNotes/)
      await openLocalWorkspace(window)

      const runtime = await window.evaluate(async () => ({
        desktop: window.quicknotesDesktop?.isDesktop === true,
        version: window.quicknotesDesktop?.version,
        nodeExposed: typeof window.require !== 'undefined' || typeof window.process !== 'undefined',
        // Service workers cannot exist on this scheme; the API refuses outright.
        workers: await navigator.serviceWorker?.getRegistrations?.().then(list => list.length, () => 0) ?? 0,
        persistent: typeof indexedDB !== 'undefined',
      }))
      expect(runtime).toEqual({
        desktop: true,
        version: expect.stringMatching(/^\d+\.\d+\.\d+/),
        nodeExposed: false,
        workers: 0,
        persistent: true,
      })
      expect(errors).toEqual([])
    } finally {
      await app.close()
    }
  })

  test('keeps notes across a restart of the application', async () => {
    const title = `Desktop persistence ${Date.now()}`
    let session = await launchDesktop(profile)
    try {
      await openLocalWorkspace(session.window)
      await session.window.getByRole('heading', { name: 'Welcome to QuickNotes' }).click()
      const titleField = session.window.getByLabel('Note title')
      await titleField.fill(title)
      await titleField.press('Enter')
      await expect(session.window.getByText('Saved locally').first()).toBeVisible()
    } finally {
      await session.app.close()
    }

    session = await launchDesktop(profile)
    try {
      await openLocalWorkspace(session.window)
      await expect(session.window.getByRole('heading', { name: title })).toBeVisible()
    } finally {
      await session.app.close()
    }
  })

  test('confines navigation and file access to the bundled workspace', async () => {
    const { app, window } = await launchDesktop(profile)
    try {
      await openLocalWorkspace(window)
      const results = await window.evaluate(async () => {
        const status = async (path) => (await fetch(path)).status
        return {
          traversal: await status('/..%2f..%2fpackage.json'),
          encodedTraversal: await status('/%2e%2e/%2e%2e/package.json'),
          missingAsset: await status('/assets/does-not-exist.js'),
          clientRoute: await status('/notes/some-note'),
        }
      })
      expect(results.traversal).toBeGreaterThanOrEqual(400)
      expect(results.encodedTraversal).toBeGreaterThanOrEqual(400)
      expect(results.missingAsset).toBe(404)
      expect(results.clientRoute).toBe(200)

      // A non-web scheme is neither followed in the window nor handed to the OS.
      await window.evaluate(() => { window.location.href = 'ftp://example.invalid/' })
      await window.waitForTimeout(500)
      expect(window.url()).toMatch(/^app:\/\/quicknotes\//)
    } finally {
      await app.close()
    }
  })
})
