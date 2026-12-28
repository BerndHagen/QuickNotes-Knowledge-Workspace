/**
 * Puts a removed list item back where it was. The list may have changed since:
 * the position is clamped, and an item that is already there is left alone.
 */
export const restoreItem = (list, item, index) => {
  if (list.some((candidate) => candidate.id === item.id)) return list
  const next = [...list]
  next.splice(Math.min(Math.max(index, 0), next.length), 0, item)
  return next
}
