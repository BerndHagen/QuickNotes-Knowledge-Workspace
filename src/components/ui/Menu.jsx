import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useEscapeKey, getFocusable } from './useFocusTrap'

const VIEWPORT_PADDING = 8

export function getVisibleViewport() {
  const visual = window.visualViewport
  if (visual) {
    // Some iOS/WebKit builds briefly report a visual viewport a few CSS
    // pixels wider than the layout viewport after the software keyboard or
    // orientation changes. Clamp to both coordinate systems so a fixed
    // popover can never be positioned beyond the document's right edge.
    const layoutWidth = Math.min(document.documentElement.clientWidth, window.innerWidth)
    const layoutHeight = Math.min(document.documentElement.clientHeight, window.innerHeight)
    const left = Math.max(0, visual.offsetLeft)
    const top = Math.max(0, visual.offsetTop)
    const right = Math.min(visual.offsetLeft + visual.width, layoutWidth)
    const bottom = Math.min(visual.offsetTop + visual.height, layoutHeight)
    return {
      left,
      top,
      right,
      bottom,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
    }
  }

  const width = document.documentElement.clientWidth
  const height = document.documentElement.clientHeight
  return { left: 0, top: 0, right: width, bottom: height, width, height }
}

/**
 * Positions a floating panel against an anchor rect and keeps it inside
 * the viewport.
 *
 * The position is recomputed on scroll, resize and zoom rather than read
 * once during render, so a panel cannot drift away from its anchor or be
 * clipped off the edge of a narrow screen.
 */
export function useAnchoredPosition({ anchorRef, open, placement = 'bottom-start', offset = 6, point }) {
  const floatingRef = useRef(null)
  const [style, setStyle] = useState({ visibility: 'hidden', left: 0, top: 0 })

  const compute = useCallback(() => {
    const floating = floatingRef.current
    if (!floating) return

    const viewport = getVisibleViewport()
    const rect = point
      ? { top: point.y, bottom: point.y, left: point.x, right: point.x, width: 0, height: 0 }
      : anchorRef?.current?.getBoundingClientRect()
    if (!rect) return

    // Measure without constraints first, then clamp.
    const fw = floating.offsetWidth
    const fh = floating.scrollHeight
    const constrainedWidth = Math.min(fw, viewport.width - VIEWPORT_PADDING * 2)

    const spaceBelow = viewport.bottom - rect.bottom - offset - VIEWPORT_PADDING
    const spaceAbove = rect.top - viewport.top - offset - VIEWPORT_PADDING
    const preferTop = placement.startsWith('top')
    const openUp = preferTop ? spaceAbove >= Math.min(fh, 200) : fh > spaceBelow && spaceAbove > spaceBelow

    const availableHeight = Math.max(0, openUp ? spaceAbove : spaceBelow)
    const maxHeight = Math.min(
      Math.max(80, availableHeight),
      Math.max(80, viewport.height - VIEWPORT_PADDING * 2)
    )
    const top = openUp
      ? Math.max(viewport.top + VIEWPORT_PADDING, rect.top - offset - Math.min(fh, maxHeight))
      : Math.min(
          rect.bottom + offset,
          viewport.bottom - VIEWPORT_PADDING - Math.min(fh, maxHeight)
        )

    const alignEnd = placement.endsWith('end')
    let left = alignEnd ? rect.right - constrainedWidth : rect.left
    left = Math.min(left, viewport.right - constrainedWidth - VIEWPORT_PADDING)
    left = Math.max(viewport.left + VIEWPORT_PADDING, left)

    setStyle({
      position: 'fixed',
      left,
      top,
      maxHeight,
      width: constrainedWidth,
      maxWidth: viewport.width - VIEWPORT_PADDING * 2,
      visibility: 'visible',
    })
  }, [anchorRef, offset, placement, point])

  useLayoutEffect(() => {
    if (!open) {
      setStyle((s) => ({ ...s, visibility: 'hidden' }))
      return
    }
    compute()
  }, [open, compute])

  useEffect(() => {
    if (!open) return
    const handler = () => compute()
    window.addEventListener('resize', handler)
    // `true` → capture, so scrolling any ancestor repositions the panel.
    window.addEventListener('scroll', handler, true)
    window.visualViewport?.addEventListener('resize', handler)
    window.visualViewport?.addEventListener('scroll', handler)
    return () => {
      window.removeEventListener('resize', handler)
      window.removeEventListener('scroll', handler, true)
      window.visualViewport?.removeEventListener('resize', handler)
      window.visualViewport?.removeEventListener('scroll', handler)
    }
  }, [open, compute])

  return { floatingRef, style }
}

const SHEET_STYLE = { visibility: 'visible' }

/**
 * Portal-rendered dropdown with arrow-key roving focus, Escape to close,
 * and click-outside dismissal.
 *
 * `keepFocus` leaves the caret in the field the menu belongs to: a menu that
 * edits a text field must not blur it, because a field may save and close when
 * it loses focus. The arrow keys then mark an item instead of focusing it.
 *
 * `sheet` shows the menu at the bottom edge of a phone, within reach of the
 * thumb. `view` names what it currently lists: focus starts over when it changes.
 */
export function Menu({
  open,
  onClose,
  anchorRef,
  point,
  placement = 'bottom-start',
  label,
  children,
  className = '',
  width,
  keepFocus = false,
  sheet = false,
  view,
}) {
  const { floatingRef, style: anchored } = useAnchoredPosition({ anchorRef, open, placement, point })
  const style = sheet ? SHEET_STYLE : anchored
  const focusBeforeOpenRef = useRef(null)

  useEffect(() => {
    if (open) focusBeforeOpenRef.current = document.activeElement
  }, [open])

  const closeFromEscape = useCallback(() => {
    const focusTarget = anchorRef?.current || focusBeforeOpenRef.current
    onClose?.()
    requestAnimationFrame(() => {
      if (focusTarget instanceof HTMLElement && document.contains(focusTarget)) {
        focusTarget.focus({ preventScroll: true })
      }
    })
  }, [anchorRef, onClose])

  useEscapeKey(open, closeFromEscape)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e) => {
      if (floatingRef.current?.contains(e.target)) return
      if (anchorRef?.current?.contains(e.target)) return
      onClose?.()
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open, onClose, anchorRef, floatingRef])

  useEffect(() => {
    if (!open || !keepFocus) return
    const mark = (items, next) => {
      items.forEach((item) => item.removeAttribute('data-highlighted'))
      items[next]?.setAttribute('data-highlighted', 'true')
      items[next]?.scrollIntoView?.({ block: 'nearest' })
    }
    // Captured, so the field underneath never sees a key meant for the menu.
    const onKeyDown = (event) => {
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return
      const items = getFocusable(floatingRef.current)
      const last = items.length - 1
      const index = items.findIndex((item) => item.hasAttribute('data-highlighted'))
      const next = {
        ArrowDown: index >= last ? 0 : index + 1,
        ArrowUp: index <= 0 ? last : index - 1,
        Home: 0,
        End: last,
      }[event.key]
      if (next !== undefined) {
        mark(items, next)
      } else if ((event.key === 'Enter' || event.key === ' ') && index >= 0) {
        items[index].click()
      } else {
        onClose?.()
        // Escape and Tab only dismiss; anything else is typing and goes on.
        if (event.key !== 'Escape' && event.key !== 'Tab') return
      }
      event.preventDefault()
      event.stopPropagation()
    }
    document.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('blur', onClose)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('blur', onClose)
    }
  }, [open, keepFocus, onClose, floatingRef])

  useLayoutEffect(() => {
    if (!open || keepFocus || style.visibility !== 'visible') return
    const node = floatingRef.current
    if (!node) return
    getFocusable(node)[0]?.focus({ preventScroll: true })

    const onKeyDown = (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
      const items = getFocusable(node)
      if (!items.length) return
      e.preventDefault()
      const index = items.indexOf(document.activeElement)
      const next =
        e.key === 'Home'
          ? 0
          : e.key === 'End'
            ? items.length - 1
            : e.key === 'ArrowDown'
              ? (index + 1) % items.length
              : (index - 1 + items.length) % items.length
      items[next].focus()
    }

    node.addEventListener('keydown', onKeyDown)
    return () => {
      node.removeEventListener('keydown', onKeyDown)
    }
  }, [open, keepFocus, floatingRef, style.visibility, view])

  if (!open) return null

  return createPortal(
    <>
    {sheet && <div className="qn-menu-sheet-backdrop" aria-hidden="true" />}
    <div
      ref={floatingRef}
      role="menu"
      aria-label={label}
      onMouseDown={keepFocus ? (event) => event.preventDefault() : undefined}
      style={{ ...style, ...(width ? { width } : {}) }}
      className={`qn-menu overflow-y-auto overscroll-contain border border-strong bg-surface-raised ${sheet ? 'qn-menu--sheet' : 'z-dropdown rounded-card p-1 shadow-md animate-menu-in'} ${className}`}
    >
      {children}
    </div>
    </>,
    document.body
  )
}

export function MenuItem({
  icon: Icon,
  children,
  onClick,
  tone = 'default',
  shortcut,
  trailing,
  disabled,
  selected,
  ...props
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      aria-current={selected || undefined}
      onClick={onClick}
      className={[
        'qn-touch-target flex w-full items-center gap-2.5 rounded-control px-2.5 py-2 text-left text-ui-md transition-colors duration-fast',
        'disabled:cursor-not-allowed disabled:opacity-50',
        tone === 'danger'
          ? 'text-danger-text hover:bg-danger-soft hover:text-[var(--qn-danger-hover)] active:bg-[var(--qn-danger-soft-active)]'
          : selected
            ? 'bg-accent-soft text-accent-text active:bg-[var(--qn-accent-soft-hover)]'
            : 'text-content hover:bg-surface-hover data-[highlighted]:bg-surface-hover active:bg-surface-active',
      ].join(' ')}
      {...props}
    >
      {Icon && <Icon className="h-4 w-4 shrink-0 opacity-70" aria-hidden="true" />}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {shortcut && <kbd className="shrink-0 text-ui-xs text-content-subtle">{shortcut}</kbd>}
      {trailing}
    </button>
  )
}

export function MenuSeparator() {
  return <div role="separator" className="my-1 h-px bg-[var(--qn-border-subtle)]" />
}

export function MenuLabel({ children }) {
  return (
    <div className="px-2.5 pb-1 pt-2 text-ui-2xs font-semibold uppercase tracking-wider text-content-subtle">
      {children}
    </div>
  )
}
