begin;

create table if not exists public.guestbook_entries (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) <= 30 and name ~ '[^[:space:]]'),
  message text not null check (char_length(message) <= 500 and message ~ '[^[:space:]]'),
  created_at timestamptz not null default now()
);

create index if not exists guestbook_entries_newest_idx
  on public.guestbook_entries (created_at desc, id desc);

alter table public.guestbook_entries enable row level security;

revoke all on table public.guestbook_entries from public, anon, authenticated;
grant select, insert (name, message) on table public.guestbook_entries to anon, authenticated;

drop policy if exists "Read public guestbook" on public.guestbook_entries;
create policy "Read public guestbook" on public.guestbook_entries
  for select to anon, authenticated using (true);

drop policy if exists "Sign public guestbook" on public.guestbook_entries;
create policy "Sign public guestbook" on public.guestbook_entries
  for insert to anon, authenticated with check (true);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public' and tablename = 'guestbook_entries'
  ) then
    alter publication supabase_realtime add table public.guestbook_entries;
  end if;
end;
$$;

commit;
