import { expect, test } from '@playwright/test'
import { collectErrors, signIn } from './helpers'

const TYPES = {
  task: [/^Task List/i, 'Daily priorities', '.qn-type-todo'],
  project: [/^Project Board/i, 'Product launch', '.qn-type-project'],
  meeting: [/^Meeting Workspace/i, 'Team sync', '.qn-type-meeting'],
  journal: [/^Daily Journal/i, 'Evening review', '.qn-type-journal'],
  idea: [/^Idea Board/i, 'Problem solving', '.qn-type-brainstorm'],
  shopping: [/^Shopping List/i, 'Weekly groceries', '.qn-type-shopping'],
  weekly: [/^Weekly Planner/i, 'Focused work week', '.qn-type-weekly'],
  paper: [/^Paper/i, 'Ruled paper', '.qn-spatial-toolbar'],
  document: [/^Document/i, 'Structured document', '.ProseMirror'],
}

async function create(page, key) {
  const [type, starter, root] = TYPES[key]
  await page.getByRole('button', { name: 'Create workspace' }).click()
  const picker = page.getByRole('dialog', { name: /new workspace/i })
  await picker.locator('section[aria-label="Workspace types"]').getByRole('button', { name: type }).click()
  await picker.getByText(starter, { exact: true }).click()
  await picker.getByRole('button', { name: /^Create / }).click()
  await expect(picker).toBeHidden()
  return page.locator(root).first()
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('a created workspace opens, and going back leads to the list', async ({ page }) => {
    const errors = collectErrors(page)
    await signIn(page)
    for (const key of Object.keys(TYPES)) {
      const root = await create(page, key)
      await expect(root, key).toBeVisible()
      // The step that closes the dialog happens a moment later.
      await page.waitForTimeout(400)
      await expect(root, key).toBeVisible()
      await page.goBack()
      await expect(root, key).toBeHidden()
      await expect(page.locator('.note-card').first()).toBeVisible()
      await expect(page.getByRole('dialog')).toHaveCount(0)
    }
    expect(errors).toEqual([])
  })

  test('Today opened from the navigation stays open', async ({ page }) => {
    await signIn(page)
    await page.getByRole('button', { name: /show navigation/i }).first().click()
    await page.getByRole('navigation', { name: 'Workspace', exact: true }).getByRole('button', { name: /^Today/ }).click()
    await page.waitForTimeout(600)
    await expect(page.locator('section[aria-label="Today"]')).toBeVisible()
    await page.goBack()
    await expect(page.locator('.note-card').first()).toBeVisible()
  })

  test('closing a dialog without creating anything stays where it was', async ({ page }) => {
    await signIn(page)
    await page.getByRole('button', { name: 'Create workspace' }).click()
    const picker = page.getByRole('dialog', { name: /new workspace/i })
    await picker.getByRole('button', { name: 'Cancel' }).click()
    await page.waitForTimeout(400)
    await expect(page.locator('.note-card').first()).toBeVisible()
    await page.getByRole('button', { name: 'Create workspace' }).click()
    await expect(picker).toBeVisible()
    await page.goBack()
    await expect(picker).toBeHidden()
    await expect(page.locator('.note-card').first()).toBeVisible()
  })

  test('card actions leave the text alone and fields do not make Safari zoom', async ({ page }, testInfo) => {
    await signIn(page)
    const overlap = await page.locator('.note-card').first().evaluate((card) => {
      const actions = card.parentElement.querySelector('.qn-card-actions')
      const box = actions.getBoundingClientRect()
      return [...card.querySelectorAll('h3, p, svg')].filter((node) => {
        const other = node.getBoundingClientRect()
        return other.right > box.left + 1 && other.left < box.right && other.bottom > box.top && other.top < box.bottom
      }).map((node) => node.textContent.slice(0, 30) || node.tagName)
    })
    expect(overlap).toEqual([])
    await page.screenshot({ path: testInfo.outputPath('cards.png') })
    for (const key of Object.keys(TYPES)) {
      const root = await create(page, key)
      await expect(root).toBeVisible()
      const small = await page.locator('input, textarea, select').evaluateAll((fields) => fields
        .filter((field) => field.checkVisibility() && !['checkbox', 'radio', 'range', 'color'].includes(field.type))
        .filter((field) => parseFloat(getComputedStyle(field).fontSize) < 16)
        .map((field) => field.getAttribute('aria-label') || field.placeholder || field.outerHTML.slice(0, 80)))
      expect(small, key).toEqual([])
      const squashed = await root.locator('input:visible, textarea:visible').evaluateAll((fields) => fields
        .filter((field) => !['checkbox', 'radio', 'range', 'color'].includes(field.type) && field.offsetHeight < 32)
        .map((field) => field.getAttribute('aria-label')))
      expect(squashed, key).toEqual([])
      await page.screenshot({ path: testInfo.outputPath(`${key}.png`) })
      await page.goBack()
      await expect(page.locator('.note-card').first()).toBeVisible()
    }
  })
})

test('a phone finds every command of a note in the sheet at the bottom', async ({ browser }, testInfo) => {
  const context = await browser.newContext({ baseURL: testInfo.project.use.baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  await signIn(page)
  await create(page, 'document')
  const more = page.getByRole('button', { name: 'More actions', exact: true })
  const menu = page.getByRole('menu', { name: /actions/i })
  const names = () => menu.getByRole('menuitem').evaluateAll((items) => items.map((item) => item.getAttribute('aria-label') || item.textContent.trim()))
  await more.tap()
  await expect(menu).toBeVisible()
  const box = await menu.boundingBox()
  expect(box.x).toBe(0)
  expect(Math.round(box.y + box.height)).toBe(844)
  // Nothing has to be scrolled into view first.
  expect(await menu.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeLessThanOrEqual(1)
  await page.screenshot({ path: testInfo.outputPath('sheet.png') })
  const found = await names()
  for (const panel of ['Insert', 'More']) {
    await menu.getByRole('menuitem', { name: panel, exact: true }).tap()
    await page.screenshot({ path: testInfo.outputPath(`${panel}.png`) })
    found.push(...await names())
    await menu.getByRole('menuitem', { name: `Back from ${panel}` }).tap()
  }
  for (const command of [
    'Copy content', 'Find & replace', 'Add to favorites', 'Pin note', 'Tags', 'Note details', 'Duplicate note', 'Save as template',
    'Move to folder', 'Attachments and recordings', 'Export', 'Import', 'Version history', 'Set reminder', 'Insert note link',
    'Insert image', 'Focus mode', 'Voice input', 'Archive note', 'Move to trash',
  ]) expect(found).toContain(command)
  await menu.getByRole('menuitem', { name: 'Add to favorites' }).tap()
  await expect(menu).toHaveCount(0)
  await more.tap()
  await expect(menu.getByRole('menuitem', { name: 'Remove from favorites' })).toBeVisible()
  await page.touchscreen.tap(190, 120)
  await expect(menu).toHaveCount(0)
  await context.close()
})

test.describe('on a laptop', () => {
  test.use({ viewport: { width: 1366, height: 768 } })

  test('every week of a planner and every day of a journal keeps its own entries', async ({ page }, testInfo) => {
    const errors = collectErrors(page)
    await signIn(page)
    const weekly = await create(page, 'weekly')
    const week = weekly.locator('.qn-weekly-date')
    const thisWeek = await week.innerText()
    const add = async (block, text) => {
      const field = weekly.getByRole('textbox', { name: `New monday ${block} task`, exact: true })
      await field.fill(text)
      await field.press('Enter')
    }
    await weekly.getByRole('button', { name: /^Plan Monday/ }).click()
    await add('morning', 'This week')
    await add('evening', 'Close the week')
    await page.screenshot({ path: testInfo.outputPath('planner.png') })
    await weekly.getByRole('button', { name: 'Next week' }).click()
    await expect(week).not.toHaveText(thisWeek)
    await expect(weekly.getByText('This week', { exact: true })).toHaveCount(0)
    await expect(weekly.getByText('0/0 tasks')).toBeVisible()
    await add('afternoon', 'Next week only')

    // Undo belongs to the week it came from, wherever one has turned since.
    await weekly.getByRole('button', { name: 'Delete Next week only' }).click()
    await weekly.getByRole('button', { name: 'Previous week' }).click()
    await expect(weekly.getByText('This week', { exact: true })).toBeVisible()
    await page.locator('.qn-undo-action').click()
    await expect(weekly.getByText('Next week only')).toHaveCount(0)
    await weekly.getByRole('button', { name: 'Next week' }).click()
    await expect(weekly.getByText('Next week only')).toBeVisible()

    const journal = await create(page, 'journal')
    const lesson = journal.getByPlaceholder('What did you learn today?')
    await lesson.fill('Learned today')
    await journal.getByRole('button', { name: 'Previous journal day' }).click()
    await expect(lesson).toHaveValue('')
    await lesson.fill('Learned yesterday')
    await journal.getByRole('button', { name: 'Today', exact: true }).click()
    await expect(lesson).toHaveValue('Learned today')

    // All of it is still there after the application has been started again.
    await page.waitForTimeout(1500)
    await page.reload()
    await page.locator('.note-card', { hasText: 'Evening' }).first().click()
    await expect(lesson).toHaveValue('Learned today')
    await journal.getByRole('button', { name: 'Previous journal day' }).click()
    await expect(lesson).toHaveValue('Learned yesterday')

    // My Tasks knows every week and opens the right one.
    await page.getByRole('button', { name: /^My Tasks/ }).click()
    const tasks = page.getByRole('dialog', { name: /tasks/i })
    await expect(tasks.getByText('This week', { exact: true })).toBeVisible()
    await tasks.getByText('Next week only', { exact: true }).click()
    await expect(tasks).toHaveCount(0)
    await expect(week).not.toHaveText(thisWeek)
    await expect(weekly.getByText('Next week only')).toBeVisible()
    expect(errors).toEqual([])
  })

  test('everything deleted in a workspace can be brought back in place', async ({ page }) => {
    const errors = collectErrors(page)
    await signIn(page)
    const undo = page.getByRole('button', { name: 'Undo', exact: true }).and(page.locator('.qn-undo-action'))
    const check = async (row, remove, { keyboard = false } = {}) => {
      await expect(row).toBeVisible()
      await remove()
      await expect(row).toHaveCount(0)
      await expect(undo).toHaveCount(1)
      if (keyboard) {
        await page.evaluate(() => document.activeElement?.blur())
        await page.keyboard.press('Control+z')
      } else await undo.click()
      await expect(row).toHaveCount(1)
      await expect(undo).toHaveCount(0)
    }

    const tasks = await create(page, 'task')
    const removeTask = (name) => async () => {
      await tasks.getByRole('button', { name: `More actions for ${name}` }).click()
      await page.getByRole('menuitem', { name: /delete/i }).click()
    }
    const middle = 'Handle one meaningful follow-up'
    const row = tasks.locator('.qn-task-main').getByText(middle, { exact: true })
    await check(row, removeTask(middle))
    await check(row, removeTask(middle), { keyboard: true })

    const meeting = await create(page, 'meeting')
    const topics = meeting.getByRole('button', { name: /^Delete / })
    await expect(topics).toHaveCount(3)
    const before = await topics.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')))
    await topics.nth(1).click()
    await expect(topics).toHaveCount(before.length - 1)
    await undo.click()
    await expect.poll(() => topics.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')))).toEqual(before)

    const project = await create(page, 'project')
    await project.getByRole('tab', { name: /^Milestones/ }).click()
    const milestone = project.getByRole('button', { name: /^Delete / }).first()
    const name = await milestone.getAttribute('aria-label')
    await check(project.getByRole('button', { name, exact: true }), () => milestone.click())

    const weekly = await create(page, 'weekly')
    await weekly.getByRole('textbox', { name: 'New monday morning task', exact: true }).fill('Order paper')
    await weekly.getByRole('textbox', { name: 'New monday morning task', exact: true }).press('Enter')
    const task = weekly.getByRole('button', { name: 'Delete Order paper' })
    await check(task, () => task.click(), { keyboard: true })

    // What was offered in one note must never land in another.
    await task.click()
    await expect(undo).toHaveCount(1)
    await page.locator('.note-card').first().click()
    await expect(undo).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('the planner leaves room to type', async ({ page }) => {
    await signIn(page)
    const weekly = await create(page, 'weekly')
    for (const width of [1100, 1366, 1920]) {
      await page.setViewportSize({ width, height: 800 })
      for (const label of ['New monday event', 'New monday morning task', 'New monday evening task']) {
        await expect.poll(async () => (await weekly.getByRole('textbox', { name: label, exact: true }).boundingBox()).width).toBeGreaterThan(180)
      }
    }
  })

  test('no tool or tab is cut off without a sign', async ({ page }, testInfo) => {
    await signIn(page)
    const toolbar = await create(page, 'paper')
    const right = await toolbar.evaluate((node) => {
      const frame = node.getBoundingClientRect()
      return [...node.querySelectorAll('button, select')].filter((tool) => tool.checkVisibility() && tool.getBoundingClientRect().right > frame.right + 1).length
    })
    expect(right).toBe(0)
    await page.screenshot({ path: testInfo.outputPath('paper.png') })

    const meeting = await create(page, 'meeting')
    const decisions = meeting.getByRole('tab', { name: /^Decisions/ })
    const strip = meeting.locator('.qn-scroll-strip')
    const inSight = () => decisions.evaluate((tab) => {
      const frame = tab.closest('.qn-scroll-strip').getBoundingClientRect()
      return tab.getBoundingClientRect().right <= frame.right + 1
    })
    expect(await inSight()).toBe(false)
    await page.screenshot({ path: testInfo.outputPath('meeting.png') })
    await strip.locator('[data-side="after"]').click()
    await expect.poll(inSight).toBe(true)
    await strip.locator('[data-side="before"]').click()
    await meeting.getByRole('tab', { name: /^Details/ }).press('End')
    await expect(decisions).toBeFocused()
    await expect.poll(inSight).toBe(true)
  })
})
