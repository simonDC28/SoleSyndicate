-- Website feedback from members. It shows in the reviews section on the home page.
-- Safe to run more than once. Paste into Supabase > SQL Editor and click Run.

create table if not exists public.site_feedback (
  id bigint generated always as identity primary key,
  author_name text not null check (char_length(author_name) between 1 and 60),
  author_email text,
  rating integer not null check (rating between 1 and 5),
  message text not null check (char_length(message) between 5 and 280),
  created_at timestamptz not null default now()
);

alter table public.site_feedback enable row level security;

drop policy if exists "Feedback is public to read" on public.site_feedback;
create policy "Feedback is public to read" on public.site_feedback
  for select to anon, authenticated using (true);

drop policy if exists "Anyone can send feedback" on public.site_feedback;
create policy "Anyone can send feedback" on public.site_feedback
  for insert to anon, authenticated
  with check (true);

-- Visitors can read the public columns only (never the email) and add new rows.
revoke all on public.site_feedback from anon, authenticated;
grant select (id, author_name, rating, message, created_at) on public.site_feedback to anon, authenticated;
grant insert (author_name, author_email, rating, message) on public.site_feedback to anon, authenticated;

notify pgrst, 'reload schema';
