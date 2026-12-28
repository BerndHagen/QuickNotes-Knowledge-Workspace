import { useEffect, useState } from 'react'
import { useUIStore } from '../../store'
import { openingPageKey } from '../../lib/datedPages'
import { useLatestValue } from './useLatestValue'

/**
 * The day or week a journal or planner shows. Turning pages is only a view: it
 * changes nothing in the note. A task opened from another list names its page.
 */
export function useDatedPage(noteType, noteId, noteData, onTarget) {
  const [pageKey, setPageKey] = useState(() => openingPageKey(noteType, noteData))
  const target = useUIStore((state) => state.datedPageTarget)
  const onTargetRef = useLatestValue(onTarget)

  useEffect(() => {
    if (!target || target.noteId !== noteId) return
    setPageKey(target.pageKey)
    onTargetRef.current?.(target)
    useUIStore.getState().setDatedPageTarget(null)
  }, [noteId, onTargetRef, target])

  return [pageKey, setPageKey]
}
