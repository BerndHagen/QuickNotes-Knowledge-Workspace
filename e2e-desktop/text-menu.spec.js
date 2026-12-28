import { expect, test } from '@playwright/test'

import { createProfile, launchDesktop, openLocalWorkspace } from './launch'

test.describe('text menu', () => {
  let profile
  test.beforeEach(async () => { profile = await createProfile() })
  test.afterEach(async () => { await profile.dispose() })

  test('every text field offers undo, cut, copy, paste and select all', async () => {
    const { app, window, errors } = await launchDesktop(profile)
    // The system clipboard belongs to the person at the computer.
    const saved = await app.evaluate(({ clipboard }) => clipboard.readText())
    const clipboard = () => app.evaluate(({ clipboard: board }) => board.readText())
    const menu = window.getByRole('menu', { name: 'Text actions' })
    const choose = (name) => menu.getByRole('menuitem', { name }).click()
    try {
      await openLocalWorkspace(window)
      await window.getByRole('button', { name: 'Create workspace' }).click()
      const picker = window.getByRole('dialog', { name: /new workspace/i })
      await picker.locator('section[aria-label="Workspace types"]').getByRole('button', { name: /^Task List/i }).click()
      await picker.getByText('Daily priorities', { exact: true }).click()
      await picker.getByRole('button', { name: /^Create / }).click()

      const field = window.getByLabel('New task')
      await field.fill('Call the printer')
      await field.click({ button: 'right' })
      await expect(menu).toBeVisible()
      await expect(menu).toHaveCSS('opacity', '1')
      await window.screenshot({ path: test.info().outputPath('field-menu.png') })
      await expect(menu.getByRole('menuitem', { name: /^Cut/ })).toBeDisabled()
      await choose(/^Select all/)
      await expect(menu).toBeHidden()
      await expect.poll(() => field.evaluate((node) => node.selectionEnd - node.selectionStart)).toBe(16)

      await field.click({ button: 'right' })
      await choose(/^Copy/)
      await expect.poll(clipboard).toBe('Call the printer')
      await field.press('Control+a')
      await field.click({ button: 'right' })
      await choose(/^Cut/)
      await expect(field).toHaveValue('')
      await field.click({ button: 'right' })
      await choose(/^Paste/)
      await expect(field).toHaveValue('Call the printer')
      await field.click({ button: 'right' })
      await choose(/^Undo/)
      await expect(field).toHaveValue('')

      // Renaming saves and closes when its field loses focus, so the menu must
      // not take it, and Escape must close the menu only.
      const list = window.locator('.qn-type-todo')
      await list.getByText('Handle one meaningful follow-up', { exact: true }).dblclick()
      const rename = list.getByLabel('Edit Handle one meaningful follow-up')
      await rename.click({ button: 'right' })
      await expect(menu).toBeVisible()
      await window.keyboard.press('Escape')
      await expect(menu).toBeHidden()
      await expect(rename).toBeFocused()
      await rename.press('Control+a')
      await rename.click({ button: 'right' })
      await expect(menu).toBeVisible()
      await window.keyboard.press('ArrowUp')
      await window.keyboard.press('ArrowUp')
      await window.keyboard.press('Enter')
      await expect(rename).toHaveValue('Call the printer')

      // The search field sits outside the workspace editors.
      const filter = window.getByPlaceholder(/^Filter this list/)
      await filter.click({ button: 'right' })
      await choose(/^Paste/)
      await expect(filter).toHaveValue('Call the printer')
      await filter.fill('')
      expect(errors).toEqual([])
    } finally {
      await app.evaluate(({ clipboard: board }, text) => board.writeText(text), saved)
      await app.close()
    }
  })

  test('documents keep their own undo and copy with formatting', async () => {
    const { app, window, errors } = await launchDesktop(profile)
    const saved = await app.evaluate(({ clipboard }) => clipboard.readText())
    const menu = window.getByRole('menu', { name: 'Editor actions' })
    try {
      await openLocalWorkspace(window)
      await window.getByRole('heading', { name: 'Welcome to QuickNotes' }).click()
      const bold = window.locator('.ProseMirror strong', { hasText: 'rail' })
      await expect(bold).toHaveCount(1)
      await bold.dblclick()
      await bold.click({ button: 'right' })
      await expect(menu).toBeVisible()
      await expect(window.getByRole('menu')).toHaveCount(1)
      await menu.getByRole('menuitem', { name: /^Copy/ }).click()
      const plain = window.locator('.ProseMirror p').first()
      await plain.click({ button: 'right' })
      await menu.getByRole('menuitem', { name: /^Paste/ }).click()
      await expect(plain.locator('strong')).toHaveText(/rail/)
      await plain.click({ button: 'right' })
      await menu.getByRole('menuitem', { name: /^Undo/ }).click()
      await expect(plain.locator('strong')).toHaveCount(0)
      expect(errors).toEqual([])
    } finally {
      await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), saved)
      await app.close()
    }
  })
})
