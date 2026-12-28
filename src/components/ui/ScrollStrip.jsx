import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

/**
 * A row of tabs or tools that may be wider than its space. Where something is
 * cut off, an arrow says so and brings it into view. Keyboard users reach the
 * hidden items directly, so the arrows are for the pointer only.
 */
export default function ScrollStrip({ as: Row = 'div', stripClassName = '', rowRef, children, ...props }) {
  const localRef = useRef(null)
  const [more, setMore] = useState({ before: false, after: false })

  const setRow = useCallback((node) => {
    localRef.current = node
    if (typeof rowRef === 'function') rowRef(node)
    else if (rowRef) rowRef.current = node
  }, [rowRef])

  const measure = useCallback(() => {
    const row = localRef.current
    if (!row) return
    const before = row.scrollLeft > 2
    const after = row.scrollLeft + row.clientWidth < row.scrollWidth - 2
    setMore((current) => current.before === before && current.after === after ? current : { before, after })
  }, [])

  useEffect(() => {
    const row = localRef.current
    if (!row) return undefined
    measure()
    row.addEventListener('scroll', measure, { passive: true })
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    resize?.observe(row)
    const observeChildren = () => {
      for (const child of row.children) resize?.observe(child)
      measure()
    }
    observeChildren()
    const mutation = new MutationObserver(observeChildren)
    mutation.observe(row, { childList: true })
    return () => {
      row.removeEventListener('scroll', measure)
      resize?.disconnect()
      mutation.disconnect()
    }
  }, [measure])

  // Moves at once: a gliding row would keep moving over a tab that a key press
  // has just brought into view.
  const move = (direction) => {
    const row = localRef.current
    row.scrollLeft += direction * Math.max(120, row.clientWidth * 0.7)
  }

  return (
    <div className={`qn-scroll-strip ${stripClassName}`}>
      <Row ref={setRow} {...props}>{children}</Row>
      {[['before', -1, ChevronLeft], ['after', 1, ChevronRight]].map(([side, direction, Icon]) => more[side] && (
        <button
          key={side}
          type="button"
          aria-hidden="true"
          tabIndex={-1}
          data-side={side}
          title="Show more"
          className="qn-scroll-strip-more"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => move(direction)}
        >
          <Icon className="h-4 w-4" />
        </button>
      ))}
    </div>
  )
}
