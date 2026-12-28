/** The one definition of task priority. Every list, board and picker reads it. */
export const TASK_PRIORITIES = Object.freeze({
  high: { label: 'High' },
  medium: { label: 'Medium' },
  low: { label: 'Low' },
  none: { label: 'None' },
})

export const normalizeTaskPriority = (value) =>
  Object.hasOwn(TASK_PRIORITIES, value) ? value : 'none'
