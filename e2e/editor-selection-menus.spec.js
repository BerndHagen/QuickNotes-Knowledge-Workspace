import { expect, test } from '@playwright/test'
import { signIn } from './helpers'

// The selection menus are judged with the real mouse and the browser's own
// hit testing: a menu that is painted but sits under the editable layer looks
// correct in a screenshot and still swallows every click.

const openWelcomeNote = async (page) => {
  await signIn(page)
  await page.getByRole('heading', { name: 'Welcome to QuickNotes' }).click()
  const editor = page.locator('.qn-editor-page .ProseMirror')
  await expect(editor).toBeVisible()
  return editor
}

const selectFirstWord = async (editor) => {
  const paragraph = editor.locator('p').first()
  await paragraph.dblclick({ position: { x: 12, y: 8 } })
  return paragraph
}

const formattingMenu = (page) =>
  page.locator('[data-editor-bubble-layer]').filter({ has: page.getByRole('button', { name: 'Bold', exact: true }) })

/** The control the browser would actually deliver a click to. */
const hitTarget = (locator) =>
  locator.evaluate((element) => {
    const box = element.getBoundingClientRect()
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
    return hit === element || element.contains(hit)
  })

const clickCentre = async (page, locator) => {
  const box = await locator.boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 })
  await page.mouse.down()
  await page.mouse.up()
}

test.describe('editor selection menus', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('formatting menu receives real clicks and stays open for the next command', async ({ page }) => {
    const editor = await openWelcomeNote(page)
    const paragraph = await selectFirstWord(editor)

    const bold = formattingMenu(page).getByRole('button', { name: 'Bold', exact: true })
    await expect(bold).toBeVisible()
    expect(await hitTarget(bold)).toBe(true)

    await clickCentre(page, bold)
    await expect(paragraph.locator('strong')).toHaveCount(1)
    await expect(paragraph.locator('strong')).toHaveText('This')

    // The selection survives, so a second command applies to the same word.
    const italic = formattingMenu(page).getByRole('button', { name: 'Italic', exact: true })
    await expect(italic).toBeVisible()
    await clickCentre(page, italic)
    await expect(paragraph.locator('strong em, em strong')).toHaveText('This')
  })

  test('formatting menu closes when focus leaves the editor', async ({ page }) => {
    const editor = await openWelcomeNote(page)
    await selectFirstWord(editor)
    const bold = formattingMenu(page).getByRole('button', { name: 'Bold', exact: true })
    await expect(bold).toBeVisible()

    await page.getByLabel('Note title').click()
    await expect(bold).toBeHidden()
  })

  test('formatting menu follows the selection under document zoom and scrolling', async ({ page }) => {
    const editor = await openWelcomeNote(page)
    await editor.locator('p').first().click()
    for (let step = 0; step < 5; step += 1) await page.keyboard.press('Control+=')
    await expect(page.getByRole('button', { name: /Reset zoom\. Current zoom/ }))
      .toHaveAccessibleName('Reset zoom. Current zoom 150%')

    const paragraph = editor.locator('p').nth(1)
    await paragraph.scrollIntoViewIfNeeded()
    await paragraph.dblclick({ position: { x: 20, y: 10 } })
    const bold = formattingMenu(page).getByRole('button', { name: 'Bold', exact: true })
    await expect(bold).toBeVisible()
    expect(await hitTarget(bold)).toBe(true)

    const selectionTop = await page.evaluate(() => window.getSelection().getRangeAt(0).getBoundingClientRect().top)
    const menuBox = await formattingMenu(page).locator('> div').boundingBox()
    // Placed directly above the selection, not displaced by the page zoom.
    expect(selectionTop - (menuBox.y + menuBox.height)).toBeGreaterThanOrEqual(0)
    expect(selectionTop - (menuBox.y + menuBox.height)).toBeLessThanOrEqual(24)
    // Menu chrome keeps its own size instead of scaling with the document.
    expect((await bold.boundingBox()).height).toBeLessThanOrEqual(32)

    // Scrolling the workbench moves the menu with the selection...
    const workbench = page.locator('[data-editor-canvas]')
    await workbench.evaluate((element) => { element.scrollTop += 60 })
    await expect.poll(async () => {
      const top = await page.evaluate(() => window.getSelection().getRangeAt(0).getBoundingClientRect().top)
      const box = await formattingMenu(page).locator('> div').boundingBox()
      return Math.round(top - (box.y + box.height))
    }).toBeLessThanOrEqual(24)

    // ...and steps aside once the selection leaves the visible page instead of
    // floating over the ribbon.
    await workbench.evaluate((element) => { element.scrollTop += 2000 })
    await expect(bold).toBeHidden()
  })

  test('table menu receives real clicks', async ({ page }) => {
    const editor = await openWelcomeNote(page)
    await editor.locator('p').first().click()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('/table')
    await page.keyboard.press('Enter')
    await expect(editor.locator('table')).toHaveCount(1)
    const rowsBefore = await editor.locator('table tr').count()

    const toolbar = page.getByRole('toolbar', { name: 'Table tools' })
    await expect(toolbar).toBeVisible()
    const rows = toolbar.getByRole('button', { name: 'Rows', exact: true })
    expect(await hitTarget(rows)).toBe(true)
    await clickCentre(page, rows)

    const insertBelow = page.getByRole('menuitem', { name: 'Add Row After' })
    await expect(insertBelow).toBeVisible()
    await clickCentre(page, insertBelow)
    await expect(editor.locator('table tr')).toHaveCount(rowsBefore + 1)
    await expect(toolbar).toBeVisible()
  })
})
