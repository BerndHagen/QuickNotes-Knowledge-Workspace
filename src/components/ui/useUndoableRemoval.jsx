import { useCallback, useEffect, useRef } from 'react'
import toast from 'react-hot-toast'

const UNDO_DURATION = 8000
const isEditable = (element) => Boolean(element?.closest?.('input, textarea, select, [contenteditable="true"]'))

function UndoToast({ message, onUndo, onGone }) {
  const onGoneRef = useRef(onGone)
  useEffect(() => () => onGoneRef.current(), [])
  return (
    <span className="flex items-center gap-3">
      <span className="min-w-0 break-words">{message}</span>
      <button
        type="button"
        onClick={onUndo}
        className="qn-undo-action shrink-0 rounded-control px-2 py-1 text-ui-md font-semibold text-accent-text hover:bg-accent-soft"
      >
        Undo
      </button>
    </span>
  )
}

/**
 * The one way a workspace removes something: at once, with a message and a way
 * back. Returns `offerUndo(message, restore)`. While the message is shown,
 * Ctrl+Z outside a text field does the same as its button. The offers belong
 * to the open note, so they go away with it.
 */
export default function useUndoableRemoval() {
  const offersRef = useRef([])

  const withdraw = useCallback((id) => {
    offersRef.current = offersRef.current.filter((offer) => offer.id !== id)
  }, [])

  const undo = useCallback((id) => {
    const offer = offersRef.current.find((candidate) => candidate.id === id)
    if (!offer) return
    withdraw(id)
    toast.dismiss(id)
    offer.restore()
  }, [withdraw])

  useEffect(() => {
    const onKeyDown = (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey || event.key.toLowerCase() !== 'z') return
      const latest = offersRef.current.at(-1)
      if (!latest || isEditable(event.target)) return
      event.preventDefault()
      event.stopPropagation()
      undo(latest.id)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      offersRef.current.forEach((offer) => toast.dismiss(offer.id))
      offersRef.current = []
    }
  }, [undo])

  return useCallback((message, restore) => {
    const id = toast(
      (item) => <UndoToast message={message} onUndo={() => undo(item.id)} onGone={() => withdraw(item.id)} />,
      { duration: UNDO_DURATION },
    )
    offersRef.current = [...offersRef.current, { id, restore }]
  }, [undo, withdraw])
}
