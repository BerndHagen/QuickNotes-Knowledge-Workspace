/**
 * An icon says little on its own, so every icon-only button explains itself on
 * hover. Buttons with their own `title` or tooltip keep it; for the others the
 * accessible name, which each of them must have anyway, is shown.
 */
const DERIVED = 'data-derived-title'

export function describeIconButton(target) {
  const button = target?.closest?.('button[aria-label]')
  if (!button || button.closest('[data-has-tooltip]')) return
  const derived = button.hasAttribute(DERIVED)
  if (button.title && !derived) return
  if (button.textContent.trim()) return
  const label = button.getAttribute('aria-label')
  if (button.title !== label) button.title = label
  if (!derived) button.setAttribute(DERIVED, '')
}

export function installControlTooltips(root = document) {
  const onPointerOver = (event) => describeIconButton(event.target)
  root.addEventListener('pointerover', onPointerOver, { passive: true })
  return () => root.removeEventListener('pointerover', onPointerOver)
}
