import { supabase } from './supabaseClient';

export const DEFAULT_BUYER = {
  id: 'buyer_demo_01',
  name: 'Carl Arnold',
  phone: '0917-555-0192',
  address: 'Unit 4B, Torres St., Brgy. 11-B, Davao City, 8000',
};

export const DEFAULT_SELLER = {
  id: 'seller_solesyndicate_01',
  name: 'SoleSyndicate Official',
};

export const SHOE_SIZES = ['US 7', 'US 8', 'US 9', 'US 10', 'US 11'];

export function formatPHP(amount) {
  return `₱${Number(amount || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export async function getListingStock(listingId) {
  const { data, error } = await supabase
    .from('sneaker_inventory')
    .select('shoe_size, stock_qty')
    .eq('listing_id', String(listingId));

  if (error) throw error;
  const map = {};
  SHOE_SIZES.forEach((size) => {
    map[size] = 3; // Default initial stock before first purchase seeds the DB row
  });
  (data || []).forEach((row) => {
    map[row.shoe_size] = row.stock_qty;
  });
  return map;
}

export async function getActiveVouchers() {
  const { data, error } = await supabase
    .from('vouchers')
    .select('*')
    .gt('expires_at', new Date().toISOString())
    .order('min_spend', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function previewCheckout({ unitPrice, quantity, voucherCode, shippingMethod }) {
  const { data, error } = await supabase.rpc('rpc_preview_checkout', {
    p_unit_price: Number(unitPrice),
    p_quantity: Number(quantity),
    p_voucher_code: voucherCode || null,
    p_shipping_method: shippingMethod,
  });
  if (error) throw error;
  return data;
}

// ---- Local copy of orders this browser placed ----
// If the server's order list ever comes back empty (for example a database
// permission rule), the Orders Hub can still show the orders placed here.
const ORDER_CACHE_KEY = 'solesyndicate_placed_orders_v1';

function readOrderCache() {
  try {
    const list = JSON.parse(localStorage.getItem(ORDER_CACHE_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function writeOrderCache(list) {
  try {
    localStorage.setItem(ORDER_CACHE_KEY, JSON.stringify(list.slice(0, 60)));
  } catch {
    /* storage full or blocked: the server copy still exists */
  }
}

export function cachePlacedOrder(order, ownerId) {
  if (!order || !order.id) return;
  const list = readOrderCache().filter((e) => e.order?.id !== order.id);
  writeOrderCache([{ owner: String(ownerId || ''), order }, ...list]);
}

function refreshCachedOrder(order) {
  if (!order || !order.id || !order.order_number) return;
  writeOrderCache(
    readOrderCache().map((e) =>
      e.order?.id === order.id ? { ...e, order: { ...e.order, ...order } } : e
    )
  );
}

export function readCachedOrders(ownerIds) {
  const owners = new Set([].concat(ownerIds).filter(Boolean).map(String));
  return readOrderCache()
    .filter((e) => owners.has(e.owner))
    .map((e) => e.order);
}

// Copies the listing's real stock for this size into the order system's own
// stock count, so "9 in stock" on the page is also 9 when ordering.
// Never blocks an order: if it fails, the order simply goes ahead as before.
export async function syncListingInventory(listingId, shoeSize) {
  try {
    await supabase.rpc('sync_listing_inventory', {
      p_listing_id: String(listingId),
      p_shoe_size: shoeSize,
    });
  } catch (err) {
    console.warn('Could not sync stock:', err);
  }
}

export async function placeOrder({
  idempotencyKey,
  buyer = DEFAULT_BUYER,
  seller = DEFAULT_SELLER,
  listing,
  shoeSize,
  quantity,
  shippingAddress,
  shippingMethod,
  paymentMethod,
  voucherCode,
}) {
  const { data, error } = await supabase.rpc('rpc_create_order', {
    p_idempotency_key: idempotencyKey,
    p_buyer_id: buyer.id,
    p_buyer_name: buyer.name,
    p_seller_id: seller.id,
    p_seller_name: seller.name,
    p_listing_id: String(listing.id),
    p_shoe_size: shoeSize,
    p_quantity: Number(quantity),
    p_unit_price: Number(listing.price),
    p_item_snapshot: {
      title: listing.name || listing.title,
      brand: listing.brand || 'SoleSyndicate',
      image: listing.image || '',
      unit_price: Number(listing.price),
      // Kept so the order card can show "You saved ..." for discounted listings.
      original_price: Number(listing.originalPrice) || null,
    },
    p_shipping_address: shippingAddress,
    p_shipping_method: shippingMethod,
    p_payment_method: paymentMethod,
    p_voucher_code: voucherCode || null,
  });
  if (error) throw error;
  cachePlacedOrder(data, buyer.id);
  return data;
}

export async function confirmPayment(orderId, outcome) {
  const { data, error } = await supabase.rpc('rpc_confirm_payment', {
    p_order_id: orderId,
    p_outcome: outcome, // 'SUCCESS' | 'FAILED'
  });
  if (error) throw error;
  refreshCachedOrder(data);
  return data;
}

export async function transitionOrder({ orderId, nextStatus, actorRole, note, courier }) {
  const { data, error } = await supabase.rpc('rpc_transition_order', {
    p_order_id: orderId,
    p_next_status: nextStatus,
    p_actor_role: actorRole,
    p_note: note || null,
    p_courier: courier || 'J&T Express',
  });
  if (error) throw error;
  refreshCachedOrder(data);
  return data;
}

export async function fetchOrders({ role = 'BUYER', userId }) {
  const col = role === 'SELLER' ? 'seller_id' : 'buyer_id';
  // userId can be one id or several (the account's own id plus older test ids).
  const ids = [...new Set([].concat(userId).filter(Boolean).map(String))];
  const { data, error } = await supabase
    .from('orders')
    .select('*, order_status_logs(*)')
    .in(col, ids)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return (data || []).map((o) => ({
    ...o,
    order_status_logs: (o.order_status_logs || []).sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at)
    ),
  }));
}

export async function fetchSellerWallet(sellerId) {
  const [walletRes, ledgerRes] = await Promise.all([
    supabase.from('seller_wallets').select('*').eq('seller_id', sellerId).maybeSingle(),
    supabase
      .from('wallet_ledger')
      .select('*')
      .eq('seller_id', sellerId)
      .order('created_at', { ascending: false })
      .limit(30),
  ]);

  if (walletRes.error) throw walletRes.error;
  if (ledgerRes.error) throw ledgerRes.error;

  return {
    wallet: walletRes.data || {
      pending_escrow: 0,
      available_balance: 0,
      total_earned: 0,
      total_fees_paid: 0,
    },
    ledger: ledgerRes.data || [],
  };
}