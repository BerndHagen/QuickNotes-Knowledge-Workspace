import { CheckCircle2, Circle } from 'lucide-react'

/** The round "done" control used by every task, goal, milestone and agenda row. */
export default function CompleteToggle({ completed, label, size = 'md', className = '', icon: Icon = Circle, ...props }) {
  const StateIcon = completed ? CheckCircle2 : Icon
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      data-completed={completed ? 'true' : undefined}
      className={`qn-complete-toggle ${size === 'sm' ? 'qn-complete-toggle--sm' : 'qn-square-control'} ${className}`}
      {...props}
    >
      <StateIcon aria-hidden="true" />
    </button>
  )
}
