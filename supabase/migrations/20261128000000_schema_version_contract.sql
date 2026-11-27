-- Schema version contract.
--
-- A QuickNotes client compares this value with the newest migration it was
-- built with: an older database pauses synchronization until it is updated,
-- and a newer one asks for an application update. The value is a constant
-- rather than a lookup in supabase_migrations, because a project may hold
-- other applications' migrations, and a schema applied through the SQL editor
-- has no migration history at all.
--
-- RULE: every later migration ends by redefining this function to return its
-- own version (src/lib/backendSchema.test.js enforces it). Migrations must
-- stay additive, so a client one version behind keeps working.
create or replace function public.quicknotes_schema_version()
returns text
language sql
immutable
set search_path = ''
as $$
  select '20261128000000'::text
$$;

comment on function public.quicknotes_schema_version() is
  'The QuickNotes schema version of this database; redefined by every migration.';

revoke all on function public.quicknotes_schema_version() from public;
grant execute on function public.quicknotes_schema_version() to anon, authenticated;
