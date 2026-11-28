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
 * Selection menu for the document editor (formatting and table tools).
 *
 * TipTap places a bubble menu next to the editable element, but on our page
 * the editable layer sits above the page sheets, so the menu ended up under
 * the text and every click fell through to it. The menu is rendered in its own
 * host under <body> instead, with fixed positioning and the popover z-index,
 * which also keeps it out of the document zoom.
 *
 * Each menu needs its own host: TipTap ignores an editor blur when focus moves
 * anywhere inside the menu's parent, so with <body> as the parent the menu
 * would stay open after clicking into another field.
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
