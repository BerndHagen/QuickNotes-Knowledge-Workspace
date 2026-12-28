import { formatDateKey, weekStartKey } from './dateKeys'

/**
 * A journal holds one page per day, a weekly planner one page per week.
 *
 * The first page lives in the note's own fields, where it has always been, so
 * notes from earlier versions need no conversion. Every other page is kept in
 * `pages`, by its date. A page without any entry is not stored.
 *
 * Once a note has had further pages, `pages` stays, even when it is empty.
 * Versions up to 3.2.1 drop the field when they save, so a synced note without
 * it was written by one of them, and never means that the pages were deleted.
 */
const DAY_KEYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

const KINDS = {
  journal: {
    dateField: 'date',
    currentKey: formatDateKey,
    blank: () => ({
      mood: null,
      energy: null,
      weather: null,
      gratitude: ['', '', ''],
      highlights: [],
      challenges: '',
      lessons: '',
      goals: [],
      freeWrite: '',
      tags: [],
    }),
  },
  weekly: {
    dateField: 'weekStart',
    currentKey: weekStartKey,
    blank: () => ({
      weeklyGoals: [],
      days: Object.fromEntries(DAY_KEYS.map((day) => [day, { tasks: [], events: [], note: '', rating: null }])),
      review: { accomplishments: '', challenges: '', lessons: '', nextWeekFocus: '' },
    }),
  },
}

const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const isDateKey = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value)

const hasEntry = (value) => {
  if (typeof value === 'string') return value.length > 0
  if (typeof value === 'number') return true
  if (Array.isArray(value)) return value.some(hasEntry)
  return isRecord(value) && Object.values(value).some(hasEntry)
}

const pageFields = (kind, data) => Object.fromEntries(
  Object.keys(kind.blank()).filter((field) => data?.[field] !== undefined).map((field) => [field, data[field]])
)

const storedPages = (data) => isRecord(data?.pages) ? data.pages : {}

export const hasDatedPages = (noteType) => Object.hasOwn(KINDS, noteType)

/** Today's page of a journal, this week's page of a planner. */
export const currentPageKey = (noteType, now = new Date()) => KINDS[noteType].currentKey(now)

/** One page in the shape a note had before it could hold several. */
export const getDatedPage = (noteType, data, key) => {
  const kind = KINDS[noteType]
  if (!key || key === data?.[kind.dateField]) return data
  const stored = storedPages(data)[key]
  return { ...data, ...kind.blank(), ...(isRecord(stored) ? stored : {}), [kind.dateField]: key }
}

/** Every page of a note, oldest first. The note's own page is always there. */
export const listDatedPages = (noteType, data) => {
  const own = data?.[KINDS[noteType].dateField]
  const keys = Object.keys(storedPages(data)).filter((key) => isDateKey(key) && key !== own)
  return [own, ...keys]
    .sort((left, right) => String(left ?? '').localeCompare(String(right ?? '')))
    .map((key) => ({ key, data: getDatedPage(noteType, data, key) }))
}

const isWritten = (noteType, page) => hasEntry(pageFields(KINDS[noteType], page))

/** The pages with entries, or the note's own page while nothing is written. */
export const writtenDatedPages = (noteType, data) => {
  const pages = listDatedPages(noteType, data)
  const written = pages.filter((page) => isWritten(noteType, page.data))
  return written.length ? written : pages.slice(0, 1)
}

/** Changes fields of one page and leaves every other page alone. */
export const updateDatedPage = (noteType, data, key, patch) => {
  const kind = KINDS[noteType]
  if (!key || key === data?.[kind.dateField]) return { ...data, ...patch }
  const page = pageFields(kind, { ...getDatedPage(noteType, data, key), ...patch })
  const pages = { ...storedPages(data) }
  if (hasEntry(page)) pages[key] = page
  else delete pages[key]
  return isRecord(data.pages) || Object.keys(pages).length ? { ...data, pages } : data
}

/**
 * The page a note opens with: the current one when it has entries, otherwise
 * the latest one before it, otherwise the note's own page.
 */
export const openingPageKey = (noteType, data, now = new Date()) => {
  const current = currentPageKey(noteType, now)
  const own = data?.[KINDS[noteType].dateField]
  const written = listDatedPages(noteType, data).filter((page) => isWritten(noteType, page.data))
  return written.filter((page) => page.key && page.key <= current).at(-1)?.key || own
}

const joinEntries = (first, second) => {
  if (!hasEntry(second)) return first
  if (!hasEntry(first)) return second
  if (typeof first === 'string' && typeof second === 'string') {
    return first.includes(second) ? first : `${first}\n\n${second}`
  }
  if (Array.isArray(first) && Array.isArray(second)) {
    const identity = (item) => item?.id || JSON.stringify(item)
    const known = new Set(first.map(identity))
    return [...first, ...second.filter((item) => !known.has(identity(item)))].filter(hasEntry)
  }
  if (isRecord(first) && isRecord(second)) {
    return Object.fromEntries([...new Set([...Object.keys(first), ...Object.keys(second)])]
      .map((field) => [field, joinEntries(first[field], second[field])]))
  }
  return first
}

/**
 * Normalizes every page with `normalizePage`. Earlier versions can move the
 * note's own page to a date that already has one; both are joined then, so
 * neither hides the other.
 */
export const normalizeDatedPages = (noteType, data, normalizePage) => {
  const kind = KINDS[noteType]
  const { pages: _pages, ...own } = data
  const ownKey = own[kind.dateField]
  let note = own
  const pages = {}
  for (const [key, value] of Object.entries(storedPages(data))) {
    if (!isDateKey(key) || !isRecord(value) || !hasEntry(value)) continue
    const page = pageFields(kind, normalizePage(value))
    if (key === ownKey) note = { ...own, ...joinEntries(pageFields(kind, own), page) }
    else pages[key] = page
  }
  return isRecord(data.pages) ? { ...note, pages } : note
}

/**
 * The data of a synced note with the pages an earlier version dropped from it,
 * or null when nothing was dropped.
 */
export const recoverDatedPages = (local, remote) => {
  if (!hasDatedPages(remote?.noteType) || local?.noteType !== remote.noteType) return null
  if (!Object.keys(storedPages(local.noteData)).length || isRecord(remote.noteData?.pages)) return null
  return { ...remote.noteData, pages: local.noteData.pages }
}

/** Data that replaces a note's pages on purpose, such as a restored version. */
export const replaceDatedPages = (current, noteType, data) =>
  hasDatedPages(noteType) && isRecord(data) && isRecord(current?.noteData?.pages) && !isRecord(data.pages)
    ? { ...data, pages: {} }
    : data

/** A new note made from an existing one starts today, with a single page. */
export const startDatedNote = (noteType, data, now = new Date()) => {
  if (!hasDatedPages(noteType) || !isRecord(data)) return data
  const { pages: _pages, ...page } = getDatedPage(noteType, data, openingPageKey(noteType, data, now))
  return { ...page, [KINDS[noteType].dateField]: currentPageKey(noteType, now) }
}
