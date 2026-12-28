import { Flag } from 'lucide-react'
import { normalizeTaskPriority, TASK_PRIORITIES } from '../../lib/taskPriority'
import { MenuItem } from './Menu'

/**
 * A task's priority: always the flag, its own hue and the word together, so
 * the level never depends on telling two similar colours apart. A set priority
 * is a filled flag; "None" is an outline.
 */
export function PriorityLabel({ value, className = '' }) {
  const level = normalizeTaskPriority(value)
  return (
    <span className={`qn-priority ${className}`} data-priority={level}>
      <Flag aria-hidden="true" />
      <span>{TASK_PRIORITIES[level].label}</span>
    </span>
  )
}

export function PriorityMenuItems({ value, onSelect, levels = Object.keys(TASK_PRIORITIES) }) {
  const current = normalizeTaskPriority(value)
  return levels.map((level) => (
    <MenuItem key={level} selected={current === level} onClick={() => onSelect(level)}>
      <PriorityLabel value={level} />
    </MenuItem>
  ))
}
