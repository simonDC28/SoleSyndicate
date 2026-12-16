-- Security hardening. Safe to run more than once.
-- Paste into Supabase > SQL Editor and click Run.

-- 1) Stock can only be taken by a signed-in member, and never from their own listing.
--    Before this, anyone on the internet (even without an account) could call this
--    function again and again and empty the stock of every listing.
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
  if auth.uid() is null then
    raise exception 'Please sign in to place an order';
  end if;
  if p_qty is null or p_qty < 1 or p_qty > 20 then
    raise exception 'Invalid quantity';
  end if;

  select * into v_row from public.listings where id::text = p_listing_id for update;
  if not found then
    raise exception 'Listing not found';
  end if;

  if v_row.owner_id = auth.uid()
     or (v_row.owner_email is not null
         and lower(v_row.owner_email) = lower(coalesce(auth.jwt() ->> 'email', ''))) then
    raise exception 'You cannot buy your own listing';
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

revoke all on function public.purchase_listing_stock(text, integer, text) from public, anon;
grant execute on function public.purchase_listing_stock(text, integer, text) to authenticated;

-- 2) Feedback form: slow down spam. At most 10 messages a minute for the whole site
--    and 3 an hour for the same email address.
create or replace function public.limit_site_feedback()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (select count(*) from public.site_feedback
       where created_at > now() - interval '1 minute') >= 10 then
    raise exception 'Too many messages right now. Please try again in a minute.';
  end if;
  if new.author_email is not null
     and (select count(*) from public.site_feedback
           where lower(author_email) = lower(new.author_email)
             and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'You have already sent a few messages. Please try again later.';
  end if;
  return new;
end;
$$;

drop trigger if exists site_feedback_limit on public.site_feedback;
create trigger site_feedback_limit
  before insert on public.site_feedback
  for each row execute function public.limit_site_feedback();

notify pgrst, 'reload schema';
