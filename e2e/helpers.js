import { expect } from '@playwright/test'

/**
 * Credentials for the cloud sign-in path, supplied by the environment.
 *
 * Never commit a working account here. Without `QN_EMAIL`/`QN_PASSWORD` the
 * suite runs against the local workspace, which covers every test that does
 * not exercise sync or sharing.
 */
export const CREDENTIALS = {
  email: process.env.QN_EMAIL || '',
  password: process.env.QN_PASSWORD || '',
}

export const VIEWPORTS = [
  { name: '320-mobile-s', width: 320, height: 568 },
  { name: '360-mobile', width: 360, height: 640 },
  { name: '375-mobile', width: 375, height: 667 },
  { name: '390-mobile-l', width: 390, height: 844 },
  { name: '412-android', width: 412, height: 915 },
  { name: '667-phone-landscape', width: 667, height: 375 },
  { name: '768-tablet-portrait', width: 768, height: 1024 },
  { name: '1024-laptop', width: 1024, height: 768 },
  { name: '1280-desktop', width: 1280, height: 800 },
  { name: '1440-desktop-l', width: 1440, height: 900 },
  { name: '1920-desktop-xl', width: 1920, height: 1080 },
]

const resetKeyboardStart = (page) =>
  page.evaluate(() => {
    document.body.tabIndex = -1
    document.body.focus()
    document.body.removeAttribute('tabindex')
  })

/**
 * Opens a workspace and waits for the shell.
 *
 * Uses the cloud account when `QN_EMAIL`/`QN_PASSWORD` are supplied, and the
 * local workspace otherwise — so the suite runs against a Supabase-configured
 * build without needing an account.
 */
export async function signIn(page, entryUrl = './') {
  await page.goto(entryUrl, { waitUntil: 'domcontentloaded' })

  if (CREDENTIALS.email && CREDENTIALS.password) {
    await page.getByLabel(/email/i).first().fill(CREDENTIALS.email)
    await page.locator('input[type="password"]').first().fill(CREDENTIALS.password)
    await page.locator('button[type="submit"]').first().click()
    await expect(page.locator('#qn-main')).toBeVisible({ timeout: 30_000 })
    await resetKeyboardStart(page)
    return
  }

  // On a cloud-capable build the local workspace is one step behind the
  // sign-in form; without a backend the entry button is shown directly.
  const enterLocal = page.getByRole('button', { name: /use a private local workspace/i })
  const localWorkspace = page.getByRole('button', {
    name: /(?:create|continue to my) local workspace/i,
  })
  const workspace = page.locator('#qn-main')

  await expect(enterLocal.or(localWorkspace).or(workspace)).toBeVisible({ timeout: 30_000 })
  if (await workspace.isVisible().catch(() => false)) {
    await resetKeyboardStart(page)
    return
  }
  if (await enterLocal.isVisible().catch(() => false)) await enterLocal.click()

  await expect(localWorkspace.or(workspace)).toBeVisible({ timeout: 30_000 })
  if (!(await workspace.isVisible().catch(() => false))) await localWorkspace.click()

  await expect(workspace).toBeVisible({ timeout: 30_000 })
  await resetKeyboardStart(page)
}

/** Collects console errors and page exceptions for assertion at test end. */
export function collectErrors(page) {
  const errors = []
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    const text = msg.text()
    // Vite's dev client and the browser's own resource warnings are not
    // application errors.
    if (text.includes('[vite]') || text.includes('Download the React DevTools')) return
    errors.push(text)
  })
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))
  return errors
}

/** Fails if the document scrolls sideways at the current viewport. */
export async function expectNoHorizontalOverflow(page) {
  const inspectOverflow = () => page.evaluate(() => {
    const doc = document.documentElement
    const offenders = [...document.querySelectorAll('body *')]
      .flatMap((element) => {
        const style = getComputedStyle(element)
        const box = element.getBoundingClientRect()
        if (
          style.display === 'none' || style.visibility === 'hidden' ||
          box.width < 1 || box.height < 1 || box.right <= doc.clientWidth + 1
        ) return []
        return [{
          tag: element.tagName.toLowerCase(),
          className: typeof element.className === 'string' ? element.className.slice(0, 120) : '',
          left: Math.round(box.left),
          right: Math.round(box.right),
          width: Math.round(box.width),
        }]
      })
      .sort((left, right) => right.right - left.right)
      .slice(0, 8)
    return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth, offenders }
  })
  let overflow = await inspectOverflow()
  try {
    // WebKit can report the previous media-query layout for one frame after an
    // orientation-sized viewport transition. Assert the settled page geometry,
    // while still failing persistent overflow with useful element diagnostics.
    await expect.poll(async () => {
      overflow = await inspectOverflow()
      return overflow.scrollWidth - overflow.clientWidth
    }).toBeLessThanOrEqual(1)
  } catch (error) {
    throw new Error(
      `page scrolls horizontally (${overflow.scrollWidth}px content in ${overflow.clientWidth}px viewport); ` +
      `right-edge elements: ${JSON.stringify(overflow.offenders)}`,
      { cause: error }
    )
  }
}

/**
 * Sends a real Chromium touch stream rather than a mouse drag. Playwright's
 * generic `touchscreen` API only exposes taps, so drag-capable touch workflows
 * use the browser protocol to exercise the same PointerEvent path as a phone.
 */
export async function dragTouch(page, start, end, {
  steps = 10,
  id = 1,
  holdMs = 0,
  stepDelayMs = 0,
  beforeRelease,
} = {}) {
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  const point = (x, y) => ({ x, y, radiusX: 5, radiusY: 5, force: 0.5, id })
  try {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [point(start.x, start.y)],
    })
    if (holdMs > 0) await new Promise((resolve) => setTimeout(resolve, holdMs))
    for (let index = 1; index <= steps; index += 1) {
      const progress = index / steps
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [point(
          start.x + (end.x - start.x) * progress,
          start.y + (end.y - start.y) * progress
        )],
      })
      if (stepDelayMs > 0) await new Promise((resolve) => setTimeout(resolve, stepDelayMs))
    }
    if (beforeRelease) await beforeRelease()
  } finally {
    try {
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } finally {
      await session.detach()
    }
  }
}

/** Sends a genuine two-contact pinch stream through Chromium's input stack. */
export async function pinchTouch(page, firstStart, secondStart, firstEnd, secondEnd, { steps = 10 } = {}) {
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })
  const point = (position, id) => ({
    x: position.x,
    y: position.y,
    radiusX: 5,
    radiusY: 5,
    force: 0.5,
    id,
  })
  try {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [point(firstStart, 1)],
    })
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [point(firstStart, 1), point(secondStart, 2)],
    })
    for (let index = 1; index <= steps; index += 1) {
      const progress = index / steps
      const interpolate = (start, end) => ({
        x: start.x + (end.x - start.x) * progress,
        y: start.y + (end.y - start.y) * progress,
      })
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [
          point(interpolate(firstStart, firstEnd), 1),
          point(interpolate(secondStart, secondEnd), 2),
        ],
      })
    }
  } finally {
    try {
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    } finally {
      await session.detach()
    }
  }
}

/** Creates a note through the UI and returns its title. */
export async function createNote(page, title) {
  await page.getByRole('button', { name: /new note/i }).first().click()
  const titleInput = page.getByLabel('Note title')
  await expect(titleInput).toBeVisible()
  await titleInput.fill(title)
  await titleInput.blur()
  return title
}

/**
 * Continues in a note that was created a moment ago. A phone shows one pane at
 * a time and must have opened the note by itself; beside a list it is selected.
 */
export async function openCreatedNote(page, title) {
  const card = page.locator('.note-card', { hasText: title })
  if (page.viewportSize().width >= 768) {
    await card.click()
    return
  }
  await expect(page.getByRole('dialog', { name: /new workspace/i })).toBeHidden()
  await expect(card).toBeHidden()
}
