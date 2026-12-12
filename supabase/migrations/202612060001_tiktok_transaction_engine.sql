-- SoleSyndicate transaction engine: inventory, vouchers, orders, escrow, and audit logs.

create table if not exists public.sneaker_inventory (
  listing_id text not null,
  shoe_size text not null,
  stock_qty integer not null default 3 check (stock_qty >= 0),
  updated_at timestamptz not null default now(),
  primary key (listing_id, shoe_size)
);

create table if not exists public.vouchers (
  code text primary key,
  title text not null,
  discount_type text not null check (discount_type in ('PERCENT', 'FIXED', 'FREE_SHIPPING')),
  discount_value numeric(10,2) not null,
  min_spend numeric(10,2) not null default 0,
  max_discount numeric(10,2),
  usage_limit integer not null default 100,
  used_count integer not null default 0,
  expires_at timestamptz not null default (now() + interval '90 days')
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text unique not null,
  idempotency_key text unique not null,
  buyer_id text not null,
  buyer_name text not null,
  seller_id text not null,
  seller_name text not null,
  listing_id text not null,
  shoe_size text not null,
  quantity integer not null check (quantity > 0),
  item_snapshot jsonb not null,
  shipping_address jsonb not null,
  shipping_method text not null check (shipping_method in ('STANDARD', 'EXPRESS')),
  courier_name text,
  tracking_number text,
  payment_method text not null check (payment_method in ('COD', 'GCASH', 'MAYA', 'CARD')),
  payment_status text not null check (payment_status in ('PENDING', 'PAID', 'FAILED', 'REFUNDED')),
  status text not null check (status in (
    'UNPAID', 'AWAITING_SHIPMENT', 'AWAITING_COLLECTION',
    'IN_TRANSIT', 'DELIVERED', 'COMPLETED',
    'CANCELLED', 'RETURN_REQUESTED', 'REFUNDED'
  )),
  subtotal numeric(10,2) not null,
  shipping_fee numeric(10,2) not null,
  voucher_code text,
  voucher_discount numeric(10,2) not null default 0,
  platform_fee numeric(10,2) not null,
  seller_net_payout numeric(10,2) not null,
  grand_total numeric(10,2) not null,
  escrow_held boolean not null default false,
  cancel_reason text,
  refund_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_status_logs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status text,
  to_status text not null,
  actor_role text not null check (actor_role in ('BUYER', 'SELLER', 'SYSTEM')),
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.seller_wallets (
  seller_id text primary key,
  pending_escrow numeric(12,2) not null default 0,
  available_balance numeric(12,2) not null default 0,
  total_earned numeric(12,2) not null default 0,
  total_fees_paid numeric(12,2) not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.wallet_ledger (
  id uuid primary key default gen_random_uuid(),
  seller_id text not null,
  order_id uuid references public.orders(id) on delete set null,
  order_number text,
  entry_type text not null check (entry_type in ('ESCROW_HOLD', 'ESCROW_RELEASE', 'PLATFORM_FEE', 'REFUND_CLAWBACK')),
  amount numeric(12,2) not null,
  note text,
  created_at timestamptz not null default now()
);

create index if not exists orders_buyer_id_idx on public.orders(buyer_id);
create index if not exists orders_seller_id_idx on public.orders(seller_id);
create index if not exists orders_listing_id_idx on public.orders(listing_id);
create index if not exists order_status_logs_order_id_idx on public.order_status_logs(order_id);
create index if not exists wallet_ledger_seller_id_idx on public.wallet_ledger(seller_id);

insert into public.vouchers (code, title, discount_type, discount_value, min_spend, max_discount, usage_limit)
values
  ('SOLE10', '10% Off (capped at PHP 500)', 'PERCENT', 10, 1000, 500, 500),
  ('FREESHIP', 'Free Shipping (min PHP 1,500)', 'FREE_SHIPPING', 185, 1500, 185, 500),
  ('DROP300', 'PHP 300 Off Sneaker Drops (min PHP 3,500)', 'FIXED', 300, 3500, 300, 200)
on conflict (code) do nothing;

create or replace function public.rpc_preview_checkout(
  p_unit_price numeric,
  p_quantity integer,
  p_voucher_code text default null,
  p_shipping_method text default 'STANDARD'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_subtotal numeric(10,2);
  v_shipping numeric(10,2);
  v_discount numeric(10,2) := 0;
  v_platform_fee numeric(10,2);
  v_seller_net numeric(10,2);
  v_grand_total numeric(10,2);
  v_voucher record;
  v_clean_code text := nullif(upper(trim(coalesce(p_voucher_code, ''))), '');
  v_voucher_error text := null;
begin
  if p_unit_price is null or p_unit_price <= 0 then
    raise exception 'Unit price must be greater than 0';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Quantity must be greater than 0';
  end if;
  if p_shipping_method not in ('STANDARD', 'EXPRESS') then
    raise exception 'Invalid shipping method';
  end if;

  v_subtotal := round(p_unit_price * p_quantity, 2);
  v_shipping := case when p_shipping_method = 'EXPRESS' then 185.00 else 95.00 end;

  if v_clean_code is not null then
    select * into v_voucher from public.vouchers where code = v_clean_code;
    if not found then
      v_voucher_error := 'Voucher code not found';
    elsif v_voucher.expires_at < now() then
      v_voucher_error := 'Voucher has expired';
    elsif v_voucher.used_count >= v_voucher.usage_limit then
      v_voucher_error := 'Voucher usage limit reached';
    elsif v_subtotal < v_voucher.min_spend then
      v_voucher_error := 'Minimum spend of PHP ' || v_voucher.min_spend || ' required';
    else
      if v_voucher.discount_type = 'PERCENT' then
        v_discount := least(
          round(v_subtotal * (v_voucher.discount_value / 100.0), 2),
          coalesce(v_voucher.max_discount, v_subtotal)
        );
      elsif v_voucher.discount_type = 'FIXED' then
        v_discount := least(v_voucher.discount_value, v_subtotal);
      elsif v_voucher.discount_type = 'FREE_SHIPPING' then
        v_discount := least(v_voucher.discount_value, v_shipping);
      end if;
    end if;
  end if;

  v_platform_fee := round(v_subtotal * 0.05, 2);
  v_seller_net := greatest(v_subtotal - v_platform_fee, 0);
  v_grand_total := greatest(v_subtotal + v_shipping - v_discount, 0);

  return jsonb_build_object(
    'subtotal', v_subtotal,
    'shipping_fee', v_shipping,
    'voucher_code', case when v_voucher_error is null then v_clean_code else null end,
    'voucher_discount', v_discount,
    'voucher_error', v_voucher_error,
    'platform_fee', v_platform_fee,
    'seller_net_payout', v_seller_net,
    'grand_total', v_grand_total
  );
end;
$$;

create or replace function public.rpc_create_order(
  p_idempotency_key text,
  p_buyer_id text,
  p_buyer_name text,
  p_seller_id text,
  p_seller_name text,
  p_listing_id text,
  p_shoe_size text,
  p_quantity integer,
  p_unit_price numeric,
  p_item_snapshot jsonb,
  p_shipping_address jsonb,
  p_shipping_method text,
  p_payment_method text,
  p_voucher_code text default null
) returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing public.orders;
  v_stock integer;
  v_preview jsonb;
  v_order public.orders;
  v_order_no text;
  v_initial_status text;
  v_payment_status text;
  v_hold_escrow boolean;
  v_clean_code text;
begin
  if nullif(trim(coalesce(p_idempotency_key, '')), '') is null then
    raise exception 'Idempotency key is required';
  end if;
  if p_payment_method not in ('COD', 'GCASH', 'MAYA', 'CARD') then
    raise exception 'Invalid payment method';
  end if;

  select * into v_existing
  from public.orders
  where idempotency_key = p_idempotency_key;
  if found then
    return v_existing;
  end if;

  insert into public.sneaker_inventory (listing_id, shoe_size, stock_qty)
  values (p_listing_id, p_shoe_size, 3)
  on conflict (listing_id, shoe_size) do nothing;

  select stock_qty into v_stock
  from public.sneaker_inventory
  where listing_id = p_listing_id and shoe_size = p_shoe_size
  for update;

  if v_stock is null or v_stock < p_quantity then
    raise exception 'INSUFFICIENT_STOCK: Only % pair(s) left for size %',
      coalesce(v_stock, 0), p_shoe_size;
  end if;

  v_preview := public.rpc_preview_checkout(p_unit_price, p_quantity, p_voucher_code, p_shipping_method);
  if v_preview->>'voucher_error' is not null then
    raise exception 'VOUCHER_INVALID: %', v_preview->>'voucher_error';
  end if;

  v_clean_code := v_preview->>'voucher_code';
  if v_clean_code is not null then
    update public.vouchers
    set used_count = used_count + 1
    where code = v_clean_code
      and expires_at >= now()
      and used_count < usage_limit;
    if not found then
      raise exception 'VOUCHER_INVALID: Voucher just ran out';
    end if;
  end if;

  update public.sneaker_inventory
  set stock_qty = stock_qty - p_quantity, updated_at = now()
  where listing_id = p_listing_id and shoe_size = p_shoe_size;

  if p_payment_method = 'COD' then
    v_initial_status := 'AWAITING_SHIPMENT';
    v_payment_status := 'PENDING';
    v_hold_escrow := true;
  else
    v_initial_status := 'UNPAID';
    v_payment_status := 'PENDING';
    v_hold_escrow := false;
  end if;

  v_order_no := 'SS-' || to_char(now(), 'YYMMDD') || '-' ||
    upper(substring(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.orders (
    order_number, idempotency_key, buyer_id, buyer_name, seller_id, seller_name,
    listing_id, shoe_size, quantity, item_snapshot, shipping_address,
    shipping_method, payment_method, payment_status, status,
    subtotal, shipping_fee, voucher_code, voucher_discount,
    platform_fee, seller_net_payout, grand_total, escrow_held
  ) values (
    v_order_no, p_idempotency_key, p_buyer_id, p_buyer_name, p_seller_id, p_seller_name,
    p_listing_id, p_shoe_size, p_quantity, p_item_snapshot, p_shipping_address,
    p_shipping_method, p_payment_method, v_payment_status, v_initial_status,
    (v_preview->>'subtotal')::numeric,
    (v_preview->>'shipping_fee')::numeric,
    v_clean_code,
    (v_preview->>'voucher_discount')::numeric,
    (v_preview->>'platform_fee')::numeric,
    (v_preview->>'seller_net_payout')::numeric,
    (v_preview->>'grand_total')::numeric,
    v_hold_escrow
  ) returning * into v_order;

  insert into public.order_status_logs (order_id, from_status, to_status, actor_role, note)
  values (
    v_order.id, null, v_initial_status, 'BUYER',
    case when p_payment_method = 'COD'
      then 'Order placed via Cash on Delivery - ready for seller shipment'
      else 'Order created - awaiting ' || p_payment_method || ' payment confirmation'
    end
  );

  if v_hold_escrow then
    insert into public.seller_wallets (seller_id, pending_escrow)
    values (p_seller_id, v_order.seller_net_payout)
    on conflict (seller_id) do update
    set pending_escrow = public.seller_wallets.pending_escrow + excluded.pending_escrow,
        updated_at = now();

    insert into public.wallet_ledger (
      seller_id, order_id, order_number, entry_type, amount, note
    ) values (
      p_seller_id, v_order.id, v_order.order_number,
      'ESCROW_HOLD', v_order.seller_net_payout,
      'COD order placed - held until buyer confirms delivery'
    );
  end if;

  return v_order;
end;
$$;

create or replace function public.rpc_confirm_payment(
  p_order_id uuid,
  p_outcome text
) returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
begin
  if p_outcome not in ('SUCCESS', 'FAILED') then
    raise exception 'Invalid payment outcome';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;
  if v_order.status <> 'UNPAID' then
    raise exception 'Order is already in status %', v_order.status;
  end if;

  if p_outcome = 'SUCCESS' then
    update public.orders
    set payment_status = 'PAID',
        status = 'AWAITING_SHIPMENT',
        escrow_held = true,
        updated_at = now()
    where id = p_order_id
    returning * into v_order;

    insert into public.seller_wallets (seller_id, pending_escrow)
    values (v_order.seller_id, v_order.seller_net_payout)
    on conflict (seller_id) do update
    set pending_escrow = public.seller_wallets.pending_escrow + excluded.pending_escrow,
        updated_at = now();

    insert into public.wallet_ledger (
      seller_id, order_id, order_number, entry_type, amount, note
    ) values (
      v_order.seller_id, v_order.id, v_order.order_number,
      'ESCROW_HOLD', v_order.seller_net_payout,
      v_order.payment_method || ' payment captured into escrow'
    );

    insert into public.order_status_logs (
      order_id, from_status, to_status, actor_role, note
    ) values (
      v_order.id, 'UNPAID', 'AWAITING_SHIPMENT', 'SYSTEM',
      v_order.payment_method || ' payment confirmed. Funds secured in SoleSyndicate Escrow.'
    );
  else
    update public.sneaker_inventory
    set stock_qty = stock_qty + v_order.quantity, updated_at = now()
    where listing_id = v_order.listing_id and shoe_size = v_order.shoe_size;

    if v_order.voucher_code is not null then
      update public.vouchers
      set used_count = greatest(used_count - 1, 0)
      where code = v_order.voucher_code;
    end if;

    update public.orders
    set payment_status = 'FAILED',
        status = 'CANCELLED',
        cancel_reason = 'Payment failed',
        updated_at = now()
    where id = p_order_id
    returning * into v_order;

    insert into public.order_status_logs (
      order_id, from_status, to_status, actor_role, note
    ) values (
      v_order.id, 'UNPAID', 'CANCELLED', 'SYSTEM',
      'Payment failed - stock automatically restored.'
    );
  end if;

  return v_order;
end;
$$;

create or replace function public.rpc_transition_order(
  p_order_id uuid,
  p_next_status text,
  p_actor_role text,
  p_note text default null,
  p_courier text default 'J&T Express'
) returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_tracking text;
  v_valid boolean := false;
begin
  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;
  if p_actor_role not in ('BUYER', 'SELLER', 'SYSTEM') then
    raise exception 'Invalid actor role';
  end if;

  if v_order.status = 'AWAITING_SHIPMENT' and p_next_status = 'AWAITING_COLLECTION' and p_actor_role = 'SELLER' then v_valid := true; end if;
  if v_order.status = 'AWAITING_COLLECTION' and p_next_status = 'IN_TRANSIT' and p_actor_role in ('SELLER', 'SYSTEM') then v_valid := true; end if;
  if v_order.status = 'IN_TRANSIT' and p_next_status = 'DELIVERED' and p_actor_role in ('SELLER', 'SYSTEM') then v_valid := true; end if;
  if v_order.status = 'DELIVERED' and p_next_status = 'COMPLETED' and p_actor_role = 'BUYER' then v_valid := true; end if;
  if v_order.status in ('UNPAID', 'AWAITING_SHIPMENT') and p_next_status = 'CANCELLED' and p_actor_role in ('BUYER', 'SELLER') then v_valid := true; end if;
  if v_order.status = 'DELIVERED' and p_next_status = 'RETURN_REQUESTED' and p_actor_role = 'BUYER' then v_valid := true; end if;
  if v_order.status = 'RETURN_REQUESTED' and p_next_status = 'REFUNDED' and p_actor_role = 'SELLER' then v_valid := true; end if;

  if not v_valid then
    raise exception 'INVALID_TRANSITION: % cannot move order from % to %',
      p_actor_role, v_order.status, p_next_status;
  end if;

  if p_next_status = 'AWAITING_COLLECTION' then
    v_tracking := case when p_courier ilike '%Flash%' then 'FLX' else 'JNT' end
      || '-PH-' || lpad(floor(random() * 99999999)::text, 8, '0');

    update public.orders
    set status = p_next_status,
        courier_name = p_courier,
        tracking_number = v_tracking,
        updated_at = now()
    where id = p_order_id
    returning * into v_order;

  elsif p_next_status = 'COMPLETED' then
    update public.orders
    set status = 'COMPLETED',
        payment_status = 'PAID',
        escrow_held = false,
        updated_at = now()
    where id = p_order_id
    returning * into v_order;

    update public.seller_wallets
    set pending_escrow = greatest(pending_escrow - v_order.seller_net_payout, 0),
        available_balance = available_balance + v_order.seller_net_payout,
        total_earned = total_earned + v_order.seller_net_payout,
        total_fees_paid = total_fees_paid + v_order.platform_fee,
        updated_at = now()
    where seller_id = v_order.seller_id;

    insert into public.wallet_ledger (
      seller_id, order_id, order_number, entry_type, amount, note
    ) values
      (v_order.seller_id, v_order.id, v_order.order_number, 'ESCROW_RELEASE',
       v_order.seller_net_payout, 'Buyer confirmed receipt - net payout released'),
      (v_order.seller_id, v_order.id, v_order.order_number, 'PLATFORM_FEE',
       -v_order.platform_fee, '5% SoleSyndicate marketplace commission');

  elsif p_next_status in ('CANCELLED', 'REFUNDED') then
    update public.sneaker_inventory
    set stock_qty = stock_qty + v_order.quantity, updated_at = now()
    where listing_id = v_order.listing_id and shoe_size = v_order.shoe_size;

    if v_order.voucher_code is not null then
      update public.vouchers
      set used_count = greatest(used_count - 1, 0)
      where code = v_order.voucher_code;
    end if;

    if v_order.escrow_held then
      update public.seller_wallets
      set pending_escrow = greatest(pending_escrow - v_order.seller_net_payout, 0),
          updated_at = now()
      where seller_id = v_order.seller_id;

      insert into public.wallet_ledger (
        seller_id, order_id, order_number, entry_type, amount, note
      ) values (
        v_order.seller_id, v_order.id, v_order.order_number,
        'REFUND_CLAWBACK', -v_order.seller_net_payout,
        coalesce(p_note, 'Order ' || lower(p_next_status))
      );
    end if;

    update public.orders
    set status = p_next_status,
        payment_status = case
          when payment_status = 'PAID' or p_next_status = 'REFUNDED' then 'REFUNDED'
          else payment_status
        end,
        escrow_held = false,
        cancel_reason = case
          when p_next_status = 'CANCELLED' then coalesce(p_note, 'Cancelled')
          else cancel_reason
        end,
        refund_reason = case
          when p_next_status = 'REFUNDED' then coalesce(p_note, refund_reason)
          else refund_reason
        end,
        updated_at = now()
    where id = p_order_id
    returning * into v_order;

  else
    update public.orders
    set status = p_next_status,
        refund_reason = case
          when p_next_status = 'RETURN_REQUESTED' then coalesce(p_note, 'Item issue')
          else refund_reason
        end,
        updated_at = now()
    where id = p_order_id
    returning * into v_order;
  end if;

  insert into public.order_status_logs (
    order_id, from_status, to_status, actor_role, note
  ) values (
    v_order.id,
    null,
    p_next_status,
    p_actor_role,
    coalesce(
      p_note,
      case p_next_status
        when 'AWAITING_COLLECTION' then 'Shipment arranged via ' || p_courier || ' (' || v_order.tracking_number || ')'
        when 'IN_TRANSIT' then 'Parcel picked up by ' || coalesce(v_order.courier_name, 'courier')
        when 'DELIVERED' then 'Parcel delivered to buyer address'
        when 'COMPLETED' then 'Buyer confirmed order received - escrow released'
        else 'Status updated to ' || p_next_status
      end
    )
  );

  return v_order;
end;
$$;

alter table public.sneaker_inventory enable row level security;
alter table public.vouchers enable row level security;
alter table public.orders enable row level security;
alter table public.order_status_logs enable row level security;
alter table public.seller_wallets enable row level security;
alter table public.wallet_ledger enable row level security;

drop policy if exists "Sneaker inventory is public" on public.sneaker_inventory;
create policy "Sneaker inventory is public" on public.sneaker_inventory
  for select using (true);

drop policy if exists "Vouchers are public" on public.vouchers;
create policy "Vouchers are public" on public.vouchers
  for select using (true);

drop policy if exists "Orders are readable by buyer or seller" on public.orders;
create policy "Orders are readable by buyer or seller" on public.orders
  for select using (
    buyer_id = coalesce(auth.uid()::text, '')
    or seller_id = coalesce(auth.uid()::text, '')
  );

drop policy if exists "Order logs are readable by buyer or seller" on public.order_status_logs;
create policy "Order logs are readable by buyer or seller" on public.order_status_logs
  for select using (
    exists (
      select 1
      from public.orders o
      where o.id = order_status_logs.order_id
        and (
          o.buyer_id = coalesce(auth.uid()::text, '')
          or o.seller_id = coalesce(auth.uid()::text, '')
        )
    )
  );

drop policy if exists "Wallets are readable by owner" on public.seller_wallets;
create policy "Wallets are readable by owner" on public.seller_wallets
  for select using (seller_id = coalesce(auth.uid()::text, ''));

drop policy if exists "Wallet ledger is readable by owner" on public.wallet_ledger;
create policy "Wallet ledger is readable by owner" on public.wallet_ledger
  for select using (seller_id = coalesce(auth.uid()::text, ''));

revoke all on public.sneaker_inventory, public.vouchers, public.orders,
  public.order_status_logs, public.seller_wallets, public.wallet_ledger
  from public;
grant select on public.sneaker_inventory, public.vouchers to anon, authenticated;
grant select on public.orders, public.order_status_logs,
  public.seller_wallets, public.wallet_ledger to authenticated;

revoke all on function public.rpc_preview_checkout(numeric, integer, text, text) from public;
revoke all on function public.rpc_create_order(text, text, text, text, text, text, text, integer, numeric, jsonb, jsonb, text, text, text) from public;
revoke all on function public.rpc_confirm_payment(uuid, text) from public;
revoke all on function public.rpc_transition_order(uuid, text, text, text, text) from public;

grant execute on function public.rpc_preview_checkout(numeric, integer, text, text) to anon, authenticated;
grant execute on function public.rpc_create_order(text, text, text, text, text, text, text, integer, numeric, jsonb, jsonb, text, text, text) to anon, authenticated;
grant execute on function public.rpc_confirm_payment(uuid, text) to anon, authenticated;
grant execute on function public.rpc_transition_order(uuid, text, text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
