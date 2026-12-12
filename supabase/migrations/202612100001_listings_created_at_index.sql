-- Performance lab (Part 9): the catalog query used by fetchListingsFromSupabase()
-- is  SELECT * FROM public.listings ORDER BY created_at DESC.
-- Without an index PostgreSQL sorts the whole table on every request.
-- With the current dataset (1 listing) this has no measurable effect; it is a
-- preventive change for when the marketplace grows. Safe to run more than once.

create index if not exists listings_created_at_desc_idx
  on public.listings (created_at desc);

-- Optional evidence for docs/performance-analysis.md (run in Supabase SQL Editor):
-- explain analyze select * from public.listings order by created_at desc;
