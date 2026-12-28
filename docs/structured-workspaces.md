# Structured workspace architecture and product matrix

QuickNotes currently supports ten canonical workspace types. Document, Paper, and Canvas use their own content engines. The seven structured workspaces below persist versioned `noteData` on the same note catalog record, participate in the shared lexical search projection, use the common inspector and note identity, and are covered by the normal note sync, version, template, export, backup, and restore paths. A specialized editor is a view of that canonical record; it must not create a second note, task, reminder, tag, or resource identity.

| Workspace | Current purpose and canonical capabilities | UX problems found | Professional desktop target | Professional phone target | Shared systems / status |
| --- | --- | --- | --- | --- | --- |
| Document (`standard`) | Tiptap rich document; headings, task items, tables, links, media, page layout, focus mode | Not part of this redesign; bounded-page and zoom regressions are handled as shared corrections | Dense ribbon and independent bounded sheets | Content-first ribbon, pinch zoom, usable dialogs | Canonical HTML; search, links, versions, export, sync and backup. Stable |
| Task List (`todo`) | Tasks with completion, priority, due date, star, subtasks, notes, recurrence, filtering and sorting | Summary duplicated in a dashboard-like header; list rows feel card-heavy; capture competes with filters | Fast capture above a dense, scannable task list; filters and task details remain secondary | Thumb-sized completion, compact capture, horizontal command overflow only where necessary | Implemented without changing canonical tasks, My Tasks, reminder, source-navigation, sync or backup contracts |
| Project Board (`project`) | Backlog-to-done columns, task detail, priority, dates, assignees, milestones, team and drag/move controls | Decorative column colors/cards and modal-like empty sections make it feel like a separate SaaS board | Restrained board with compact columns, clear state movement, milestones and ownership as focused views | Each column remains reachable by natural horizontal scroll; non-drag move controls stay available | Implemented on the existing structured project record and shared note lifecycle |
| Meeting (`meeting`) | Details, attendees, timed agenda, notes, capture/resources, transcript-derived action items, decisions and reminders | Large header/metrics and repeated cards obscure the meeting sequence | Agenda-to-notes-to-capture-to-actions-to-decisions workflow with timer and summary actions kept contextual | Scrollable section bar, compact timer, full capture/action workflow without a permanent inspector | Implemented using canonical Task-4 resources, recognition, task sources and reminders |
| Daily Journal (`journal`) | Dated entry; mood, energy, weather, goals, highlights, challenges, gratitude, lessons, tags, free writing and Today integration | Metadata tiles dominate; writing is buried behind the last tab; centered card produces large unused margins | Writing-first journal with compact check-in metadata and guided sections as secondary modes | Immediate writing area, compact day navigation/check-in, no tile wall | Implemented while preserving dated identity, Today view, search, tags, sync and backup |
| Idea Board (`brainstorm`) | Rapid idea capture; categories, votes, stars, notes, grid/list modes, sort and filters | Card grid and colored categories can become a generic bento board; controls previously overflowed phones | Fast capture and dense idea development list/grid with restrained category cues | One-row scrollable filters; capture and idea editing use full width | Implemented on the existing structured persistence and shared note/task/search paths |
| Shopping List (`shopping`) | Items, completion, categories, quantity, units, optional prices, currency, budget and grouped display | Required-looking horizontal form slows capture; decorative empty area; per-item controls are not optimized for one-handed shopping | Item-first Enter-to-add capture, contextual optional details, compact grouped rows and useful totals only when applicable | One-tap checks, sticky fast capture, readable rows, optional details hidden until requested | Implemented without changing structured item, price, version, sync, export or backup data |
| Weekly Planner (`weekly`) | Week navigation; day events/tasks/notes/rating; weekly goals and review | Repeated floating panels/cards and isolated task-like records dilute the planner hierarchy | Coherent week/day navigation with a focused daily plan, goals and review | Compact day strip and section navigation; all day actions remain reachable | Implemented on the existing structured weekly record and shared lifecycle |
| Paper (`paper`) | Multi-page canonical spatial document, vector ink, objects, patterns and export | Not part of this redesign; touch drawing, page rail, clipping and instrument quality are shared corrections | Purpose-built page workspace | Collapsible page rail, one-finger ink and two-finger zoom/pan | Per-record spatial engine and resources. Stable except shared corrections |
| Canvas (`canvas`) | Infinite canonical spatial world with ink, shapes, text, cards, images and note links | Not part of this redesign; touch navigation is a shared correction | Purpose-built spatial workspace | One-finger tools and two-finger viewport gestures | Per-record spatial engine, resources, links and search. Stable except shared corrections |

## Shared redesign rules

- The workspace header is a compact title and context row. Its icon is a semantic glyph, not a decorative colored tile.
- Summaries are plain secondary metadata separated by rules. Empty or zero-value statistics do not become promotional cards.
- Primary input comes before filtering and advanced attributes. Enter submits wherever the workflow is naturally repetitive.
- Working regions are flat, bounded by separators, and use the full useful width. Cards are reserved for movable or independently actionable objects.
- Destructive and secondary actions remain contextual but keyboard and touch reachable.
- At phone widths, navigation and metadata must never permanently squeeze the primary activity. Horizontal scrolling is limited to deliberate tabs, boards, and compact command strips.
- Existing `noteData`, stable IDs, task-source locators, resource IDs, reminder links, search projection, sync and backup contracts remain unchanged by the UI pass.

## Workspace interactions and collaboration

- Focused content surfaces share a soft one-pixel green border. Plus controls
  share the neutral raised surface, subtle one-pixel border and shadow-free
  hover treatment in both themes. Navigation add controls remain plain icons,
  with no border or background; hover changes only their foreground color.
- The notes-list heading contains its count with matching typography. Hover
  previews summarize canonical tasks, progress, milestones, agenda, journal,
  shopping, weekly and spatial content instead of relying on rich-text HTML.
- Project task menus copy the title and description together. Copy content in
  the workspace context menu (or More actions on mobile) copies readable structured
  content, including project briefs and task descriptions, and spatial text.
  Drawings and images remain available through Export.
  Copy and Share use existing menus without adding an action bar above editors.
- Every workspace uses the existing view/edit sharing model. Structured
  viewers can switch sections; spatial viewers can inspect and navigate.
  Checked note and atomic spatial saves preserve newer local drafts and pause
  only for a competing cloud revision. See [Sync behavior](sync-behavior.md).

## Pages of journals and planners

A Daily Journal holds one page per day, a Weekly Planner one page per week
(`src/lib/datedPages.js`).

- The first page stays in the note's own fields (`date` or `weekStart` and the
  fields beside it), so notes from earlier versions need no conversion. Other
  pages are kept in `noteData.pages`, by their date. Pages without entries are
  not stored.
- Turning pages is a view and never changes the note. A note opens on the
  current page, or on the latest written one before it.
- Read and change entries only through `getDatedPage`, `listDatedPages` and
  `updateDatedPage`. My Tasks, Today, search and export cover every page; the
  list preview shows the page a note opens with.
- An earlier version can move the note's own page onto the date of another
  page. Both are joined when the note is opened again.
- Versions up to 3.2.1 drop `pages` when they save. Once a note has had further
  pages, the field therefore stays, even when it is empty. Sync restores the
  pages from the local copy when a cloud revision lacks the field
  (`recoverDatedPages`), and uploads them again.

Every deletion inside a workspace offers Undo through `useUndoableRemoval`, and
rows wider than their space use `ScrollStrip`, which shows an arrow where
something is cut off.
