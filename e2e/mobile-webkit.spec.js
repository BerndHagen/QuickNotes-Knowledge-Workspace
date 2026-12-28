import { expect, test } from '@playwright/test'
import { collectErrors, expectNoHorizontalOverflow, openCreatedNote, signIn } from './helpers'

const openSettings = async (page) => {
  await page.getByRole('button', { name: /show navigation/i }).first().tap()
  await page.getByRole('button', { name: /^settings$/i }).first().tap()
  return page.getByRole('dialog', { name: 'Settings' })
}

const persistedPaperPattern = (page, title) => page.evaluate(async (noteTitle) => {
  const request = indexedDB.open('QuickNotesDB')
  const database = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const readAll = (storeName) => new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readonly')
    const query = transaction.objectStore(storeName).getAll()
    query.onsuccess = () => resolve(query.result)
    query.onerror = () => reject(query.error)
  })
  const note = (await readAll('notes')).find((candidate) => candidate.title === noteTitle)
  const pattern = (await readAll('spatialPages')).find((candidate) => candidate.noteId === note?.id)?.pattern
  database.close()
  return pattern || null
}, title)

test.describe('mobile Safari workflows', () => {
  test('keeps Paper focused, touch-sized, pannable, and durable on a phone', async ({ page }) => {
    const errors = collectErrors(page)
    await page.setViewportSize({ width: 390, height: 664 })
    await signIn(page)
    await page.getByRole('button', { name: 'Create workspace' }).tap()
    const dialog = page.getByRole('dialog', { name: /new workspace/i })
    await dialog.locator('section[aria-label="Workspace types"]')
      .getByRole('button', { name: /^Paper/i })
      .tap()
    await dialog.getByLabel('Note title').fill('Mobile paper')
    await dialog.getByRole('button', { name: /^Create / }).tap()
    await openCreatedNote(page, 'Mobile paper')

    const paper = page.getByRole('application', { name: /page 1/i })
    await expect(paper).toBeVisible()
    const stage = page.locator('.qn-paper-stage')
    await expect.poll(async () => {
      const [stageBox, frameBox] = await Promise.all([
        stage.boundingBox(),
        page.locator('.qn-paper-page-frame').first().boundingBox(),
      ])
      return frameBox.width <= stageBox.width - 23
        && frameBox.x >= stageBox.x + 11
        && frameBox.x + frameBox.width <= stageBox.x + stageBox.width - 11
    }).toBe(true)
    await expect(page.getByLabel('Current zoom')).not.toHaveText('80%')
    await expect(page.getByText('Drag with touch, mouse, or pen')).toBeVisible()
    await expect(page.locator('.qn-spatial-titlebar')).toBeHidden()
    await expect(page.locator('.qn-spatial-tool-group--objects')).toBeHidden()
    await expect(page.getByLabel('Insert object')).toBeVisible()
    const primaryTools = page.locator('.qn-spatial-tool-group').first().getByRole('button')
    for (const tool of await primaryTools.all()) {
      const box = await tool.boundingBox()
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.height).toBeGreaterThanOrEqual(44)
    }

    const paperBox = await paper.boundingBox()
    await page.mouse.move(paperBox.x + 55, paperBox.y + 90)
    await page.mouse.down()
    await page.mouse.move(paperBox.x + 145, paperBox.y + 130, { steps: 8 })
    await page.mouse.up()
    await expect(page.getByText('Saved on this device')).toBeVisible()

    await page.getByRole('button', { name: 'Pan (Space)' }).tap()
    // Paper now opens fit-to-width on phones. Zoom in before asserting that
    // the Hand tool can traverse an intentionally oversized sheet.
    await page.getByRole('button', { name: 'Zoom in' }).tap()
    const scrollMetrics = await stage.evaluate((element) => ({ clientWidth: element.clientWidth, scrollWidth: element.scrollWidth }))
    expect(scrollMetrics.scrollWidth).toBeGreaterThan(scrollMetrics.clientWidth)
    await stage.evaluate((element) => { element.scrollLeft = 80 })
    await expect.poll(() => stage.evaluate((element) => element.scrollLeft)).toBeGreaterThan(40)

    await page.getByLabel('Paper pattern').selectOption('ruled')
    await expect(page.getByRole('application', { name: /ruled warm paper/i })).toBeVisible()
    await expect.poll(() => persistedPaperPattern(page, 'Mobile paper')).toBe('ruled')
    await expect(page.getByLabel('Paper editor').getByText('Saved on this device')).toBeVisible()
    await page.reload({ waitUntil: 'domcontentloaded' })
    await expect(page.getByRole('application', { name: /ruled warm paper/i })).toBeVisible({ timeout: 30_000 })
    await expectNoHorizontalOverflow(page)
    expect(errors).toEqual([])
  })

  test('opens a tapped note directly without leaving a preview tooltip over the editor', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await signIn(page)

    await page.locator('.note-card').filter({ hasText: 'Welcome to QuickNotes' }).tap()

    await expect(page.getByLabel('Note title')).toBeVisible()
    await expect(page.getByRole('tooltip')).toHaveCount(0)
  })

  test('does not inherit a desktop Canvas viewport on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 1180, height: 780 })
    await signIn(page)
    await page.getByRole('button', { name: 'Create workspace' }).click()
    const dialog = page.getByRole('dialog', { name: /new workspace/i })
    await dialog.locator('section[aria-label="Workspace types"]')
      .getByRole('button', { name: /^Canvas/i })
      .click()
    await dialog.getByLabel('Note title').fill('Responsive mobile canvas')
    await dialog.getByRole('button', { name: /^Create / }).click()
    await page.locator('.note-card', { hasText: 'Responsive mobile canvas' }).click()

    await page.getByRole('button', { name: 'Zoom in' }).click()
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await page.getByRole('button', { name: 'Zoom in' }).click()
    await expect(page.getByLabel('Current zoom')).toHaveText('130%')
    await page.waitForTimeout(600)
    await page.setViewportSize({ width: 390, height: 664 })
    await expect(page.getByRole('searchbox', { name: 'Filter this list…', exact: true })).toBeVisible()
    await page.locator('.note-card', { hasText: 'Responsive mobile canvas' }).tap()
    const canvas = page.getByRole('application', { name: /infinite canvas/i })
    await expect(canvas).toBeVisible()
    await expect(page.getByLabel('Current zoom')).toHaveText('100%')

    await page.getByLabel('Insert object').selectOption('sticky')
    await canvas.tap({ position: { x: 190, y: 180 } })
    await expect(page.locator('[data-spatial-object-id]')).toHaveCount(1)
    await expect(page.getByText('Saved on this device')).toBeVisible()
    await expectNoHorizontalOverflow(page)
  })

  test('keeps shared controls square and uses readable Apple shortcut names', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await signIn(page)

    const newNoteButton = page.getByRole('button', { name: /^new note$/i })
    const newNoteBox = await newNoteButton.boundingBox()
    expect(newNoteBox.width).toBe(44)
    expect(newNoteBox.height).toBe(44)
    const newNoteSizing = await newNoteButton.evaluate((button) => {
      const style = getComputedStyle(button)
      return {
        inlineSize: style.inlineSize,
        blockSize: style.blockSize,
        minInlineSize: style.minInlineSize,
        minBlockSize: style.minBlockSize,
        maxInlineSize: style.maxInlineSize,
        maxBlockSize: style.maxBlockSize,
      }
    })
    expect(new Set(Object.values(newNoteSizing))).toEqual(new Set(['44px']))

    await page.getByRole('button', { name: 'Grid view' }).tap()
    const gridNewNoteButton = page.getByRole('button', { name: /^new note$/i })
    const gridNewNoteBox = await gridNewNoteButton.boundingBox()
    expect(gridNewNoteBox.width).toBe(44)
    expect(gridNewNoteBox.height).toBe(44)
    await page.getByRole('button', { name: 'List view' }).tap()

    const settings = await openSettings(page)
    const tabs = settings.getByRole('navigation', { name: 'Settings sections' }).getByRole('button')
    for (const tab of await tabs.all()) {
      const label = (await tab.textContent()).trim()
      const clipped = await tab.locator('span').evaluate(
        (element) => element.scrollWidth > element.clientWidth + 1
      )
      expect(clipped, `${label} is visually shortened`).toBe(false)
    }
    await settings.getByRole('button', { name: /close settings/i }).tap()

    await page.getByRole('button', { name: /show navigation/i }).first().tap()
    await page.getByRole('dialog', { name: 'Navigation' })
      .getByRole('button', { name: /keyboard shortcuts/i })
      .tap()
    const shortcuts = page.getByRole('dialog', { name: /shortcuts/i })
    const newNoteShortcut = shortcuts.getByRole('button', {
      name: /change shortcut for new quick note/i,
    })
    await expect(newNoteShortcut).toContainText(/Command \+ N/i)
    await expect(shortcuts).not.toContainText(/[⌘⌥⇧]/)
  })

  test('keeps long settings usable through viewport and orientation changes', async ({ page }) => {
    const errors = collectErrors(page)
    await page.setViewportSize({ width: 320, height: 568 })
    await signIn(page)

    const dialog = await openSettings(page)
    await expect(dialog).toBeVisible()
    const pane = dialog.locator('[data-settings-pane]')

    const initial = await pane.evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
      overflowY: getComputedStyle(element).overflowY,
    }))
    expect(initial.overflowY).toBe('auto')
    expect(initial.scrollHeight).toBeGreaterThan(initial.clientHeight)

    await pane.evaluate((element) => element.scrollTo({ top: element.scrollHeight }))
    const scrolled = await pane.evaluate((element) => ({
      bottom: element.scrollTop + element.clientHeight,
      scrollHeight: element.scrollHeight,
    }))
    expect(scrolled.bottom).toBeGreaterThanOrEqual(scrolled.scrollHeight - 1)

    await dialog.getByRole('button', { name: /^account$/i }).tap()
    const workspaceName = pane.getByLabel(/workspace name/i)
    await workspaceName.focus()
    await page.setViewportSize({ width: 320, height: 360 })
    await workspaceName.scrollIntoViewIfNeeded()
    const [inputBox, paneBox] = await Promise.all([workspaceName.boundingBox(), pane.boundingBox()])
    expect(inputBox.y).toBeGreaterThanOrEqual(paneBox.y - 1)
    expect(inputBox.y + inputBox.height).toBeLessThanOrEqual(paneBox.y + paneBox.height + 1)
    await expect(workspaceName).toBeFocused()

    await page.setViewportSize({ width: 667, height: 375 })
    await expectNoHorizontalOverflow(page)
    expect(errors).toEqual([])
  })

  test('scrolls Help and Support through the shared dialog body', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await signIn(page)
    await page.getByRole('button', { name: /show navigation/i }).first().tap()
    await page.getByRole('dialog', { name: 'Navigation' })
      .getByRole('button', { name: /help.*support/i })
      .tap()

    const dialog = page.getByRole('dialog', { name: /help/i })
    const body = dialog.locator('[data-dialog-body]')
    const metrics = await body.evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
      overflowY: getComputedStyle(element).overflowY,
    }))
    expect(metrics.overflowY).toBe('auto')
    expect(metrics.scrollHeight).toBeGreaterThan(metrics.clientHeight)
    await body.evaluate((element) => element.scrollTo(0, element.scrollHeight))
    await expect
      .poll(() => body.evaluate((element) => element.scrollTop + element.clientHeight))
      .toBeGreaterThanOrEqual(metrics.scrollHeight - 1)
    await expect(dialog.getByText(/QuickNotes v/i)).toBeVisible()
  })

  test('supports fast touch editing without losing tools or writing space', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await signIn(page)
    await page.getByRole('button', { name: /new note/i }).first().tap()

    const title = page.getByLabel('Note title')
    const editor = page.locator('.ProseMirror').first()
    await expect(page.locator('.qn-top-chrome')).toBeHidden()
    await expect(page.locator('.qn-ribbon-note-bar:visible')).toHaveCount(1)
    await title.fill('WebKit mobile note')
    await editor.tap()
    await editor.pressSequentially('A quick note written on a phone.')

    await page.getByRole('button', { name: /more actions/i }).tap()
    const actions = page.getByRole('menu', { name: /more actions/i })
    const actionsBox = await actions.boundingBox()
    // The sheet fills the width and rests on the bottom edge.
    expect(actionsBox.x).toBe(0)
    expect(actionsBox.width).toBe(320)
    expect(Math.round(actionsBox.y + actionsBox.height)).toBe(568)
    expect(actionsBox.y).toBeGreaterThan(40)
    await page.keyboard.press('Escape')

    const toolbar = page.locator('.editor-toolbar')
    await expect(toolbar).toBeVisible()
    await expect(page.getByRole('button', { name: /hide formatting tools/i })).toBeVisible()
    const toolbarMetrics = await toolbar.evaluate((element) => ({
      height: element.getBoundingClientRect().height,
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      rows: new Set(
        [...element.querySelectorAll('button')].filter((button) => button.offsetParent !== null).map((button) =>
          Math.round(button.getBoundingClientRect().top)
        )
      ).size,
    }))
    expect(toolbarMetrics.height).toBeLessThanOrEqual(61)
    expect(toolbarMetrics.rows).toBe(1)
    expect(toolbarMetrics.scrollWidth).toBeGreaterThan(toolbarMetrics.clientWidth)

    const finalToolBox = await toolbar.evaluate((element) => {
      const finalTool = [...element.querySelectorAll('button')].filter((button) => button.offsetParent !== null).at(-1)
      finalTool.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      const box = finalTool.getBoundingClientRect()
      return { left: box.left, right: box.right }
    })
    expect(finalToolBox.left).toBeGreaterThanOrEqual(-1)
    expect(finalToolBox.right).toBeLessThanOrEqual(321)

    await page.getByRole('tab', { name: 'Home' }).tap()
    await page.getByRole('button', { name: 'Text Color' }).tap()
    const popover = page.getByRole('dialog', { name: 'Formatting options' })
    await expect(popover).toBeVisible()
    const popoverBox = await popover.boundingBox()
    expect(popoverBox.x).toBeGreaterThanOrEqual(7)
    expect(popoverBox.x + popoverBox.width).toBeLessThanOrEqual(313)
    expect(popoverBox.y + popoverBox.height).toBeLessThanOrEqual(561)

    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 320, height: 360 })
    await editor.tap()
    await editor.pressSequentially(' Still visible.')
    const editorViewport = editor.locator('xpath=../..')
    const editorBox = await editorViewport.boundingBox()
    expect(editorBox.height).toBeGreaterThanOrEqual(96)
    expect(editorBox.y + editorBox.height).toBeLessThanOrEqual(360)
    await expect(editor).toContainText('Still visible.')
    await expectNoHorizontalOverflow(page)
  })

  test('keeps touch actions, modal focus, and scroll locking accessible', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 })
    await signIn(page)

    const noteActions = page.getByRole('button', {
      name: /more actions for welcome to quicknotes/i,
    })
    await expect(noteActions).toBeVisible()
    await noteActions.tap()
    const menu = page.getByRole('menu', { name: 'Note actions' })
    await expect(menu).toBeVisible()
    const menuBox = await menu.boundingBox()
    expect(menuBox.x).toBeGreaterThanOrEqual(7)
    expect(menuBox.x + menuBox.width).toBeLessThanOrEqual(383)
    expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(657)

    await page.keyboard.press('Escape')
    const settingsTrigger = page.getByRole('button', { name: /show navigation/i }).first()
    await settingsTrigger.tap()
    await page.getByRole('button', { name: /^settings$/i }).first().tap()
    const dialog = page.getByRole('dialog', { name: 'Settings' })
    await expect(dialog).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).toBe('hidden')
    await expect(dialog).toContainText('Settings')
    await dialog.getByRole('button', { name: /close settings/i }).tap()
    await expect(dialog).toHaveCount(0)
    await expect(settingsTrigger).toBeFocused()
    await expect.poll(() => page.evaluate(() => document.body.style.overflow)).not.toBe('hidden')
  })

  test('keeps focused-workspace controls touch sized', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 })
    await signIn(page)
    await page.getByRole('button', { name: 'Create workspace' }).tap()
    const dialog = page.getByRole('dialog', { name: /new workspace/i })
    await dialog.getByRole('button', { name: /^Task List/i }).tap()
    await dialog.getByText('Daily priorities', { exact: true }).tap()
    await dialog.getByLabel('Note title').fill('Mobile touch targets')
    await dialog.getByRole('button', { name: /^Create / }).tap()
    await openCreatedNote(page, 'Mobile touch targets')

    const controls = await page.locator('.qn-type-todo button:visible').evaluateAll((buttons) =>
      buttons.map((button) => {
        const box = button.getBoundingClientRect()
        return {
          name: button.getAttribute('aria-label') || button.textContent?.trim(),
          width: box.width,
          height: box.height,
        }
      })
    )
    for (const control of controls) {
      expect(control.width, `${control.name} is too narrow for touch`).toBeGreaterThanOrEqual(44)
      expect(control.height, `${control.name} is too short for touch`).toBeGreaterThanOrEqual(44)
    }
  })

  test('preserves drafts through rotation and browser history navigation', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 })
    await signIn(page)
    await page.getByRole('button', { name: /new note/i }).first().tap()
    const editor = page.locator('.ProseMirror').first()
    await editor.tap()
    await editor.pressSequentially('Draft survives WebKit navigation')

    await page.setViewportSize({ width: 664, height: 390 })
    await expect(editor).toContainText('Draft survives WebKit navigation')
    await expect(page.locator('.editor-toolbar')).toBeVisible()
    const toolbarBox = await page.locator('.editor-toolbar').boundingBox()
    expect(toolbarBox.height).toBeLessThanOrEqual(60)

    await page.goBack()
    await expect(page.getByRole('searchbox', { name: 'Filter this list…', exact: true })).toBeVisible()
    await page.goForward()
    await expect(editor).toContainText('Draft survives WebKit navigation')
  })

  test('uses browser Back to dismiss temporary mobile surfaces first', async ({ page }) => {
    await signIn(page)

    await page.getByRole('button', { name: /show navigation/i }).first().tap()
    const navigation = page.getByRole('dialog', { name: 'Navigation' })
    await expect(navigation).toBeVisible()
    await page.goBack()
    await expect(navigation).toHaveCount(0)
    await expect(page.getByRole('searchbox', { name: 'Filter this list…', exact: true })).toBeVisible()

    await page.getByRole('button', { name: /show navigation/i }).first().tap()
    await page.getByRole('button', { name: /^settings$/i }).first().tap()
    const settings = page.getByRole('dialog', { name: 'Settings' })
    await expect(settings).toBeVisible()
    await page.goBack()
    await expect(settings).toHaveCount(0)
    await expect(page.getByRole('searchbox', { name: 'Filter this list…', exact: true })).toBeVisible()
  })

  test('declares modern viewport and safe-area behavior for standalone use', async ({ page }) => {
    await page.goto('./', { waitUntil: 'domcontentloaded' })
    const viewport = await page.locator('meta[name="viewport"]').getAttribute('content')
    expect(viewport).toContain('viewport-fit=cover')

    const support = await page.evaluate(() => ({
      dynamicViewport: CSS.supports('height', '100dvh'),
      safeArea: CSS.supports('padding-bottom', 'env(safe-area-inset-bottom)'),
      touch: matchMedia('(pointer: coarse)').matches,
    }))
    expect(support).toEqual({ dynamicViewport: true, safeArea: true, touch: true })
  })
})
