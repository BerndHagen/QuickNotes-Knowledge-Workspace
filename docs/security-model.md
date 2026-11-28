# Security model

## Trust boundaries

The browser client, imported files, note HTML, URLs, recognition/provider
responses, and sync payloads are untrusted. Supabase RLS, Storage policies,
RPC validation, triggers, and authenticated server functions enforce remote
authorization; hiding a control is not enforcement.

Owner IDs are derived from the authenticated session/server policy. Local
stores and queues are owner scoped to prevent account switching from exposing
another workspace. Sharing grants note/resource reads and only the documented
correction/document permissions. Accepted edit recipients can save structured
notes and spatial workspaces through checked RPCs. Those functions derive
ownership from the source note, enforce active edit permission, reject stale
revisions and preserve graph constraints in one transaction. Direct spatial
table writes and annotation writes remain owner-only. Revocation removes remote
visibility immediately. The rollback-only checks in
`supabase/tests/workspace_collaboration.sql` exercise authenticated editor/viewer
roles, stale writes, retries, graph rollback, direct-write denial and revocation.

## Content and imports

Rendered rich HTML is sanitized. External URLs use validated protocols and
new-window links prevent opener access. Backup/import parsing is bounded,
rejects unsafe object keys and invalid references, and validates binary SHA-256
before a single import write. PDF scripting/evaluation is disabled.

The production CSP limits scripts, workers, connections, frames, and objects.
The current GitHub Pages-style static deployment cannot set every HTTP-only
header (notably `frame-ancestors`); deployments behind a configurable server
should add CSP and anti-framing headers at the HTTP layer.

## Secrets and providers

A client only ever holds a project's URL and its publishable (or legacy anon)
key, whether the connection was made in the app or built into a deployment.
`src/lib/backendConfig.js` rejects secret and `service_role` keys when they are
entered, when a saved connection is read back, and in build variables; a build
whose `VITE_` variables contain a secret key fails. There is no QuickNotes-run
backend: each user connects their own Supabase project.

Paid provider credentials are server-held Edge Function secrets and are never
accepted from application UI or stored in notes/backups. Local-only privacy
mode cannot fall back to browser-managed/external processing. External work
requires explicit mode, fresh operation consent, authentication, bounded input,
and a successful live capability probe.

Current release checks report no production dependency vulnerability with
`npm audit --omit=dev`. Supabase Auth leaked-password protection requires a
paid Supabase plan and is not enabled by the setup; project owners on such a
plan can turn it on.

## Desktop application

The Windows app runs the same interface in a sandboxed Electron window with
context isolation. The page has no Node.js access; its only bridge is a frozen
`quicknotesDesktop` object with a few narrow requests. Files are served from
the bundle under `app://quicknotes/`, with path traversal rejected. Other
navigation is blocked, links open in the browser, and permissions are limited
to audio recording, notifications, clipboard and full screen.

"Set it up for me" runs in the main process. The Supabase access token arrives
with a single request and is never stored; the project's secret key is fetched
only to create the owner's account and never reaches the page. The page
receives the project URL and publishable key and nothing else. Setup closes
public sign-up, so only accounts the owner creates can sign in.

Updates come from GitHub Releases and are checked against the SHA-512 in the
release's `latest.yml`. The installer is not code-signed, so Windows shows no
verified publisher.

## Verified isolation

`scripts/verify-cloud-isolation.mjs` runs against a real project with two
accounts. Account A stores a folder, tag, note and a PDF file; account B and an
anonymous client then try to read, filter by id, change, delete, impersonate,
download, list, overwrite and remove them and to use the sharing functions.
Every attempt must fail. A then shares the note read-only: B must see exactly
that note, be unable to change or delete it, and lose it when A revokes the
share.
