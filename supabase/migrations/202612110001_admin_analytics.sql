-- Numbers for the /admin page. Paste into Supabase > SQL Editor and click Run.
-- Safe to run again. Rows are read with to_jsonb(), so a column that your table
-- does not have is treated as empty instead of breaking the whole section.

drop function if exists public.admin_analytics(integer);

create function public.admin_analytics(p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin constant text := 'solesyndicateadmin@gmail.com';
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 365);
  v_today date := (now() at time zone 'Asia/Manila')::date;
  v_start date;
  v_rows jsonb;
  v_part jsonb;
  v_out jsonb := '{}'::jsonb;
  v_errors jsonb := '{}'::jsonb;
begin
  if lower(coalesce(auth.jwt() ->> 'email', '')) <> v_admin then
    raise exception 'Admin account only';
  end if;
  v_start := v_today - (v_days - 1);

  -- Members come from Supabase Auth, which always records the sign-up date.
  begin
    select coalesce(jsonb_agg(jsonb_build_object(
             'created_at', u.created_at,
             'email', u.email,
             'name', coalesce(u.raw_user_meta_data ->> 'name',
                              u.raw_user_meta_data ->> 'full_name',
                              split_part(u.email, '@', 1)),
             'provider', coalesce(u.raw_app_meta_data ->> 'provider', 'email'))), '[]'::jsonb)
      into v_rows
      from auth.users u
     where lower(coalesce(u.email, '')) <> v_admin;

    v_part := jsonb_build_object(
      'total', jsonb_array_length(v_rows),
      'new_in_period', (select count(*) from jsonb_array_elements(v_rows) r(j)
         where ((j ->> 'created_at')::timestamptz at time zone 'Asia/Manila')::date >= v_start),
      'by_day', (select jsonb_agg(jsonb_build_object('day', d::date, 'value',
           (select count(*) from jsonb_array_elements(v_rows) r(j)
             where ((j ->> 'created_at')::timestamptz at time zone 'Asia/Manila')::date = d::date)) order by d)
         from generate_series(v_start::timestamp, v_today::timestamp, interval '1 day') d),
      'by_provider', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'value', c) order by c desc), '[]'::jsonb)
         from (select j ->> 'provider' k, count(*) c from jsonb_array_elements(v_rows) r(j) group by 1) x),
      'recent', (select coalesce(jsonb_agg(j order by j ->> 'created_at' desc), '[]'::jsonb)
         from (select j from jsonb_array_elements(v_rows) r(j) order by j ->> 'created_at' desc limit 8) x));
    v_out := v_out || jsonb_build_object('users', v_part);
  exception when others then
    v_errors := v_errors || jsonb_build_object('users', sqlerrm);
  end;

  -- Shoes listed by members (the built-in store shoes are added by the page).
  begin
    select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v_rows from public.listings t;

    v_part := jsonb_build_object(
      'total', jsonb_array_length(v_rows),
      'in_stock', (select count(*) from jsonb_array_elements(v_rows) r(j) where coalesce((j ->> 'stock')::numeric, 1) > 0),
      'out_of_stock', (select count(*) from jsonb_array_elements(v_rows) r(j) where coalesce((j ->> 'stock')::numeric, 1) <= 0),
      'units', (select coalesce(sum(coalesce((j ->> 'stock')::numeric, 1)), 0) from jsonb_array_elements(v_rows) r(j)),
      'inventory_value', (select coalesce(sum(coalesce((j ->> 'stock')::numeric, 1) * coalesce((j ->> 'price')::numeric, 0)), 0)
         from jsonb_array_elements(v_rows) r(j)),
      'by_day', (select jsonb_agg(jsonb_build_object('day', d::date, 'value',
           (select count(*) from jsonb_array_elements(v_rows) r(j)
             where ((j ->> 'created_at')::timestamptz at time zone 'Asia/Manila')::date = d::date)) order by d)
         from generate_series(v_start::timestamp, v_today::timestamp, interval '1 day') d),
      'by_brand', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'value', c)), '[]'::jsonb)
         from (select upper(coalesce(j ->> 'brand', 'OTHER')) k, count(*) c from jsonb_array_elements(v_rows) r(j) group by 1) x),
      'by_category', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'value', c)), '[]'::jsonb)
         from (select coalesce(j ->> 'category', 'Other') k, count(*) c from jsonb_array_elements(v_rows) r(j) group by 1) x),
      'by_gender', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'value', c)), '[]'::jsonb)
         from (select coalesce(initcap(substring(j ->> 'specs' from 'Gender:\s*(Male|Female)')), 'Unisex') k, count(*) c
                 from jsonb_array_elements(v_rows) r(j) group by 1) x),
      'top_sellers', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'value', c) order by c desc), '[]'::jsonb)
         from (select coalesce(j ->> 'seller_name', 'Unknown') k, count(*) c
                 from jsonb_array_elements(v_rows) r(j) group by 1 order by 2 desc limit 8) x),
      'low_stock', (select coalesce(jsonb_agg(jsonb_build_object(
             'name', j ->> 'name', 'seller_name', j ->> 'seller_name',
             'stock', coalesce((j ->> 'stock')::numeric, 1))), '[]'::jsonb)
         from jsonb_array_elements(v_rows) r(j) where coalesce((j ->> 'stock')::numeric, 1) <= 2));
    v_out := v_out || jsonb_build_object('listings', v_part);
  exception when others then
    v_errors := v_errors || jsonb_build_object('listings', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v_rows from public.orders t;

    v_part := jsonb_build_object(
      'total', jsonb_array_length(v_rows),
      'in_period', (select count(*) from jsonb_array_elements(v_rows) r(j)
         where ((j ->> 'created_at')::timestamptz at time zone 'Asia/Manila')::date >= v_start),
      -- value = number of orders, gmv = sales (cancelled and refunded left out)
      'by_day', (select jsonb_agg(jsonb_build_object('day', d::date,
           'value', (select count(*) from jsonb_array_elements(v_rows) r(j)
             where ((j ->> 'created_at')::timestamptz at time zone 'Asia/Manila')::date = d::date),
           'gmv', (select coalesce(sum((j ->> 'grand_total')::numeric), 0) from jsonb_array_elements(v_rows) r(j)
             where ((j ->> 'created_at')::timestamptz at time zone 'Asia/Manila')::date = d::date
               and coalesce(j ->> 'status', '') not in ('CANCELLED', 'REFUNDED'))) order by d)
         from generate_series(v_start::timestamp, v_today::timestamp, interval '1 day') d),
      'by_status', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'value', c) order by c desc), '[]'::jsonb)
         from (select j ->> 'status' k, count(*) c from jsonb_array_elements(v_rows) r(j) where j ->> 'status' is not null group by 1) x),
      'by_payment', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'value', c) order by c desc), '[]'::jsonb)
         from (select j ->> 'payment_method' k, count(*) c from jsonb_array_elements(v_rows) r(j) where j ->> 'payment_method' is not null group by 1) x),
      'by_shipping', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'value', c) order by c desc), '[]'::jsonb)
         from (select j ->> 'shipping_method' k, count(*) c from jsonb_array_elements(v_rows) r(j) where j ->> 'shipping_method' is not null group by 1) x),
      'top_sellers', (select coalesce(jsonb_agg(jsonb_build_object('label', k, 'orders', c, 'gmv', s) order by s desc), '[]'::jsonb)
         from (select coalesce(j ->> 'seller_name', j ->> 'seller_id', 'Unknown') k, count(*) c,
                      coalesce(sum((j ->> 'grand_total')::numeric), 0) s
                 from jsonb_array_elements(v_rows) r(j)
                where coalesce(j ->> 'status', '') not in ('CANCELLED', 'REFUNDED')
                group by 1 order by 3 desc limit 8) x),
      'recent', (select coalesce(jsonb_agg(jsonb_build_object(
             'order_number', j ->> 'order_number', 'item', j -> 'item_snapshot' ->> 'title',
             'status', j ->> 'status', 'payment_method', j ->> 'payment_method',
             'created_at', j ->> 'created_at', 'grand_total', j ->> 'grand_total')
             order by j ->> 'created_at' desc), '[]'::jsonb)
         from (select j from jsonb_array_elements(v_rows) r(j) order by j ->> 'created_at' desc limit 10) x));
    v_out := v_out || jsonb_build_object('orders', v_part);
  exception when others then
    v_errors := v_errors || jsonb_build_object('orders', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v_rows from public.messages t;
    v_part := jsonb_build_object('by_day', (select jsonb_agg(jsonb_build_object('day', d::date, 'value',
         (select count(*) from jsonb_array_elements(v_rows) r(j)
           where ((j ->> 'created_at')::timestamptz at time zone 'Asia/Manila')::date = d::date)) order by d)
       from generate_series(v_start::timestamp, v_today::timestamp, interval '1 day') d));
    v_out := v_out || jsonb_build_object('messages', v_part);
  exception when others then
    v_errors := v_errors || jsonb_build_object('messages', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v_rows from public.site_feedback t;
    v_part := jsonb_build_object(
      'total', jsonb_array_length(v_rows),
      'avg_rating', (select round(avg((j ->> 'rating')::numeric), 1) from jsonb_array_elements(v_rows) r(j)),
      'by_rating', (select jsonb_agg(jsonb_build_object('label', n::text, 'value',
           (select count(*) from jsonb_array_elements(v_rows) r(j) where (j ->> 'rating')::integer = n)) order by n desc)
         from generate_series(1, 5) n),
      'recent', (select coalesce(jsonb_agg(j - 'author_email' order by j ->> 'created_at' desc), '[]'::jsonb)
         from (select j from jsonb_array_elements(v_rows) r(j) order by j ->> 'created_at' desc limit 8) x));
    v_out := v_out || jsonb_build_object('feedback', v_part);
  exception when others then
    v_errors := v_errors || jsonb_build_object('feedback', sqlerrm);
  end;

  begin
    select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v_rows from public.seller_reviews t;
    v_part := jsonb_build_object(
      'total', jsonb_array_length(v_rows),
      'avg_rating', (select round(avg((j ->> 'rating')::numeric), 1) from jsonb_array_elements(v_rows) r(j)),
      'recent', (select coalesce(jsonb_agg(jsonb_build_object(
             'seller_name', j ->> 'seller_name', 'reviewer_name', j ->> 'reviewer_name',
             'rating', (j ->> 'rating')::integer, 'comment', j ->> 'comment',
             'created_at', j ->> 'created_at') order by j ->> 'created_at' desc), '[]'::jsonb)
         from (select j from jsonb_array_elements(v_rows) r(j) order by j ->> 'created_at' desc limit 8) x));
    v_out := v_out || jsonb_build_object('seller_reviews', v_part);
  exception when others then
    v_errors := v_errors || jsonb_build_object('seller_reviews', sqlerrm);
  end;

  -- Most saved shoes (the heart button).
  begin
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'name', l.name, 'value', x.c) order by x.c desc), '[]'::jsonb)
      into v_part
      from (select f.id, count(*) c
              from public.user_profiles p
             cross join lateral jsonb_array_elements_text(
               case when jsonb_typeof(to_jsonb(p) -> 'favorites') = 'array'
                    then to_jsonb(p) -> 'favorites' else '[]'::jsonb end) f(id)
             group by f.id) x
      left join public.listings l on l.id::text = x.id;
    v_out := v_out || jsonb_build_object('wishlist', v_part);
  exception when others then
    v_errors := v_errors || jsonb_build_object('wishlist', sqlerrm);
  end;

  return v_out || jsonb_build_object('generated_at', now(), 'errors', v_errors);
end;
$$;

revoke all on function public.admin_analytics(integer) from public, anon;
grant execute on function public.admin_analytics(integer) to authenticated;

notify pgrst, 'reload schema';
