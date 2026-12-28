import { expect, test } from '@playwright/test'
import { collectErrors, signIn } from './helpers'

test.use({ viewport: { width: 1440, height: 900 } })

const today = (page) => page.locator('section[aria-label="Today"]')
const openToday = async (page) => {
  await page.getByRole('navigation', { name: 'Workspace', exact: true }).getByRole('button', { name: /^Today/ }).click()
  await expect(today(page)).toBeVisible()
  await expect(page.locator('#qn-sidebar [aria-current="page"]')).toHaveText(/^Today/)
}

async function createFromTemplate(page, type, template) {
  await page.getByRole('button', { name: 'Create workspace' }).click()
  const picker = page.getByRole('dialog', { name: /new workspace/i })
  await picker.locator('section[aria-label="Workspace types"]').getByRole('button', { name: type }).click()
  await picker.getByText(template, { exact: true }).click()
  await picker.getByRole('button', { name: /^Create / }).click()
  await expect(picker).toBeHidden()
}

test('every item on Today opens its note, and so does every other way out', async ({ page }) => {
  const errors = collectErrors(page)
  await signIn(page)
  await createFromTemplate(page, /^Task List/i, 'Daily priorities')
  const list = page.locator('.qn-type-todo')
  const dueDate = await page.evaluate(() => {
    const now = new Date()
    return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-')
  })
  await list.getByLabel('Due date for Complete the most important outcome').fill(dueDate)

  await openToday(page)
  await today(page).getByRole('button', { name: /^Welcome to QuickNotes/ }).click()
  await expect(today(page)).toBeHidden()
  await expect(page.getByLabel('Note title')).toHaveValue('Welcome to QuickNotes')

  await openToday(page)
  const due = today(page).getByRole('button', { name: /^Complete the most important outcome.*High/ })
  await expect(due).toBeVisible()
  await due.click()
  await expect(today(page)).toBeHidden()
  await expect(list).toBeVisible()

  await openToday(page)
  await page.getByRole('button', { name: /^My Tasks/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Handle one meaningful follow-up/ }).click()
  await expect(today(page)).toBeHidden()
  await expect(list).toBeVisible()

  // Completing a task here says so instead of silently removing the row.
  await openToday(page)
  await today(page).getByRole('button', { name: 'Complete Complete the most important outcome' }).click()
  await expect(page.getByText('Completed: Complete the most important outcome')).toBeVisible()
  expect(errors).toEqual([])
})

test('a note preview shows on hover and gets out of the way once the note is opened', async ({ page }) => {
  await signIn(page)
  const card = page.locator('.note-card').first()
  const preview = page.getByRole('tooltip').filter({ hasText: 'Welcome to QuickNotes' })
  await card.hover()
  await expect(preview).toBeVisible()
  await card.click()
  await expect(preview).toBeHidden()
  await page.waitForTimeout(800)
  await expect(preview).toBeHidden()
  await page.mouse.move(900, 500)
  await card.hover()
  await expect(preview).toBeVisible()
})

test('priorities are told apart by word, shape and hue in both themes', async ({ page }, testInfo) => {
  await signIn(page)
  await createFromTemplate(page, /^Task List/i, 'Daily priorities')
  const list = page.locator('.qn-type-todo')
  await list.getByLabel('New task').fill('No priority yet')
  await list.getByRole('button', { name: 'Add task' }).click()
  const controls = list.locator('.qn-priority-control')
  await expect(controls).toHaveText(['High', 'Medium', 'Low', 'None'])
  for (const dark of [false, true]) {
    await page.evaluate((value) => document.documentElement.classList.toggle('dark', value), dark)
    await page.waitForTimeout(250)
    const measured = await controls.evaluateAll((nodes) => {
      const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      const rgb = (...layers) => {
        canvas.clearRect(0, 0, 1, 1)
        for (const color of layers) { canvas.fillStyle = color; canvas.fillRect(0, 0, 1, 1) }
        return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3)
      }
      const luminance = (color) => color.map((v) => v / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
      const surface = getComputedStyle(document.documentElement).getPropertyValue('--qn-surface-raised')
      return nodes.map((node) => {
        const text = rgb(getComputedStyle(node.querySelector('.qn-priority')).color)
        const [a, b] = [luminance(text), luminance(rgb(surface, getComputedStyle(node).backgroundColor))].sort((x, y) => y - x)
        return { text, contrast: (a + 0.05) / (b + 0.05) }
      })
    })
    for (const { contrast } of measured) expect(contrast).toBeGreaterThanOrEqual(4.5)
    for (let i = 0; i < measured.length; i += 1) {
      for (let j = i + 1; j < measured.length; j += 1) {
        const distance = Math.hypot(...measured[i].text.map((v, k) => v - measured[j].text[k]))
        expect(distance).toBeGreaterThan(50)
      }
    }
    await page.screenshot({ path: testInfo.outputPath(dark ? 'priority-dark.png' : 'priority-light.png') })
  }
  await controls.nth(3).click()
  await page.screenshot({ path: testInfo.outputPath('priority-menu.png') })
  await page.getByRole('menuitem', { name: 'Low' }).click()
  await expect(controls).toHaveText(['High', 'Medium', 'Low', 'Low'])
})

test('a click where the pointer promises one always does something', async ({ page }, testInfo) => {
  await signIn(page)
  await createFromTemplate(page, /^Task List/i, 'Daily priorities')
  const list = page.locator('.qn-type-todo')
  await list.getByText('Handle one meaningful follow-up', { exact: true }).click()
  await expect(list.getByLabel('Notes for Handle one meaningful follow-up')).toBeVisible()
  await list.getByText('Handle one meaningful follow-up', { exact: true }).dblclick()
  await expect(list.getByLabel('Edit Handle one meaningful follow-up')).toBeFocused()

  await createFromTemplate(page, /^Project Board/i, 'Product launch')
  const project = page.locator('.qn-type-project')
  await project.getByRole('tab', { name: /^Board/ }).click()
  await expect(project.locator('.qn-project-task-meta .qn-priority')).toHaveText(['High', 'Medium', 'High'])
  await page.screenshot({ path: testInfo.outputPath('board.png') })
  await project.getByRole('heading', { name: 'Define launch goal and audience' }).click()
  await expect(page.getByRole('dialog', { name: 'Edit task' })).toBeVisible()
  await page.keyboard.press('Escape')

  // An action that needs text is disabled until there is some.
  await project.getByRole('tab', { name: /^Milestones/ }).click()
  await project.getByRole('button', { name: 'Add milestone' }).click()
  const add = project.getByRole('button', { name: 'Add Milestone', exact: true })
  await expect(add).toBeDisabled()
  await project.getByLabel('Milestone name').fill('Beta')
  await expect(add).toBeEnabled()
})
