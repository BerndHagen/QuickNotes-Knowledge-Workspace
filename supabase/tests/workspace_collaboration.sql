-- Run after migrations. All test accounts and content are rolled back.
begin;
do $$
#variable_conflict use_variable
declare
  owner_id uuid := gen_random_uuid();
  editor_id uuid := gen_random_uuid();
  viewer_id uuid := gen_random_uuid();
  note_id uuid := gen_random_uuid();
  other_note_id uuid := gen_random_uuid();
  object_id uuid := gen_random_uuid();
  mutation_id uuid := gen_random_uuid();
  share_id uuid;
  result jsonb;
  original_time timestamptz;
  document jsonb := '{"kind":"canvas","settings":{},"viewport":{}}';
  object_data jsonb;
begin
  insert into auth.users (id,email,raw_user_meta_data) values
    (owner_id, owner_id::text || '@example.invalid', '{}'),
    (editor_id, editor_id::text || '@example.invalid', '{}'),
    (viewer_id, viewer_id::text || '@example.invalid', '{}');
  insert into public.notes (id,user_id,title,note_type,updated_at) values
    (note_id,owner_id,'Collaboration test','canvas',clock_timestamp() + interval '1 minute'),
    (other_note_id,owner_id,'Other workspace','canvas',clock_timestamp());
  insert into public.shared_notes (note_id,shared_by,shared_with,email,permission,status,share_link)
    values (note_id,owner_id,editor_id,editor_id::text || '@example.invalid','edit','accepted',replace(gen_random_uuid()::text,'-','')) returning id into share_id;
  insert into public.accepted_shares (note_id,user_id,permission,share_id) values (note_id,editor_id,'edit',share_id);
  insert into public.shared_notes (note_id,shared_by,shared_with,email,permission,status,share_link)
    values (note_id,owner_id,viewer_id,viewer_id::text || '@example.invalid','view','accepted',replace(gen_random_uuid()::text,'-','')) returning id into share_id;
  insert into public.accepted_shares (note_id,user_id,permission,share_id) values (note_id,viewer_id,'view',share_id);

  perform set_config('request.jwt.claim.sub',editor_id::text,true);
  select updated_at into original_time from public.notes where id=note_id;
  set local role authenticated;
  result := public.update_shared_note_checked(note_id,'{"title":"Editor saved"}',original_time);
  if not (result->>'saved')::boolean then raise exception 'Editor note save failed'; end if;
  if (result->'note'->>'updated_at')::timestamptz <= original_time then raise exception 'Note revision did not advance'; end if;
  result := public.update_shared_note_checked(note_id,'{"title":"Stale write"}',original_time - interval '1 second');
  if (result->>'saved')::boolean or result->'note'->>'title' <> 'Editor saved' then raise exception 'Stale note save overwrote content'; end if;
  begin
    perform public.update_shared_note_checked(note_id,jsonb_build_object('user_id',editor_id), (select updated_at from public.notes where id=note_id));
    raise exception 'Ownership patch was accepted';
  exception when sqlstate '22023' then null; end;

  object_data := jsonb_build_array(jsonb_build_object('id',object_id,'kind','sticky','z_index',0,
    'bounds',jsonb_build_object('x',0,'y',0,'width',180,'height',120),'data',jsonb_build_object('text','First shared object')));
  result := public.apply_spatial_changes_checked(note_id,null,mutation_id,document,'[]',object_data,'{}','{}');
  if not (result->>'saved')::boolean or (result->'document'->>'revision')::int <> 1 then raise exception 'Shared graph save failed'; end if;
  if (select user_id from public.spatial_objects where id=object_id) <> owner_id then raise exception 'Graph owner changed'; end if;
  update public.spatial_objects set data = '{"text":"Bypass"}' where id=object_id;
  if found then raise exception 'Direct shared graph writes bypassed the checked RPC'; end if;
  result := public.apply_spatial_changes_checked(note_id,null,mutation_id,document,'[]',object_data,'{}','{}');
  if not (result->>'saved')::boolean or (result->'document'->>'revision')::int <> 1 then raise exception 'Retry was not idempotent'; end if;
  result := public.apply_spatial_changes_checked(note_id,0,gen_random_uuid(),document,'[]','[]','{}',array[object_id]);
  if (result->>'saved')::boolean or not exists(select 1 from public.spatial_objects where id=object_id) then raise exception 'Stale graph write was accepted'; end if;

  -- A malformed object rolls back the revision and the whole graph together.
  begin
    perform public.apply_spatial_changes_checked(note_id,1,gen_random_uuid(),document,'[]',
      jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'kind','invalid','bounds','{}'::jsonb,'data','{}'::jsonb)),'{}','{}');
    raise exception 'Invalid object was accepted';
  exception when check_violation then null; end;
  if (select revision from public.spatial_documents where spatial_documents.note_id=note_id) <> 1 then raise exception 'Failed graph partially committed'; end if;

  perform set_config('request.jwt.claim.sub',viewer_id::text,true);
  if not exists (select 1 from public.spatial_objects where id=object_id) then raise exception 'Viewer cannot read shared graph'; end if;
  begin
    perform public.update_shared_note_checked(note_id,'{"title":"Viewer write"}',(select updated_at from public.notes where id=note_id));
    raise exception 'Viewer edited note';
  exception when insufficient_privilege then null; end;
  begin
    perform public.apply_spatial_changes_checked(note_id,1,gen_random_uuid(),document,'[]','[]','{}','{}');
    raise exception 'Viewer edited graph';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',editor_id::text,true);
  begin
    perform public.apply_spatial_changes_checked(other_note_id,null,gen_random_uuid(),document,'[]','[]','{}','{}');
    raise exception 'Editor accessed unrelated workspace';
  exception when insufficient_privilege then null; end;
  reset role;
  delete from public.accepted_shares where user_id=editor_id;
  set local role authenticated;
  if exists (select 1 from public.spatial_objects where id=object_id) then raise exception 'Revoked editor can still read graph'; end if;
  begin
    perform public.apply_spatial_changes_checked(note_id,1,gen_random_uuid(),document,'[]','[]','{}','{}');
    raise exception 'Revoked editor saved';
  exception when insufficient_privilege then null; end;
  if has_function_privilege('anon','public.apply_spatial_changes_checked(uuid,bigint,uuid,jsonb,jsonb,jsonb,uuid[],uuid[])','execute') then
    raise exception 'Anonymous graph execution is permitted';
  end if;
  reset role;
end;
$$;
rollback;
