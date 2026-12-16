-- Up to 5 photos per listing (first photo stays in `image` as the cover).
alter table public.listings
  add column if not exists images jsonb not null default '[]'::jsonb;

alter table public.listings
  drop constraint if exists listings_images_max_5;
alter table public.listings
  add constraint listings_images_max_5
  check (jsonb_typeof(images) = 'array' and jsonb_array_length(images) <= 5);
