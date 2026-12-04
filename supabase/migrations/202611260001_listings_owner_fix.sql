-- Run this ONE script in Supabase > SQL Editor. Safe to run again.
-- It removes every old rule on "listings" (including leftovers from earlier scripts)
-- and sets up clean ones so a seller can delete their own listing.

alter table public.listings add column if not exists owner_id uuid references auth.users(id) on delete cascade;
alter table public.listings add column if not exists owner_email text;

update public.listings l
   set owner_id = u.id
  from auth.users u
 where l.owner_id is null
   and l.owner_email is not null
   and lower(u.email) = lower(l.owner_email);

-- Remove ALL existing policies on listings, whatever they are called.
do $$
declare r record;
begin
  for r in select policyname from pg_policies where schemaname = 'public' and tablename = 'listings' loop
    execute format('drop policy %I on public.listings', r.policyname);
  end loop;
end $$;

alter table public.listings enable row level security;
alter table public.listings no force row level security;

create policy "Listings are public" on public.listings
  for select using (true);

create policy "Sellers create own listings" on public.listings
  for insert to authenticated
  with check (auth.uid() = owner_id or lower(owner_email) = lower(coalesce(auth.jwt() ->> 'email', '')));

create policy "Sellers update own listings" on public.listings
  for update to authenticated
  using (auth.uid() = owner_id or lower(owner_email) = lower(coalesce(auth.jwt() ->> 'email', '')))
  with check (auth.uid() = owner_id or lower(owner_email) = lower(coalesce(auth.jwt() ->> 'email', '')));

create policy "Sellers delete own listings" on public.listings
  for delete to authenticated
  using (auth.uid() = owner_id or lower(owner_email) = lower(coalesce(auth.jwt() ->> 'email', '')));

grant select on public.listings to anon, authenticated;
grant insert, update, delete on public.listings to authenticated;

-- Backup delete path used by the app (checks ownership itself).
create or replace function public.delete_my_listing(p_listing_id text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_count integer;
begin
  if v_uid is null then
    raise exception 'You must be signed in to delete a listing.';
  end if;
  delete from public.listings
   where id::text = p_listing_id
     and (owner_id = v_uid or (v_email <> '' and lower(owner_email) = v_email));
  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

revoke all on function public.delete_my_listing(text) from public;
grant execute on function public.delete_my_listing(text) to authenticated;

notify pgrst, 'reload schema';

-- Check 1: should show exactly 4 policies.
select policyname, cmd, permissive from pg_policies
 where schemaname = 'public' and tablename = 'listings' order by cmd;

-- Check 2: who owns each listing (compare with the email you sign in with).
select id, name, owner_email, owner_id from public.listings order by created_at desc;
