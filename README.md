<p align="center">
  <img src="images/quicknotes-logo.svg" alt="QuickNotes Logo" width="128" />
</p>

<h1 align="center">QuickNotes - Notes & Knowledge Workspace</h1>

<p align="center">
  <b>Write documents, sketch on paper and canvas, and plan your work in one workspace.</b><br>
  <b>Free and open source, works offline, and keeps your notes in your own hands.</b>
</p>

<p align="center">
  <a href="https://github.com/BerndHagen/QuickNotes-Knowledge-Workspace/releases/latest"><img src="https://img.shields.io/github/v/release/BerndHagen/QuickNotes-Knowledge-Workspace?display_name=tag&sort=semver&style=flat-square&color=2d6871" alt="Latest stable release"></a>&nbsp;&nbsp;
  <a href="https://github.com/BerndHagen/QuickNotes-Knowledge-Workspace/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square" alt="License"></a>&nbsp;&nbsp;
  <img src="https://img.shields.io/badge/Platform-Windows%20%C2%B7%20Web-9f9f9f?style=flat-square" alt="Platform">&nbsp;&nbsp;
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react" alt="React Version">&nbsp;&nbsp;
  <img src="https://img.shields.io/badge/Electron-45-47848F?style=flat-square&logo=electron" alt="Electron Version">&nbsp;&nbsp;
  <img src="https://img.shields.io/badge/Status-Active-brightgreen?style=flat-square" alt="Status">
</p>

**QuickNotes** is a note-taking app for Windows and the browser. Write formatted documents, take handwritten notes on real pages, map ideas on an endless canvas, and keep tasks, projects, meetings and journals in purpose-built workspaces. Everything is saved on your device and works offline.

If you want your notes on more than one computer, connect your own free [Supabase](https://supabase.com) project. QuickNotes sets it up for you. There is no QuickNotes server and no subscription: your notes live on your devices and in a database that belongs to you.

**[Download for Windows](https://github.com/BerndHagen/QuickNotes-Knowledge-Workspace/releases/latest)** or **[try it in the browser](https://berndhagen.github.io/QuickNotes-Knowledge-Workspace/)** (notes stay in that browser).

## Features

**Writing and drawing**

- **Documents** with real page layout: headings, fonts, tables, images, checklists, callouts, code blocks, rulers, tab stops, page breaks and PDF export
- **Paper** for handwriting: A4, A5, Letter or free-size pages with ruled, dotted or grid patterns, a pressure-sensitive pen, highlighter, eraser and shapes
- **Canvas** for thinking spatially: an endless board with ink, sticky notes, index cards, images, shapes and links between notes
- **Annotations** on images and PDFs that never alter the original file

**Planning**

- **Workspaces** for task lists, project boards, meetings, daily journals, idea boards, shopping lists and weekly plans, each with starter templates
- **Meetings** with agenda, timer, attendees, decisions, action items, audio recording and transcripts
- **Today** and **My Tasks** collect due tasks, reminders and checklist items from every note, with recurring tasks and reminders

**Finding and connecting**

- **Search** across titles, text, headings, tags, structured fields and text recognized in images and PDFs
- **Links between notes** with backlinks and previews, so related notes stay one click apart
- **Folders, tags, favorites, pins and Smart Views** (saved filters) to organize large collections
- **Text recognition** for images and PDFs that runs on your device; external processing is off unless you allow it

**Your data**

- **Local first:** every change is saved on your device before anything else happens, and the app works fully offline
- **Sync across devices** with your own Supabase project, including sharing notes with view or edit access, comments and mentions
- **Backups:** export your whole workspace as one `.qnotes` file and restore it anywhere; version history for documents and workspaces
- **Import and export** Markdown, plain text and HTML; export PDF, images, JSON and complete backups

**Everywhere**

- **Windows app** with automatic updates, or the browser version, installable as a web app
- Light, dark and system themes, full keyboard navigation and screen-reader support
- Interface in English, German, Spanish, French, Portuguese, Chinese, Hindi, Arabic and Russian

## Table of Contents

1. [Getting Started](#getting-started)
   - [Install on Windows](#install-on-windows)
   - [Use in the Browser](#use-in-the-browser)
   - [Sync Across Devices](#sync-across-devices)
   - [Updates](#updates)
2. [Your Data and Privacy](#your-data-and-privacy)
3. [For Developers](#for-developers)
   - [Run from Source](#run-from-source)
   - [Project Structure](#project-structure)
   - [Architecture](#architecture)
   - [Supabase Backend](#supabase-backend)
   - [Testing](#testing)
   - [Releases](#releases)
4. [Contributing](#contributing)
5. [License](#license)
6. [Screenshots](#screenshots)

## Getting Started

### Install on Windows

1. Download `QuickNotes-Setup-<version>.exe` from the [latest release](https://github.com/BerndHagen/QuickNotes-Knowledge-Workspace/releases/latest).
2. Run it. QuickNotes installs for your Windows account only, needs no administrator rights, and opens when it is done.
3. Choose **Create local workspace** and start writing.

Your notes are stored in `%APPDATA%\QuickNotes`. Uninstalling keeps them, and reinstalling finds them again.

> The installer is not code-signed, so Windows SmartScreen may show *"Windows protected your PC"*. Click **More info**, then **Run anyway**. Every installer is built by the public [release workflow](.github/workflows/release.yml) from the tagged source code.

### Use in the Browser

Open the [web version](https://berndhagen.github.io/QuickNotes-Knowledge-Workspace/) and choose **Create local workspace**. Notes are kept in that browser on that device. Use **Install** in your browser's address bar to add it like an app; it then also works offline.

### Sync Across Devices

Sync is optional. It uses a free Supabase project that you own, so no one else stores your notes. On the start screen, choose **Sync across devices**.

**Set it up for me** (Windows app)

1. In Supabase, open **Account → [Access Tokens](https://supabase.com/dashboard/account/tokens)** and create a token.
2. Paste it into QuickNotes. Pick an existing project or let QuickNotes create a new one.
3. Choose a username, email address and password.

QuickNotes creates the database and storage, closes public sign-up so that only accounts you create can sign in, creates your account and signs you in. It also runs Supabase's security check and shows the result. The token is used for this setup only and is never saved. Use a project that is only for QuickNotes.

Supabase's free plan allows two active projects per person, counted across all organizations you own or administer. If you have reached that limit, pick an existing project or pause one in Supabase.

**I already have a project** (Windows app and browser)

Enter the project URL and the **publishable key** (Supabase → Project Settings → API Keys), then sign in. This is also how you add a second computer: **Settings → Sync → Sync project** shows both values with copy buttons. QuickNotes refuses secret and `service_role` keys, because anyone holding one could bypass every access rule.

Use the email address of your Supabase account for your QuickNotes account. Supabase's built-in email service only sends password-reset emails to members of your Supabase organization, unless you set up your own email server.

### Updates

The Windows app checks for updates when it starts and every few hours. A new version downloads in the background, and **Restart to update** installs it after saving your work.

Some updates add to the database. When that happens, **Settings → Sync** shows **Update database**: enter an access token once and QuickNotes adds only what is missing. Until then, sync pauses and your changes wait safely on your computer. Updates only ever add to the database, so a computer that has not updated yet keeps syncing.

## Your Data and Privacy

- **On your device:** notes, drawings, attachments and recordings are stored locally (in `%APPDATA%\QuickNotes` for the Windows app, in the browser's storage for the web version).
- **With sync:** your data goes to your own Supabase project and nowhere else. Row Level Security limits every account to its own notes and to notes explicitly shared with it. Release testing checks this against a real project: a second account and an anonymous visitor are denied every read, change, deletion and file access to someone else's data.
- **Text recognition** runs locally. Features that would send content to an external service are off until you turn them on and confirm.
- **Backups** are ordinary `.qnotes` files you control. See [backup and restore](docs/backup-restore.md) and [recovery](docs/recovery.md).

More detail: [security model](docs/security-model.md), [data safety](docs/data-safety.md), [known limitations](docs/known-limitations.md).

## For Developers

### Run from Source

Requires Node.js 22 (see `.nvmrc`) and npm 10.9.4 (pinned in `package.json`).

```bash
git clone https://github.com/BerndHagen/QuickNotes-Knowledge-Workspace.git
cd QuickNotes-Knowledge-Workspace
npm ci
npm run dev             # browser version at http://localhost:5173
npm run desktop:start   # Windows app
```

No backend or environment variables are needed for a local workspace.

| Command | Result |
|---------|--------|
| `npm run build` / `npm run preview` | Web build in `dist/` |
| `npm run desktop:package` | Windows installer in `release/` |
| `npm run lint` | ESLint |
| `npm run icons:update` | Regenerates all app icons from `images/quicknotes-logo.svg` |

Web builds use the base path `/QuickNotes-Knowledge-Workspace/`; set `VITE_BASE_PATH` (for example `VITE_BASE_PATH=/`) when deploying elsewhere. The Windows app serves its files from its own `app://quicknotes/` address and never includes a backend from your environment files.

### Project Structure

```text
.github/workflows/   Pages deployment and release builds (web archive, Windows installer)
desktop/             Electron main process: window, app:// protocol, Supabase setup, updates
docs/                Architecture, data-safety and security documentation
e2e/                 Browser tests (Playwright)
e2e-desktop/         Tests that drive the real Windows app
images/              Logo and screenshots
public/              Static files, service worker, icons, OCR engine
scripts/             Build, release, icon and test helpers
src/components/      Application interface, editors and workspaces
src/lib/             Storage, sync, search, capture and backend logic
src/store/           Application state
supabase/            Database migrations, tests and optional Edge Functions
```

### Architecture

QuickNotes is a React 18 application built with Vite. The same code runs in the browser and, wrapped in Electron, as the Windows app.

- **Local storage first.** Every edit is written to IndexedDB (through Dexie) together with an entry in a sync queue. The interface reports "saved" only after that write succeeds.
- **Separate editors, separate formats.** Documents use TipTap/ProseMirror and store sanitized HTML. Workspaces store structured JSON. Paper and Canvas store pages and objects individually, so a large drawing never travels as one blob.
- **Original files stay untouched.** Search indexes, recognized text and annotations sit next to the original images, PDFs, audio and ink and never overwrite them.
- **Sync is optional and cautious.** With a backend connected, queued changes upload in dependency order; conflicts that cannot be merged safely are kept for you to review instead of being overwritten.

Further reading: [sync architecture](docs/sync-architecture.md) and [behavior](docs/sync-behavior.md), [storage schema](docs/storage-schema.md), [Document, Paper and Canvas](docs/document-paper-canvas-architecture.md), [knowledge system](docs/knowledge-system-architecture.md), [capture and recognition](docs/intelligence-capture-architecture.md), [design system](docs/design-system.md).

### Supabase Backend

The database schema, access rules, storage policies and server functions are defined in `supabase/migrations/`. A connected project is chosen at run time: a connection made in the app (saved on the device) takes precedence over one built into a deployment with `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (see `.env.example`). Both pass the same checks, and a build fails if those variables contain a secret key.

**Schema version.** `public.quicknotes_schema_version()` returns the version of the newest migration a database has received. Before syncing, the app compares it with the newest migration it was built with:

| Database is | The app |
|-------------|---------|
| the same version | syncs |
| newer | keeps syncing and suggests an app update |
| older, or has QuickNotes tables but no version | pauses sync and keeps changes on the device until the database is updated |
| empty | offers setup |

Rules for new migrations: only add (tables, columns, functions), never remove or rename; and end every migration by redefining `quicknotes_schema_version()` to return its own version. A unit test fails if a migration forgets this.

**Setting up a project by hand.** The Windows app does this automatically. Without it:

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

Then, in the Supabase dashboard, turn off **Allow new users to sign up** if the project is only for you (add accounts under Authentication → Users), add your app URL to **Redirect URLs**, and connect with **I already have a project**. Avoid pasting migrations into the SQL editor: without a migration history QuickNotes cannot tell which updates a project still needs.

More detail: [migrations](docs/migrations.md), [security model](docs/security-model.md).

### Testing

```bash
npm test                 # unit and integration tests (Vitest)
npm run test:e2e         # browser tests against the production build
npm run test:desktop     # the real Windows app, after npm run desktop:build
```

The desktop tests run with a throwaway profile and a hidden window, so they never touch an installed copy or your screen. Set `QUICKNOTES_E2E_EXECUTABLE` to test an installed build. With `QN_E2E_SUPABASE_TOKEN` set, they also set up a real Supabase project through the app, sync between two simulated computers and test a database update; `npm run verify:isolation` then checks against that project that accounts cannot reach each other's data.

### Releases

1. Update `version` in `package.json` (the only place the version is kept).
2. Add release notes as `docs/releases/v<version>.md` (see [TEMPLATE.md](docs/releases/TEMPLATE.md)).
3. Push a tag `v<version>`.

The release workflow then publishes the web archive and builds, tests and attaches the Windows installer together with the `latest.yml` file the app reads for updates. Every push to `main` also refreshes the *Latest Build* preview release and deploys the web version to GitHub Pages.

## Contributing

Bug reports, fixes, tests, translations and documentation improvements are welcome. Please keep changes consistent with the existing architecture, keep the local-only mode fully working, and don't add controls for features that don't work yet.

Report problems through [GitHub Issues](https://github.com/BerndHagen/QuickNotes-Knowledge-Workspace/issues) with steps to reproduce, what you expected, what happened, and your system and browser. Remove personal notes, tokens, email addresses and private URLs from logs and screenshots before posting. For questions, use [Discussions](https://github.com/BerndHagen/QuickNotes-Knowledge-Workspace/discussions).

## License

QuickNotes is distributed under the [GNU General Public License v3.0](LICENSE).

## Screenshots

If you'd like a preview of QuickNotes before using it, the screenshots below show the application's main workspaces and workflows. Note that future updates may introduce additional functionality.

<table>
  <tr>
    <th>QuickNotes - Document Workspace</th>
    <th>QuickNotes - Paper Workspace</th>
  </tr>
  <tr>
    <td><a href="images/quicknotes-3-document.png"><img src="images/quicknotes-3-document.png" alt="QuickNotes Document Workspace" width="450"></a></td>
    <td><a href="images/quicknotes-3-paper.png"><img src="images/quicknotes-3-paper.png" alt="QuickNotes Paper Workspace" width="450"></a></td>
  </tr>
  <tr>
    <th>QuickNotes - Canvas Workspace</th>
    <th>QuickNotes - Meeting Workspace</th>
  </tr>
  <tr>
    <td><a href="images/quicknotes-3-canvas.png"><img src="images/quicknotes-3-canvas.png" alt="QuickNotes Canvas Workspace" width="450"></a></td>
    <td><a href="images/quicknotes-3-meeting.png"><img src="images/quicknotes-3-meeting.png" alt="QuickNotes Meeting Workspace" width="450"></a></td>
  </tr>
  <tr>
    <th>QuickNotes - Global Search</th>
    <th>QuickNotes - Task Center</th>
  </tr>
  <tr>
    <td><a href="images/quicknotes-3-search.png"><img src="images/quicknotes-3-search.png" alt="QuickNotes Global Search" width="450"></a></td>
    <td><a href="images/quicknotes-3-tasks.png"><img src="images/quicknotes-3-tasks.png" alt="QuickNotes Task Center" width="450"></a></td>
  </tr>
  <tr>
    <th>QuickNotes - Project Board</th>
    <th>QuickNotes - Daily Journal</th>
  </tr>
  <tr>
    <td><a href="images/quicknotes-3-project.png"><img src="images/quicknotes-3-project.png" alt="QuickNotes Project Board" width="450"></a></td>
    <td><a href="images/quicknotes-3-journal.png"><img src="images/quicknotes-3-journal.png" alt="QuickNotes Daily Journal" width="450"></a></td>
  </tr>
  <tr>
    <th>QuickNotes - Idea Board</th>
    <th>QuickNotes - Shopping List</th>
  </tr>
  <tr>
    <td><a href="images/quicknotes-3-ideas.png"><img src="images/quicknotes-3-ideas.png" alt="QuickNotes Idea Board" width="450"></a></td>
    <td><a href="images/quicknotes-3-shopping.png"><img src="images/quicknotes-3-shopping.png" alt="QuickNotes Shopping List" width="450"></a></td>
  </tr>
</table>
