import { useCallback, useEffect, useMemo, useState } from 'react'
import { BubbleMenu } from '@tiptap/react/menus'

const isScrollContainer = (element) => {
  const { overflowY } = getComputedStyle(element)
  return overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay'
}

const findScrollContainer = (element) => {
  for (let node = element?.parentElement; node && node !== document.body; node = node.parentElement) {
    if (isScrollContainer(node)) return node
  }
  return null
}

/**
 * The one contextual menu surface for editor selections.
 *
 * TipTap appends a bubble menu beside the editable element by default. The
 * document page is an isolated stacking context in which the editable layer
 * sits above the page sheets, so a menu placed there is painted underneath the
 * text: it is visible, but every click lands in the text, collapses the
 * selection, and closes the menu. The menu is application chrome, so it lives
 * in the overlay layer instead: its own host under `body`, fixed positioning,
 * and the shared popover z-index. That also keeps it out of the document zoom
 * and the workbench clip.
 *
 * Each menu gets a dedicated host, never `body` itself: TipTap keeps the menu
 * open on editor blur when focus moves anywhere inside the menu's parent, so a
 * shared parent would keep it open when focus moves to an unrelated control.
 */
export default function EditorBubbleMenu({ editor, className = '', placement = 'top', children, ...props }) {
  const [host] = useState(() => {
    const element = document.createElement('div')
    element.dataset.editorBubbleLayer = ''
    return element
  })
  const [scrollContainer, setScrollContainer] = useState(null)

  useEffect(() => {
    document.body.appendChild(host)
    return () => host.remove()
  }, [host])

  // EditorContent attaches the editor DOM in its own effect and announces
  // nothing, and Focus mode moves it into another scroller. A menu only shows
  // for a selection in an attached editor, so resolve the scroller then.
  const resolveScrollContainer = useCallback(() => {
    if (!editor || editor.isDestroyed) return
    const next = findScrollContainer(editor.view.dom)
    setScrollContainer((current) => (current === next ? current : next))
  }, [editor])

  // TipTap re-dispatches its options whenever this object changes identity,
  // so it is recreated only when the scroll container changes.
  const options = useMemo(() => ({
    onShow: resolveScrollContainer,
    strategy: 'fixed',
    placement,
    offset: 8,
    flip: { padding: 8 },
    shift: { padding: 8 },
    // The selection scrolls inside the workbench, not the window: follow it
    // there, and step aside once it leaves the visible part of the page rather
    // than floating over the ribbon.
    scrollTarget: scrollContainer || window,
    hide: scrollContainer ? { boundary: scrollContainer } : false,
  }), [placement, resolveScrollContainer, scrollContainer])

  const appendTo = useMemo(() => () => host, [host])

  return (
    <BubbleMenu
      editor={editor}
      appendTo={appendTo}
      options={options}
      className={`z-popover ${className}`}
      {...props}
    >
      {children}
    </BubbleMenu>
  )
}
