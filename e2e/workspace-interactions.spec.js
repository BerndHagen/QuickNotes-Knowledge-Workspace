import { expect, test } from '@playwright/test'
import { collectErrors, expectNoHorizontalOverflow, signIn } from './helpers'

test('uses consistent plus controls, previews and clipboard actions in both themes', async ({ page, context }, testInfo) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.setViewportSize({ width: 1440, height: 900 })
  const errors = collectErrors(page)
  await signIn(page)
  await page.getByRole('button', { name: 'Create workspace' }).click()
  const picker = page.getByRole('dialog', { name: /new workspace/i })
  await picker.locator('section[aria-label="Workspace types"]').getByRole('button', { name: /^Project Board/i }).click()
  await picker.getByText('Product launch', { exact: true }).click()
  await picker.getByLabel('Note title').fill('Clipboard and preview project')
  await picker.getByRole('button', { name: /^Create / }).click()
  const project = page.locator('.qn-type-project')
  await project.getByRole('tab', { name: /^Board/i }).click()
  const task = project.locator('.qn-project-task-card').first()
  const title = await task.locator('h3').innerText()
  const description = 'Fix the <button> layout.\nKeep the task description intact.'
  await task.getByRole('button', { name: `Actions for ${title}` }).click()
  await page.getByRole('menuitem', { name: /^Edit/i }).click()
  const details = page.getByRole('dialog')
  await details.getByLabel('Description', { exact: true }).fill(description)
  await details.getByRole('button', { name: /^Save/i }).click()
  await task.getByRole('button', { name: `Actions for ${title}` }).click()
  await page.getByRole('menuitem', { name: 'Copy title and description' }).click()
  const readClipboard = () => page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, '\n'))
  await expect.poll(readClipboard).toBe(`${title}\n\n${description}`)
  await expect(page.locator('.qn-workspace-actions')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Copy content', exact: true })).toHaveCount(0)
  await project.locator('.qn-structured-summary').click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Copy content', exact: true }).click()
  await expect.poll(readClipboard).toContain(description)
  await expect(page.locator('.qn-note-count').locator('..')).toHaveText(/All notes \(\d+\)/i)
  const countStyle = await page.locator('.qn-note-count').evaluate((element) => {
    const child = getComputedStyle(element)
    const parent = getComputedStyle(element.parentElement)
    return ['fontFamily', 'fontSize', 'fontWeight', 'color'].every((property) => child[property] === parent[property])
  })
  expect(countStyle).toBe(true)

  for (const dark of [false, true]) {
    await page.evaluate((value) => document.documentElement.classList.toggle('dark', value), dark)
    const add = project.getByRole('button', { name: 'Add task to Backlog' })
    await add.hover()
    const styles = await page.locator('button:not(.qn-nav-surface *):has(> svg.lucide-plus):visible').evaluateAll((buttons) => buttons.map((button) => {
      const style = getComputedStyle(button)
      const reference = document.createElement('span')
      reference.style.border = '1px solid var(--qn-border-subtle)'
      reference.style.color = 'var(--qn-text)'
      button.parentElement.append(reference)
      const expected = getComputedStyle(reference)
      const result = {
        borders: ['Top', 'Right', 'Bottom', 'Left'].map((side) => style[`border${side}Width`]),
        colorMatches: style.color === expected.color,
        borderMatches: style.borderTopColor === expected.borderTopColor,
        shadow: style.boxShadow,
      }
      reference.remove()
      return result
    }))
    expect(styles.length).toBeGreaterThan(3)
    for (const style of styles) expect(style).toEqual({ borders: ['1px', '1px', '1px', '1px'], colorMatches: true, borderMatches: true, shadow: 'none' })
    // Every icon control on the rail is one kind: the section adds and the tag
    // settings rest without a surface and share the same one on hover.
    const rail = page.getByRole('navigation', { name: 'Workspace', exact: true })
    const railIcons = ['New smart view', 'Create New Folder', 'Manage Tags']
      .map((name) => rail.getByRole('button', { name, exact: true }))
    const surfaces = new Set()
    for (const icon of railIcons) {
      await icon.scrollIntoViewIfNeeded()
      await page.mouse.move(0, 0)
      await expect(icon).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      await expect(icon).toHaveCSS('border-width', '0px')
      await icon.hover()
      await expect(icon).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      await icon.evaluate((node) => Promise.all(node.getAnimations().map((animation) => animation.finished)))
      surfaces.add(await icon.evaluate((node) => getComputedStyle(node).backgroundColor))
    }
    expect(surfaces.size).toBe(1)
    await project.getByRole('tab', { name: /^Board/i }).focus()
    await expect(project).toHaveCSS('outline-width', '1px')
    await page.locator('.note-card', { hasText: 'Clipboard and preview project' }).hover()
    const preview = page.getByRole('tooltip')
    await expect(preview).toContainText('3 tasks')
    await expect(preview).not.toContainText('No content')
    await expect(preview.locator('.lucide-eye')).toHaveCount(0)
    await expectNoHorizontalOverflow(page)
    await page.screenshot({ path: testInfo.outputPath(dark ? 'project-dark.png' : 'project-light.png') })
    await page.keyboard.press('Escape')
  }
  await page.setViewportSize({ width: 390, height: 844 })
  if (!await project.isVisible()) await page.locator('.note-card', { hasText: 'Clipboard and preview project' }).click()
  await page.getByRole('button', { name: 'More actions', exact: true }).click()
  await page.getByRole('menuitem', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Copy content', exact: true }).click()
  await expect.poll(readClipboard).toContain(description)
  await expectNoHorizontalOverflow(page)
  expect(errors).toEqual([])
})
