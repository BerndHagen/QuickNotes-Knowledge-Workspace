-- Compare-and-set timestamps must advance after the row lock is obtained.
-- NOW() is the transaction start time, so a transaction that waits behind
-- another writer can otherwise publish an older (or identical) revision.
create or replace function private.stamp_note_revision()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := greatest(clock_timestamp(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;

revoke all on function private.stamp_note_revision() from public, anon, authenticated;
create or replace trigger update_notes_updated_at
before update on public.notes
for each row execute function private.stamp_note_revision();
