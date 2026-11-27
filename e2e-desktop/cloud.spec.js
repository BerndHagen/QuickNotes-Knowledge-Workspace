import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'

import { createClient } from '@supabase/supabase-js'
import { expect, test } from '@playwright/test'

import { createProfile, launchDesktop, openLocalWorkspace } from './launch'

// End-to-end against real Supabase: creates a new free project through the
// "Set it up for me" wizard, syncs a note, and receives it on a second
// computer. Runs only when QN_E2E_SUPABASE_TOKEN holds a personal access
// token of an account with a free project slot; the project it creates is
// written to QN_E2E_RESULT_FILE (default test-results/cloud-e2e.json) so the
// isolation check can run against it and it can be deleted afterwards.
const token = process.env.QN_E2E_SUPABASE_TOKEN
test.skip(!token, 'QN_E2E_SUPABASE_TOKEN is not set')
test.setTimeout(20 * 60_000)

const owner = {
  username: `owner${randomBytes(3).toString('hex')}`,
  email: `quicknotes-owner-${randomBytes(4).toString('hex')}@example.com`,
  password: `Qn-${randomBytes(12).toString('base64url')}`,
}

test('sets up a new project, syncs a note and receives it on a second computer', async () => {
  const first = await createProfile()
  const second = await createProfile()
  const title = `Synced across computers ${Date.now()}`
  let connection

  try {
    // ---- Computer 1: Set it up for me ----------------------------------
    const one = await launchDesktop(first)
    try {
      const { window } = one
      await window.getByRole('button', { name: 'Sync across devices' }).click()
      await window.getByRole('button', { name: /Set it up for me/ }).click()
      await window.getByLabel('Access token').fill(token)
      await window.getByRole('button', { name: 'Continue' }).click()

      await expect(window.getByRole('heading', { name: 'Choose a project.' })).toBeVisible({ timeout: 60_000 })
      await window.getByRole('radio', { name: /Create a new project/ }).check()
      await window.getByRole('button', { name: 'Continue' }).click()

      await window.getByLabel('Username').fill(owner.username)
      await window.getByLabel('Email').fill(owner.email)
      await window.getByLabel(/^Password/).fill(owner.password)
      await window.getByLabel('Confirm password').fill(owner.password)
      await window.getByRole('button', { name: 'Set up QuickNotes' }).click()

      const ready = window.getByRole('heading', { name: 'Your sync project is ready.' })
      const failure = window.getByRole('alert')
      await expect(ready.or(failure)).toBeVisible({ timeout: 15 * 60_000 })
      if (await failure.isVisible().catch(() => false)) throw new Error(`Setup failed: ${await failure.innerText()}`)
      await window.screenshot({ path: 'test-results/cloud-setup-ready.png' })

      // The token was dropped and nothing secret reached this device.
      const stored = await window.evaluate(() => JSON.stringify({ ...localStorage }))
      expect(stored).not.toMatch(/sbp_|sb_secret_|service_role/)

      await window.getByRole('button', { name: 'Open my synced workspace' }).click()
      await expect(window.locator('#qn-main')).toBeVisible({ timeout: 60_000 })
      connection = await window.evaluate(() => JSON.parse(localStorage.getItem('quicknotes.backend')))
      expect(connection.publicKey).toMatch(/^sb_publishable_/)

      await window.getByRole('button', { name: 'Quick note' }).click()
      const titleField = window.getByLabel('Note title')
      await titleField.fill(title)
      await titleField.press('Enter')
      await expect(window.getByText('Saved locally').first()).toBeVisible()

      // Sync from Settings, as a user would, then confirm in the database
      // itself rather than trusting what the screen says.
      await window.getByRole('button', { name: 'Settings' }).first().click()
      await window.getByRole('tab', { name: /Sync/ }).or(window.getByRole('button', { name: /^Sync$/ })).first().click()
      await expect(window.getByText('Sync project')).toBeVisible()
      await expect(window.getByText(/Up to date · version \d{14}/)).toBeVisible({ timeout: 30_000 })
      await window.getByRole('button', { name: /Sync now/i }).click()

      const ownerClient = createClient(connection.url, connection.publicKey, { auth: { persistSession: false } })
      const { error: signInError } = await ownerClient.auth.signInWithPassword({ email: owner.email, password: owner.password })
      expect(signInError).toBeNull()
      await expect.poll(async () => {
        const { data } = await ownerClient.from('notes').select('title').eq('title', title)
        return data?.length || 0
      }, { timeout: 90_000, intervals: [2_000] }).toBe(1)
      await window.screenshot({ path: 'test-results/cloud-settings-sync.png' })
    } finally {
      await one.app.close()
    }

    await writeFile(process.env.QN_E2E_RESULT_FILE || 'test-results/cloud-e2e.json', JSON.stringify({
      url: connection.url,
      publishableKey: connection.publicKey,
      ownerEmail: owner.email,
      ownerPassword: owner.password,
    }))

    // ---- Computer 2: I already have a project ---------------------------
    const two = await launchDesktop(second)
    try {
      const { window } = two
      await window.getByRole('button', { name: 'Sync across devices' }).click()
      await window.getByRole('button', { name: /I already have a project/ }).click()
      await window.getByLabel('Project URL').fill(connection.url)
      await window.getByLabel('Publishable key').fill(connection.publicKey)
      await window.getByRole('button', { name: 'Check and connect' }).click()

      await expect(window.getByLabel('Email address')).toBeVisible({ timeout: 60_000 })
      await window.getByLabel('Email address').fill(owner.email)
      await window.getByLabel('Password', { exact: true }).fill(owner.password)
      await window.getByRole('button', { name: /^Sign in/ }).click()
      await expect(window.locator('#qn-main')).toBeVisible({ timeout: 60_000 })
      await expect(window.getByRole('heading', { name: title })).toBeVisible({ timeout: 90_000 })
      await window.screenshot({ path: 'test-results/cloud-second-computer.png' })

      // Public sign-up is closed on a personal project.
      const signup = await window.evaluate(async ({ url, key }) => {
        const response = await fetch(`${url}/auth/v1/signup`, {
          method: 'POST',
          headers: { apikey: key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: `intruder-${Date.now()}@example.com`, password: 'Intruder-password-1' }),
        })
        return { status: response.status, body: await response.text() }
      }, { url: connection.url, key: connection.publicKey })
      expect(signup.status).toBeGreaterThanOrEqual(400)
      expect(signup.body).toMatch(/signup|not allowed|disabled/i)
    } finally {
      await two.app.close()
    }
  } finally {
    await first.dispose()
    await second.dispose()
  }
})

test.describe('local workspace remains independent of the cloud', () => {
  test('a local workspace never offers cloud data', async () => {
    const profile = await createProfile()
    const session = await launchDesktop(profile)
    try {
      await openLocalWorkspace(session.window)
      await expect(session.window.getByText('Saved locally').first()).toBeVisible()
    } finally {
      await session.app.close()
      await profile.dispose()
    }
  })
})
