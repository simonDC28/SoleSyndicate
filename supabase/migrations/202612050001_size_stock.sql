-- Stock for each size (for example "US 8" has 2). Safe to run more than once.
-- Paste into Supabase > SQL Editor and click Run.

alter table public.listings add column if not exists stock integer not null default 1;
alter table public.listings add column if not exists option_stocks jsonb;

-- Buying takes stock away from the chosen size and from the total, in one step,
-- so two buyers can never get the last pair.
drop function if exists public.purchase_listing_stock(text, integer);
drop function if exists public.purchase_listing_stock(text, integer, text);

create or replace function public.purchase_listing_stock(
  p_listing_id text,
  p_qty integer,
  p_option text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.listings%rowtype;
  v_have integer;
begin
  if p_qty is null or p_qty < 1 then
    raise exception 'Invalid quantity';
  end if;

  select * into v_row from public.listings where id::text = p_listing_id for update;
  if not found then
    raise exception 'Listing not found';
  end if;

  if p_option is not null
     and v_row.option_stocks is not null
     and v_row.option_stocks ? p_option then
    v_have := coalesce((v_row.option_stocks ->> p_option)::integer, 0);
    if v_have < p_qty then
      raise exception 'Not enough stock';
    end if;
    update public.listings
       set option_stocks = jsonb_set(option_stocks, array[p_option], to_jsonb(v_have - p_qty)),
           stock = greatest(0, coalesce(stock, 0) - p_qty)
     where id = v_row.id;
  else
    if coalesce(v_row.stock, 0) < p_qty then
      raise exception 'Not enough stock';
    end if;
    update public.listings set stock = stock - p_qty where id = v_row.id;
  end if;
end;
$$;

revoke all on function public.purchase_listing_stock(text, integer, text) from public;
grant execute on function public.purchase_listing_stock(text, integer, text) to anon, authenticated;

notify pgrst, 'reload schema';
