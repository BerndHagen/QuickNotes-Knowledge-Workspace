import { useState, useEffect, useRef } from 'react'
import { Button, CompleteToggle, EmptyState, IconButton, buttonClasses, useUndoableRemoval } from '../ui'
import { restoreItem } from '../../lib/restoreItem'
import {
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Target,
  Star,
  Clock,
  Sun,
  Moon,
  Sunset,
  CalendarDays,
  BarChart3,
  FileText,
  Flag
} from 'lucide-react'
import { currentPageKey, getDatedPage, updateDatedPage } from '../../lib/datedPages'
import { addDaysToKey, parseDateKey } from '../../lib/dateKeys'
import { generateId } from './noteTypes'
import { useDatedPage } from './useDatedPage'
import { useLatestValue } from './useLatestValue'
import { useEditorDataSync } from './useEditorDataSync'
import StructuredWorkspaceShell, { WorkspaceTabs } from './StructuredWorkspaceShell'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const SHORT_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const TIME_BLOCKS = [
  { id: 'morning', label: 'Morning', icon: Sun },
  { id: 'afternoon', label: 'Afternoon', icon: Sunset },
  { id: 'evening', label: 'Evening', icon: Moon },
]

/** The last line of a list: write, then Enter or the plus adds the entry. */
function AddEntry({ value, onChange, onAdd, label, buttonLabel, placeholder }) {
  const inputRef = useRef(null)
  return (
    <>
      <IconButton
        icon={Plus}
        size="sm"
        label={buttonLabel}
        onClick={() => {
          if (value.trim()) onAdd()
          inputRef.current?.focus()
        }}
      />
      <input
        ref={inputRef}
        type="text"
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => event.key === 'Enter' && onAdd()}
        placeholder={placeholder}
        className="qn-weekly-add__text"
      />
    </>
  )
}

export default function WeeklyPlannerEditor({ data, note, onChange, noteTitle, onTitleChange, readOnly }) {
  // The whole note; `plannerData` below is the week being looked at.
  const [noteData, setNoteData] = useState({
    ...data,
    weekStart: data?.weekStart || currentPageKey('weekly'),
    weeklyGoals: data?.weeklyGoals || [],
    days: data?.days || DAYS.reduce((acc, day) => {
      acc[day.toLowerCase()] = {
        tasks: [],
        events: [],
        note: '',
        rating: null,
      }
      return acc
    }, {}),
    review: data?.review || {
      accomplishments: '',
      challenges: '',
      lessons: '',
      nextWeekFocus: '',
    },
  })

  const [pageKey, setPageKey] = useDatedPage('weekly', note?.id, noteData, (target) => {
    if (target.dayKey) setSelectedDay(target.dayKey)
    setActiveView(target.dayKey ? 'week' : 'goals')
  })
  const plannerData = getDatedPage('weekly', noteData, pageKey)
  const [activeView, setActiveView] = useState(data?.preferredView || 'week')
  const [selectedDay, setSelectedDay] = useState(DAYS[new Date().getDay() === 0 ? 6 : new Date().getDay() - 1].toLowerCase())
  const [newGoal, setNewGoal] = useState('')
  const [newTasks, setNewTasks] = useState({ morning: '', afternoon: '', evening: '' })
  const [newEvent, setNewEvent] = useState('')
  const [newEventTime, setNewEventTime] = useState('')
  const onChangeRef = useLatestValue(onChange)
  const skipChangeRef = useEditorDataSync(data, noteData, (incoming) => {
    setNoteData(incoming)
    setActiveView(incoming?.preferredView || 'week')
  })
  const isInitialMount = useRef(true)
  useEffect(() => {
    if (isInitialMount.current) { isInitialMount.current = false; return }
    if (skipChangeRef.current) { skipChangeRef.current = false; return }
    onChangeRef.current?.(noteData)
  }, [noteData, onChangeRef, skipChangeRef])

  const offerUndo = useUndoableRemoval()
  const update = (field, value) => {
    setNoteData((prev) => {
      const page = getDatedPage('weekly', prev, pageKey)
      return updateDatedPage('weekly', prev, pageKey, {
        [field]: typeof value === 'function' ? value(page[field]) : value,
      })
    })
  }
  const restoreInDay = (day, field, item, index) => update('days', (days) => ({
    ...days,
    [day]: { ...days[day], [field]: restoreItem(days[day]?.[field] || [], item, index) },
  }))
  const navigateWeek = (direction) => setPageKey(addDaysToKey(pageKey, direction * 7))

  const addGoal = () => {
    if (!newGoal.trim()) return
    update('weeklyGoals', [...plannerData.weeklyGoals, {
      id: generateId(),
      text: newGoal.trim(),
      completed: false,
      priority: false,
    }])
    setNewGoal('')
  }

  const toggleGoal = (id) => {
    update('weeklyGoals', plannerData.weeklyGoals.map(g =>
      g.id === id ? { ...g, completed: !g.completed } : g
    ))
  }

  const toggleGoalPriority = (id) => {
    update('weeklyGoals', plannerData.weeklyGoals.map(g =>
      g.id === id ? { ...g, priority: !g.priority } : g
    ))
  }

  const removeGoal = (id) => {
    const index = plannerData.weeklyGoals.findIndex(g => g.id === id)
    const goal = plannerData.weeklyGoals[index]
    update('weeklyGoals', plannerData.weeklyGoals.filter(g => g.id !== id))
    offerUndo(`Deleted "${goal.text}"`, () => update('weeklyGoals', (goals) => restoreItem(goals, goal, index)))
  }
  const updateDay = (day, field, value) => {
    update('days', {
      ...plannerData.days,
      [day]: {
        ...plannerData.days[day],
        [field]: value,
      },
    })
  }

  const addTask = (day, timeBlock) => {
    const text = newTasks[timeBlock].trim()
    if (!text) return
    const task = {
      id: generateId(),
      text,
      timeBlock,
      completed: false,
    }
    updateDay(day, 'tasks', [...plannerData.days[day].tasks, task])
    setNewTasks((current) => ({ ...current, [timeBlock]: '' }))
  }

  const toggleTask = (day, taskId) => {
    updateDay(day, 'tasks', plannerData.days[day].tasks.map(t =>
      t.id === taskId ? { ...t, completed: !t.completed } : t
    ))
  }

  const removeTask = (day, taskId) => {
    const index = plannerData.days[day].tasks.findIndex(t => t.id === taskId)
    const task = plannerData.days[day].tasks[index]
    updateDay(day, 'tasks', plannerData.days[day].tasks.filter(t => t.id !== taskId))
    offerUndo(`Deleted "${task.text}"`, () => restoreInDay(day, 'tasks', task, index))
  }

  const addEvent = (day) => {
    if (!newEvent.trim()) return
    const event = {
      id: generateId(),
      text: newEvent.trim(),
      time: newEventTime,
    }
    updateDay(day, 'events', [...plannerData.days[day].events, event])
    setNewEvent('')
    setNewEventTime('')
  }

  const removeEvent = (day, eventId) => {
    const index = plannerData.days[day].events.findIndex(e => e.id === eventId)
    const event = plannerData.days[day].events[index]
    updateDay(day, 'events', plannerData.days[day].events.filter(e => e.id !== eventId))
    offerUndo(`Deleted "${event.text}"`, () => restoreInDay(day, 'events', event, index))
  }
  const updateReview = (field, value) => {
    update('review', { ...plannerData.review, [field]: value })
  }
  const getDateForDay = (dayIndex) => {
    const start = parseDateKey(plannerData.weekStart)
    start.setDate(start.getDate() + dayIndex)
    return start
  }
  const getStats = () => {
    let totalTasks = 0
    let completedTasks = 0
    DAYS.forEach((_, i) => {
      const day = DAYS[i].toLowerCase()
      const dayData = plannerData.days[day]
      if (dayData) {
        totalTasks += dayData.tasks.length
        completedTasks += dayData.tasks.filter(t => t.completed).length
      }
    })
    const completedGoals = plannerData.weeklyGoals.filter(g => g.completed).length
    return { totalTasks, completedTasks, completedGoals, totalGoals: plannerData.weeklyGoals.length }
  }

  const stats = getStats()
  const completionPercent = stats.totalTasks > 0 ? Math.round((stats.completedTasks / stats.totalTasks) * 100) : 0
  const weekStartDate = parseDateKey(plannerData.weekStart)
  const weekEndDate = new Date(weekStartDate)
  weekEndDate.setDate(weekEndDate.getDate() + 6)
  const weekLabel = `${weekStartDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} - ${weekEndDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}`

  const day = plannerData.days[selectedDay]
  const selectedDate = getDateForDay(DAYS.findIndex((name) => name.toLowerCase() === selectedDay))
  const rating = (
    <div className="qn-weekly-rating" role="group" aria-label={`Rating for ${selectedDay}`}>
      <span className="mr-1 text-sm text-content-muted">Rate this day</span>
      {[1, 2, 3, 4, 5].map((stars) => (
        <IconButton
          key={stars}
          icon={Star}
          size="sm"
          tone="favorite"
          active={(day?.rating || 0) >= stars}
          aria-pressed={(day?.rating || 0) === stars}
          label={`Rate ${selectedDay} ${stars} out of 5`}
          iconClassName={(day?.rating || 0) >= stars ? 'fill-current' : ''}
          onClick={() => updateDay(selectedDay, 'rating', stars)}
        />
      ))}
    </div>
  )

  const views = [
    { id: 'week', label: 'Week View', icon: CalendarDays },
    { id: 'goals', label: 'Goals', icon: Target },
    { id: 'review', label: 'Weekly Review', icon: BarChart3 },
  ]

  return (
    <StructuredWorkspaceShell
      className="qn-type-editor qn-type-weekly"
      typeLabel="Planning workspace"
      title={noteTitle}
      fallback="Weekly plan"
      onTitleChange={onTitleChange}
      readOnly={readOnly}
      summary={(
        <>
          <button type="button" className="qn-weekly-date-button" onClick={() => navigateWeek(-1)} aria-label="Previous week"><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
          <span className="qn-weekly-date">{weekLabel}</span>
          <button type="button" className="qn-weekly-date-button" onClick={() => navigateWeek(1)} aria-label="Next week"><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
          {pageKey !== currentPageKey('weekly') && <button type="button" className="qn-weekly-today" onClick={() => setPageKey(currentPageKey('weekly'))}>Current week</button>}
          <span>{stats.completedTasks}/{stats.totalTasks} tasks</span>
          <span>{completionPercent}% complete</span>
        </>
      )}
      commands={(
        <WorkspaceTabs
          tabs={views.map((view) => ({
            ...view,
            count: view.id === 'goals' ? stats.totalGoals : undefined,
          }))}
          activeTab={activeView}
          onChange={(view) => { setActiveView(view); setNoteData((prev) => ({ ...prev, preferredView: view })) }}
        />
      )}
    >
        {activeView === 'week' && (
          <div className="qn-weekly-week-layout">
            <div className="qn-weekly-day-rail">
              {DAYS.map((day, index) => {
                const dayKey = day.toLowerCase()
                const dayData = plannerData.days[dayKey]
                const date = getDateForDay(index)
                const isToday = date.toDateString() === new Date().toDateString()
                const completedTasks = dayData?.tasks.filter(t => t.completed).length || 0
                const totalTasks = dayData?.tasks.length || 0

                return (
                  <button
                    key={day}
                    onClick={() => setSelectedDay(dayKey)}
                    aria-label={`Plan ${day}, ${date.toLocaleDateString('en-US')}`}
                    aria-pressed={selectedDay === dayKey}
                    className="qn-weekly-day"
                    data-today={isToday || undefined}
                  >
                    <span className="qn-weekly-day__name">{SHORT_DAYS[index]}</span>
                    <span className="qn-weekly-day__date">{date.getDate()}</span>
                    {totalTasks > 0 && <span className="qn-weekly-day__count" title={`${completedTasks} of ${totalTasks} tasks done`}>{completedTasks}/{totalTasks}</span>}
                  </button>
                )
              })}
            </div>
            <div className="qn-weekly-day-content">
              <header className="qn-weekly-day-heading">
                <div>
                  <h2 className="text-2xl font-bold capitalize text-content">{selectedDay}</h2>
                  <p className="text-content-muted">{selectedDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>
                </div>
                {rating}
              </header>
              <section aria-label={`Events on ${selectedDay}`}>
                <h3 className="qn-weekly-section-title"><Clock className="h-4 w-4" aria-hidden="true" />Events &amp; appointments</h3>
                <ul className="qn-weekly-list">
                  {(day?.events || []).map((event) => (
                    <li key={event.id} className="qn-weekly-row">
                      {event.time && <span className="font-semibold tabular-nums text-accent-text">{event.time}</span>}
                      <span className="min-w-0 flex-1 break-words">{event.text}</span>
                      <IconButton icon={Trash2} size="sm" tone="remove" label={`Delete ${event.text}`} onClick={() => removeEvent(selectedDay, event.id)} />
                    </li>
                  ))}
                  <li className="qn-weekly-add">
                    <input
                      type="time"
                      aria-label={`Time for new ${selectedDay} event`}
                      value={newEventTime}
                      onChange={(e) => setNewEventTime(e.target.value)}
                      className="qn-weekly-add__time"
                    />
                    <AddEntry
                      value={newEvent}
                      onChange={setNewEvent}
                      onAdd={() => addEvent(selectedDay)}
                      label={`New ${selectedDay} event`}
                      buttonLabel={`Add event to ${selectedDay}`}
                      placeholder="Add an event"
                    />
                  </li>
                </ul>
              </section>
              {TIME_BLOCKS.map((block) => {
                const BlockIcon = block.icon
                const tasks = (day?.tasks || []).filter((task) => task.timeBlock === block.id)
                return (
                  <section key={block.id} aria-label={`${block.label} tasks`}>
                    <h3 className="qn-weekly-section-title">
                      <BlockIcon className="h-4 w-4" aria-hidden="true" />
                      {block.label}
                      {tasks.length > 0 && <span className="qn-weekly-section-title__count">{tasks.filter((task) => task.completed).length} of {tasks.length}</span>}
                    </h3>
                    <ul className="qn-weekly-list">
                      {tasks.map((task) => (
                        <li key={task.id} className="qn-weekly-row">
                          <CompleteToggle
                            size="sm"
                            completed={task.completed}
                            label={task.completed ? `Mark ${task.text} incomplete` : `Complete ${task.text}`}
                            onClick={() => toggleTask(selectedDay, task.id)}
                          />
                          <span className={`min-w-0 flex-1 break-words ${task.completed ? 'text-content-subtle line-through' : ''}`}>{task.text}</span>
                          <IconButton icon={Trash2} size="sm" tone="remove" label={`Delete ${task.text}`} onClick={() => removeTask(selectedDay, task.id)} />
                        </li>
                      ))}
                      <li className="qn-weekly-add">
                        <AddEntry
                          value={newTasks[block.id]}
                          onChange={(value) => setNewTasks((current) => ({ ...current, [block.id]: value }))}
                          onAdd={() => addTask(selectedDay, block.id)}
                          label={`New ${selectedDay} ${block.id} task`}
                          buttonLabel={`Add ${selectedDay} ${block.id} task`}
                          placeholder={`Add a task for the ${block.id}`}
                        />
                      </li>
                    </ul>
                  </section>
                )
              })}
              <section aria-label={`Notes on ${selectedDay}`}>
                <h3 className="qn-weekly-section-title"><FileText className="h-4 w-4" aria-hidden="true" />Notes</h3>
                <textarea
                  aria-label={`Notes for ${selectedDay}`}
                  value={day?.note || ''}
                  onChange={(e) => updateDay(selectedDay, 'note', e.target.value)}
                  placeholder="Add notes for this day..."
                  className="w-full resize-none rounded-control border border-strong bg-surface-raised px-3 py-2.5 text-content outline-none focus:border-accent"
                  rows={4}
                />
              </section>
              <div className="qn-weekly-rating-below">{rating}</div>
            </div>
          </div>
        )}
        {activeView === 'goals' && (
          <div className="qn-workspace-panel mx-auto max-w-2xl p-5">
            <div className="mb-6">
              <h2 className="text-xl font-bold text-content mb-1 flex items-center gap-2">
                <Target className="w-6 h-6 text-accent-text" />
                Weekly Goals
              </h2>
              <p className="text-content-muted">What do you want to accomplish this week?</p>
            </div>
            <div className="flex flex-col gap-2 mb-6 sm:flex-row">
              <input
                type="text"
                aria-label="New weekly goal"
                value={newGoal}
                onChange={(e) => setNewGoal(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && addGoal()}
                placeholder="Add a weekly goal..."
                className="flex-1 rounded-control border border-strong bg-surface-raised px-4 py-3 text-content outline-none focus:border-accent"
              />
              <button
                onClick={addGoal}
                disabled={!newGoal.trim()}
                className={buttonClasses({ variant: 'primary' })}
              >
                Add Goal
              </button>
            </div>
            <div className="space-y-3">
              {plannerData.weeklyGoals.length === 0 ? (
                <EmptyState
                  icon={Target}
                  title="No goals set for this week"
                  description="Add a goal above to keep the week focused."
                  size="sm"
                />
              ) : (
                [...plannerData.weeklyGoals]
                  .sort((a, b) => (b.priority ? 1 : 0) - (a.priority ? 1 : 0))
                  .map((goal) => (
                    <div
                      key={goal.id}
                      className={`qn-domain-card flex items-center gap-4 rounded-card border p-4 ${
 goal.completed
 ? 'border-[var(--qn-success-border)] bg-success-soft'
                          : goal.priority
                          ? 'border-[var(--qn-accent-border)] bg-accent-soft'
                          : 'border-subtle bg-surface-raised shadow-xs'
                      }`}
                    >
                      <CompleteToggle
                        completed={goal.completed}
                        label={goal.completed ? `Mark ${goal.text} incomplete` : `Complete ${goal.text}`}
                        onClick={() => toggleGoal(goal.id)}
                      />
                      <span className={`flex-1 text-lg ${
 goal.completed ? 'text-content-subtle line-through' : 'text-content'
 }`}>
                        {goal.text}
                      </span>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={Flag}
                        className={goal.priority ? 'qn-goal-priority' : ''}
                        aria-label={goal.priority ? `Remove priority from ${goal.text}` : `Prioritize ${goal.text}`}
                        aria-pressed={goal.priority}
                        onClick={() => toggleGoalPriority(goal.id)}
                      >
                        {goal.priority ? 'Priority' : 'Prioritize'}
                      </Button>
                      <IconButton icon={Trash2} size="sm" tone="remove" label={`Delete ${goal.text}`} onClick={() => removeGoal(goal.id)} />
                    </div>
                  ))
              )}
            </div>
            {plannerData.weeklyGoals.length > 0 && (
              <div className="mt-6 rounded-card border border-subtle bg-[var(--qn-surface-brand-tint)] p-4">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <p className="text-ui-sm font-medium uppercase tracking-wide text-content-muted">Weekly goal progress</p>
                    <p className="mt-1 text-title-md font-semibold text-content">
                      {stats.completedGoals} of {stats.totalGoals} completed
                    </p>
                  </div>
                  <div className="text-title-lg font-semibold tabular-nums text-content">
                    {stats.totalGoals > 0 ? Math.round((stats.completedGoals / stats.totalGoals) * 100) : 0}%
                  </div>
                </div>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-surface-active">
                  <div
                    className="h-full rounded-full bg-accent transition-[width]"
                    style={{ width: `${stats.totalGoals > 0 ? (stats.completedGoals / stats.totalGoals) * 100 : 0}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
        {activeView === 'review' && (
          <div className="qn-workspace-panel mx-auto max-w-2xl p-5">
            <div className="mb-6">
              <h2 className="text-xl font-bold text-content mb-1 flex items-center gap-2">
                <BarChart3 className="w-6 h-6 text-accent-text" />
                Weekly Review
              </h2>
              <p className="text-content-muted">Reflect on your week and plan for the next</p>
            </div>
            <div className="qn-weekly-review-summary">
              <span><strong>{stats.completedTasks}</strong> tasks completed</span>
              <span><strong>{stats.completedGoals}</strong> goals achieved</span>
              <span><strong>{Object.values(plannerData.days).filter((day) => day.rating).length}</strong> days reviewed</span>
            </div>

            <div className="space-y-6">
              <div>
                <label className="block text-sm font-semibold text-content-muted mb-2">
                  What did I accomplish this week?
                </label>
                <textarea
                  aria-label="Weekly accomplishments"
                  value={plannerData.review.accomplishments}
                  onChange={(e) => updateReview('accomplishments', e.target.value)}
                  placeholder="List your wins and achievements..."
                  className="w-full resize-none rounded-control border border-strong bg-surface-raised px-4 py-3 text-content outline-none focus:border-accent"
                  rows={4}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-content-muted mb-2">
                  What challenges did I face?
                </label>
                <textarea
                  aria-label="Weekly challenges"
                  value={plannerData.review.challenges}
                  onChange={(e) => updateReview('challenges', e.target.value)}
                  placeholder="What obstacles or difficulties came up?"
                  className="w-full resize-none rounded-control border border-strong bg-surface-raised px-4 py-3 text-content outline-none focus:border-accent"
                  rows={4}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-content-muted mb-2">
                  What did I learn?
                </label>
                <textarea
                  aria-label="Weekly lessons"
                  value={plannerData.review.lessons}
                  onChange={(e) => updateReview('lessons', e.target.value)}
                  placeholder="Key insights and lessons from this week..."
                  className="w-full resize-none rounded-control border border-strong bg-surface-raised px-4 py-3 text-content outline-none focus:border-accent"
                  rows={4}
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-content-muted mb-2">
                  Focus for next week
                </label>
                <textarea
                  aria-label="Focus for next week"
                  value={plannerData.review.nextWeekFocus}
                  onChange={(e) => updateReview('nextWeekFocus', e.target.value)}
                  placeholder="What's the priority for next week?"
                  className="w-full resize-none rounded-control border border-strong bg-surface-raised px-4 py-3 text-content outline-none focus:border-accent"
                  rows={4}
                />
              </div>
            </div>
          </div>
        )}
    </StructuredWorkspaceShell>
  )
}
