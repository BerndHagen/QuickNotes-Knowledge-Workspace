import { expect, test } from '@playwright/test'
import { signIn } from './helpers'

/**
 * Every control must answer the pointer, and controls of one kind must answer
 * in the same way. The rule is measured on the rendered application, so a new
 * button that forgets its hover state fails here without a test of its own.
 */
const WORKSPACES = [
  { type: /^Task List/i, template: 'Daily priorities', root: '.qn-type-todo' },
  { type: /^Project Board/i, template: 'Product launch', root: '.qn-type-project' },
  { type: /^Meeting Workspace/i, template: 'Team sync', root: '.qn-type-meeting' },
  { type: /^Daily Journal/i, root: '.qn-type-journal' },
  { type: /^Idea Board/i, root: '.qn-type-brainstorm' },
  { type: /^Shopping List/i, root: '.qn-type-shopping' },
  { type: /^Weekly Planner/i, template: 'Balanced week', root: '.qn-type-weekly' },
]

async function createWorkspace(page, { type, template }) {
  await page.getByRole('button', { name: 'Create workspace' }).click()
  const picker = page.getByRole('dialog', { name: /new workspace/i })
  await picker.locator('section[aria-label="Workspace types"]').getByRole('button', { name: type }).click()
  if (template) await picker.getByText(template, { exact: true }).click()
  await picker.getByRole('button', { name: /^Create / }).click()
  await expect(picker).toBeHidden()
}

/**
 * Buttons under `scope` whose appearance, or background if icon-only, ignores
 * the pointer. Chromium applies `:hover` to the buttons alone, so feedback
 * that really belongs to the surrounding row does not count as the button's.
 */
async function findSilentControls(page, scope) {
  await page.mouse.move(0, 0)
  const count = await page.locator(scope).evaluate((root) => {
    document.querySelectorAll('[data-audit]').forEach((node) => node.removeAttribute('data-audit'))
    const buttons = [...root.querySelectorAll('button')].filter((button) =>
      !button.matches(':disabled') && button.checkVisibility({ visibilityProperty: true }) &&
      !button.closest('[aria-hidden="true"]') && button.offsetWidth > 1)
    buttons.forEach((button, index) => {
      button.setAttribute('data-audit', index)
      button.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }))
    })
    return buttons.length
  })
  const read = () => page.evaluate(() => {
    const look = (element) => {
      const style = getComputedStyle(element)
      return ['color', 'backgroundColor', 'borderTopColor', 'boxShadow', 'opacity', 'filter', 'textDecorationLine']
        .map((name) => style[name]).join('|')
    }
    return [...document.querySelectorAll('[data-audit]')].map((node) => ({
      look: [node, ...node.querySelectorAll('*')].map(look).join('\n'),
      background: getComputedStyle(node).backgroundColor,
      icon: !node.textContent.trim() && Boolean(node.querySelector(':scope > svg')),
      selected: ['aria-selected', 'aria-checked', 'aria-current', 'aria-pressed']
        .some((name) => node.hasAttribute(name) && node.getAttribute(name) !== 'false'),
      name: node.getAttribute('aria-label') || node.textContent.trim().slice(0, 50),
      titled: Boolean(node.title || node.closest('[title], [data-has-tooltip]')),
      classes: String(node.className).slice(0, 160),
    }))
  })
  const rest = await read()
  const session = await page.context().newCDPSession(page)
  let hover
  try {
    await session.send('DOM.enable')
    await session.send('CSS.enable')
    const { root } = await session.send('DOM.getDocument', { depth: 0 })
    const { nodeIds } = await session.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '[data-audit]' })
    await Promise.all(nodeIds.map((nodeId) =>
      session.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: ['hover'] })))
    await page.waitForTimeout(80)
    hover = await read()
  } finally {
    await session.detach()
  }
  const silent = rest.flatMap((before, index) => {
    if (before.icon && !before.titled) return [`icon without tooltip: ${before.name} [${before.classes}]`]
    if (before.selected) return []
    if (before.look === hover[index].look) return [`no feedback: ${before.name} [${before.classes}]`]
    if (before.icon && before.background === hover[index].background) {
      return [`icon without hover surface: ${before.name} [${before.classes}]`]
    }
    return []
  })
  return { count, silent }
}

test.use({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } })

const SURFACES = [
  'Today', 'My Tasks', 'Trash', 'Archive', 'Workspaces', 'Find Duplicates', 'New smart view',
  'Create New Folder', 'Manage Tags', 'Settings', 'Keyboard shortcuts', 'Help & Support',
]

for (const surface of SURFACES) {
  test(`${surface} answers the pointer`, async ({ page }, testInfo) => {
    await signIn(page)
    await page.getByRole('navigation', { name: 'Workspace', exact: true })
      .getByRole('button', { name: new RegExp(`^${surface}`, 'i') }).first().click()
    const scope = surface === 'Today' ? 'section[aria-label="Today"]' : '[role="dialog"]'
    await expect(page.locator(scope).first()).toBeVisible()
    const { silent } = await findSilentControls(page, scope)
    await page.screenshot({ path: testInfo.outputPath('surface.png') })
    expect(silent).toEqual([])
  })
}

test('the document editor answers the pointer', async ({ page }, testInfo) => {
  await signIn(page)
  await page.locator('.note-card').first().click()
  await expect(page.locator('.ProseMirror').first()).toBeVisible()
  const { silent } = await findSilentControls(page, '#qn-main')
  await page.screenshot({ path: testInfo.outputPath('document.png') })
  expect(silent).toEqual([])
})

test('the navigation, note list and chrome answer the pointer', async ({ page }, testInfo) => {
  await signIn(page)
  const { count, silent } = await findSilentControls(page, 'body')
  await page.screenshot({ path: testInfo.outputPath('shell.png') })
  expect(count).toBeGreaterThan(20)
  expect(silent).toEqual([])
})

for (const workspace of WORKSPACES) {
  test(`${workspace.root} controls answer the pointer in every view`, async ({ page }, testInfo) => {
    await signIn(page)
    await createWorkspace(page, workspace)
    const root = page.locator(workspace.root)
    await expect(root).toBeVisible()
    const silent = []
    const tabs = root.locator('.qn-structured-tab')
    const views = Math.max(1, await tabs.count())
    for (let index = 0; index < views; index += 1) {
      if (await tabs.count()) await tabs.nth(index).click()
      const expand = root.getByRole('button', { name: /^Expand details/i })
      if (await expand.count()) await expand.first().click()
      const result = await findSilentControls(page, workspace.root)
      silent.push(...result.silent)
      await page.screenshot({ path: testInfo.outputPath(`view-${index}.png`) })
    }
    expect([...new Set(silent)]).toEqual([])
  })
}
