# Sync architecture

## Adapters

QuickNotes deliberately has several bounded synchronizers:

| Domain | Local authority | Remote domain |
| --- | --- | --- |
| Notes and catalog | Zustand plus Dexie canonical rows/snapshots | notes, folders, tags, saved views, templates, versions |
| Paper/Canvas | spatial documents/pages/objects/resources | spatial tables and image resources |
| Capture | resources/blobs/links/recognized content | private Storage plus capture tables |
| Annotation | annotation documents/pages/objects | annotation tables |

This separation prevents a PDF/audio upload or large spatial graph from being
embedded into `noteData` or routed through unrelated adapters.

## Delivery contract

Each outbox row is owner scoped and carries an immutable mutation ID. Updates
for one identity coalesce, but completion acknowledges only the exact mutation
that was sent. Canonical mutation and queue insertion are atomic. Stable IDs,
upserts, and safe deletes provide at-least-once replay behavior.

Capture upload order is resource bytes, metadata, link, then recognition;
deletion reverses dependencies. Large payloads use authenticated TUS. Download
hydration verifies SHA-256 before publishing a usable local attachment.

The active workspace owner gates every local adapter and intelligence job.
Web Locks serialize same-owner sync across supporting tabs; BroadcastChannel
plus a storage-event fallback reconciles committed cross-tab note changes.

## Server authority

Supabase Auth and RLS decide remote visibility/mutation rights. The client is
not an authorization boundary. Shared document and structured workspace edits
use `update_shared_note_checked`, with the last accepted server timestamp as a
compare-and-set precondition. Shared Paper, Canvas and Idea Board graph edits
use `apply_spatial_changes_checked`: permission and revision checks, graph
changes and the commit marker are one transaction. Direct spatial table writes
and annotation writes remain owner-only. Capture reads/corrections follow the
source note permission. Realtime is an invalidation/refresh signal, not proof
that a local write committed.

Owned notes also use compare-and-set updates against the accepted server
timestamp. Local clocks never establish whether a competing cloud write
occurred. Mutation receipts distinguish committed retries from other editors'
changes. Shared drafts are durable in account-scoped IndexedDB rows and writes
are serialized per note; newer drafts survive older responses. Each adapter
acknowledges only its own outbox rows.

The note timestamp trigger uses the clock after acquiring the row lock, with a
one-microsecond minimum increase over the previous revision. Transaction start
times cannot move a revision backward, including during queued concurrent saves.
