-- Guard shared note edits and commit spatial graph changes atomically. Direct
-- graph DML stays owner-only; edit recipients use the narrow checked RPC.
alter table public.notes add column client_mutation_id uuid;
create or replace function private.update_shared_note_checked(
  p_note_id uuid, p_patch jsonb, p_expected_updated_at timestamptz,
  p_mutation_id uuid default gen_random_uuid(), p_previous_mutation_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  current_note public.notes;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  select * into current_note from public.notes where id = p_note_id for update;
  if not found or current_note.deleted or not exists (
    select 1 from public.accepted_shares
    where note_id = p_note_id and user_id = auth.uid() and permission = 'edit'
  ) then raise exception 'Edit permission is required' using errcode = '42501'; end if;
  if p_mutation_id is null then raise exception 'A mutation ID is required' using errcode = '22023'; end if;
  if current_note.updated_at is distinct from p_expected_updated_at
    and (p_previous_mutation_id is null or current_note.client_mutation_id is distinct from p_previous_mutation_id) then
    return jsonb_build_object('saved', false, 'note', to_jsonb(current_note));
  end if;
  -- Reuse the established field allowlist, validation, and recovery trigger.
  perform private.update_shared_note(p_note_id, p_patch);
  update public.notes set client_mutation_id = p_mutation_id where id = p_note_id;
  select * into current_note from public.notes where id = p_note_id;
  return jsonb_build_object('saved', true, 'note', to_jsonb(current_note));
end;
$$;

create or replace function public.update_shared_note_checked(
  p_note_id uuid, p_patch jsonb, p_expected_updated_at timestamptz,
  p_mutation_id uuid default gen_random_uuid(), p_previous_mutation_id uuid default null
) returns jsonb language sql security invoker set search_path = '' as $$
  select private.update_shared_note_checked(p_note_id, p_patch, p_expected_updated_at, p_mutation_id, p_previous_mutation_id);
$$;

alter table public.spatial_documents add column last_mutation_id uuid;

create or replace function private.apply_spatial_changes_checked(
  p_note_id uuid, p_expected_revision bigint, p_mutation_id uuid,
  p_document jsonb, p_pages jsonb, p_objects jsonb,
  p_delete_page_ids uuid[], p_delete_object_ids uuid[]
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  source_note public.notes;
  current_document public.spatial_documents;
  entry jsonb;
  page_record public.spatial_pages;
  object_record public.spatial_objects;
begin
  if actor is null then raise exception 'Not authenticated' using errcode = '28000'; end if;
  -- A parent lock also serializes creation of a previously absent document.
  select * into source_note from public.notes where id = p_note_id for update;
  if not found or source_note.deleted or (source_note.user_id <> actor and not exists (
    select 1 from public.accepted_shares
    where note_id = p_note_id and user_id = actor and permission = 'edit'
  )) then raise exception 'Edit permission is required' using errcode = '42501'; end if;
  if p_mutation_id is null or jsonb_typeof(p_document) is distinct from 'object'
    or jsonb_typeof(p_pages) is distinct from 'array' or jsonb_typeof(p_objects) is distinct from 'array'
    or jsonb_array_length(p_pages) > 200 or jsonb_array_length(p_objects) > 25000
    or coalesce(array_length(p_delete_page_ids, 1), 0) > 200
    or coalesce(array_length(p_delete_object_ids, 1), 0) > 25000
    or octet_length(p_document::text) + octet_length(p_pages::text) + octet_length(p_objects::text) > 25000000
  then raise exception 'Invalid spatial mutation' using errcode = '22023'; end if;
  if source_note.note_type not in ('paper', 'canvas', 'brainstorm')
    or p_document ->> 'kind' is distinct from (case when source_note.note_type = 'paper' then 'paper' else 'canvas' end)
  then raise exception 'Workspace kind does not match the note' using errcode = '22023'; end if;

  select * into current_document from public.spatial_documents where note_id = p_note_id for update;
  if found and current_document.last_mutation_id = p_mutation_id then
    return jsonb_build_object('saved', true, 'document', to_jsonb(current_document));
  end if;
  if current_document.revision is distinct from p_expected_revision then
    return jsonb_build_object('saved', false, 'document', case when current_document.note_id is null then null else to_jsonb(current_document) end);
  end if;

  insert into public.spatial_documents (note_id, user_id, kind, schema_version, revision, settings, viewport, last_mutation_id)
  values (p_note_id, source_note.user_id, p_document ->> 'kind', 1, coalesce(current_document.revision, 0) + 1,
    coalesce(p_document -> 'settings', '{}'::jsonb), coalesce(p_document -> 'viewport', '{}'::jsonb), p_mutation_id)
  on conflict (note_id) do update set
    revision = excluded.revision, settings = excluded.settings, viewport = excluded.viewport,
    last_mutation_id = excluded.last_mutation_id, updated_at = clock_timestamp();

  -- Only rows belonging to this graph may be deleted or replaced. Composite
  -- foreign keys enforce that pages and objects retain the parent's owner.
  for entry in select value from jsonb_array_elements(p_pages) loop
    page_record := jsonb_populate_record(null::public.spatial_pages, entry);
    if exists (select 1 from public.spatial_pages where id = page_record.id and note_id <> p_note_id)
      then raise exception 'Page belongs to another workspace' using errcode = '42501'; end if;
    insert into public.spatial_pages (id, note_id, user_id, schema_version, sort_order, name, size, width, height, pattern, surface)
    values (page_record.id, p_note_id, source_note.user_id, 1, coalesce(page_record.sort_order, 0), coalesce(page_record.name, ''),
      page_record.size, page_record.width, page_record.height, page_record.pattern, page_record.surface)
    on conflict (id) do update set sort_order = excluded.sort_order, name = excluded.name,
      size = excluded.size, width = excluded.width, height = excluded.height, pattern = excluded.pattern,
      surface = excluded.surface, updated_at = clock_timestamp();
  end loop;
  for entry in select value from jsonb_array_elements(p_objects) loop
    object_record := jsonb_populate_record(null::public.spatial_objects, entry);
    if exists (select 1 from public.spatial_objects where id = object_record.id and note_id <> p_note_id)
      then raise exception 'Object belongs to another workspace' using errcode = '42501'; end if;
    if object_record.kind = 'image' and not exists (
      select 1 from public.resources resource where resource.id::text = object_record.data ->> 'resourceId'
      and (resource.user_id = actor or exists (
        select 1 from public.spatial_objects existing where existing.note_id = p_note_id
          and existing.data ->> 'resourceId' = resource.id::text
      ))
    ) then raise exception 'Image resource is not accessible' using errcode = '42501'; end if;
    insert into public.spatial_objects (id, note_id, page_id, user_id, schema_version, kind, z_index, bounds, data)
    values (object_record.id, p_note_id, object_record.page_id, source_note.user_id, 1,
      object_record.kind, coalesce(object_record.z_index, 0), object_record.bounds, object_record.data)
    on conflict (id) do update set page_id = excluded.page_id, kind = excluded.kind,
      z_index = excluded.z_index, bounds = excluded.bounds, data = excluded.data, updated_at = clock_timestamp();
  end loop;
  delete from public.spatial_objects where note_id = p_note_id and id = any(p_delete_object_ids);
  delete from public.spatial_pages where note_id = p_note_id and id = any(p_delete_page_ids);
  if (select count(*) from public.spatial_pages where note_id = p_note_id) > 200
    or (select count(*) from public.spatial_objects where note_id = p_note_id) > 25000
  then raise exception 'Workspace size limit exceeded' using errcode = '22023'; end if;
  select * into current_document from public.spatial_documents where note_id = p_note_id;
  return jsonb_build_object('saved', true, 'document', to_jsonb(current_document));
end;
$$;

create or replace function public.apply_spatial_changes_checked(
  p_note_id uuid, p_expected_revision bigint, p_mutation_id uuid,
  p_document jsonb, p_pages jsonb, p_objects jsonb,
  p_delete_page_ids uuid[], p_delete_object_ids uuid[]
) returns jsonb language sql security invoker set search_path = '' as $$
  select private.apply_spatial_changes_checked(p_note_id, p_expected_revision, p_mutation_id,
    p_document, p_pages, p_objects, p_delete_page_ids, p_delete_object_ids);
$$;

revoke all on function private.update_shared_note_checked(uuid, jsonb, timestamptz, uuid, uuid) from public, anon;
revoke all on function public.update_shared_note_checked(uuid, jsonb, timestamptz, uuid, uuid) from public, anon;
revoke all on function private.apply_spatial_changes_checked(uuid, bigint, uuid, jsonb, jsonb, jsonb, uuid[], uuid[]) from public, anon;
revoke all on function public.apply_spatial_changes_checked(uuid, bigint, uuid, jsonb, jsonb, jsonb, uuid[], uuid[]) from public, anon;
grant execute on function private.update_shared_note_checked(uuid, jsonb, timestamptz, uuid, uuid) to authenticated;
grant execute on function public.update_shared_note_checked(uuid, jsonb, timestamptz, uuid, uuid) to authenticated;
grant execute on function private.apply_spatial_changes_checked(uuid, bigint, uuid, jsonb, jsonb, jsonb, uuid[], uuid[]) to authenticated;
grant execute on function public.apply_spatial_changes_checked(uuid, bigint, uuid, jsonb, jsonb, jsonb, uuid[], uuid[]) to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'spatial_documents') then
    alter publication supabase_realtime add table public.spatial_documents;
  end if;
end $$;
