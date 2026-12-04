import { createClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured =
  Boolean(supabaseUrl) &&
  Boolean(supabaseAnonKey) &&
  !supabaseUrl.includes('YOUR_PROJECT_ID');

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

const BUCKET_NAME = 'sneaker-images';

export async function signUpWithSupabase({ email, password, name, location, role }) {
  if (!supabase) return null;

  const cleanEmail = email.trim().toLowerCase();
  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: { name, location, role }
    }
  });

  if (error) {
    throw new Error(error.message);
  }

  return data;
}

export async function signInWithSupabase(email, password) {
  if (!supabase) return null;

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password
  });

  if (error) {
    throw new Error(error.message);
  }

  return data;
}

export async function signOutOfSupabase() {
  if (!supabase) return;
  const { error } = await supabase.auth.signOut();
  if (error) {
    throw new Error(error.message);
  }
}

export function subscribeToSupabaseAuth(onChange) {
  if (!supabase) return () => {};

  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    onChange(session?.user || null);
  });

  return () => data.subscription.unsubscribe();
}

export async function getSupabaseSessionUser() {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user || null;
}

function mapRowToProduct(row) {
  return {
    id: row.id,
    isUserListing: true,
    ownerId: row.owner_id || null,
    ownerEmail: row.owner_email,
    brand: row.brand,
    name: row.name,
    subtitle: row.subtitle || 'Community Verified Listing',
    description: row.description || '',
    specs: Array.isArray(row.specs) ? row.specs : [],
    optionLabel: row.option_label || 'SELECT SIZE',
    options: Array.isArray(row.options) ? row.options : ['US 9', 'US 10'],
    price: Number(row.price),
    originalPrice: row.original_price ? Number(row.original_price) : undefined,
    discountTag: row.discount_tag || undefined,
    badge: row.badge || 'SELLER LISTING',
    rating: Number(row.rating || 0),
    reviews: Number(row.reviews || 0),
    // Pairs left. Listings saved before stock existed count as 1.
    stock:
      row.stock === null || row.stock === undefined
        ? 1
        : Math.max(0, Math.floor(Number(row.stock))),
    category: row.category,
    image: row.image,
    images:
      Array.isArray(row.images) && row.images.length > 0
        ? row.images.slice(0, 5)
        : row.image
        ? [row.image]
        : [],
    seller: {
      name: row.seller_name,
      location: row.seller_location,
      avatar: row.seller_avatar || '',
      bio:
        row.seller_bio ||
        'Verified SoleSyndicate community seller • Fast dispatch',
      listedAt: row.created_at
        ? new Date(row.created_at).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric'
          })
        : 'Just now'
    }
  };
}

export async function uploadSneakerImageToSupabase(file) {
  if (!supabase || !file) return null;

  const ext = (file.name.split('.').pop() || 'jpg').replace(
    /[^a-zA-Z0-9]/g,
    ''
  );
  const filePath = `listings/${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(BUCKET_NAME)
    .upload(filePath, file, {
      contentType: file.type || 'image/jpeg',
      upsert: false
    });

  if (uploadError) {
    throw new Error(`Image upload failed: ${uploadError.message}`);
  }

  const { data } = supabase.storage.from(BUCKET_NAME).getPublicUrl(filePath);
  return data.publicUrl;
}

export async function fetchListingsFromSupabase() {
  if (!supabase) return [];

  const { data, error } = await supabase
    .from('listings')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to load listings: ${error.message}`);
  }

  return (data || []).map(mapRowToProduct);
}

export async function createListingInSupabase(product) {
  if (!supabase) return product;

  const cleanOwnerEmail = (product.ownerEmail || '').trim().toLowerCase();
  if (!cleanOwnerEmail) {
    throw new Error('Sign in before publishing a listing.');
  }

  const authUser = await getSupabaseSessionUser();

  const rowPayload = {
    brand: product.brand,
    name: product.name,
    subtitle: product.subtitle,
    description: product.description,
    specs: product.specs,
    option_label: product.optionLabel,
    options: product.options,
    price: product.price,
    original_price: product.originalPrice ?? null,
    discount_tag: product.discountTag ?? null,
    badge: product.badge || 'SELLER LISTING',
    rating: product.rating || 0,
    reviews: product.reviews || 0,
    stock: Math.max(0, Math.floor(Number(product.stock ?? 1))),
    category: product.category,
    image: product.image,
    images: (product.images || [product.image]).slice(0, 5),
    owner_email: cleanOwnerEmail,
    seller_name: product.seller.name,
    seller_location: product.seller.location,
    seller_avatar: product.seller.avatar || '',
    seller_bio: product.seller.bio || '',
    owner_id: authUser?.id || null
  };

  // Columns added by later migrations. If the live database does not have one yet
  // ("Could not find the 'x' column ... in the schema cache"), save without it
  // instead of failing the whole listing.
  const OPTIONAL_COLUMNS = ['images', 'owner_id', 'stock'];
  const payload = { ...rowPayload };
  let data;
  let error;

  for (let attempt = 0; attempt <= OPTIONAL_COLUMNS.length; attempt += 1) {
    ({ data, error } = await supabase
      .from('listings')
      .insert([payload])
      .select()
      .single());

    if (!error) break;

    const message = error.message || '';
    const missing = OPTIONAL_COLUMNS.find(
      (column) =>
        column in payload &&
        /column|schema cache/i.test(message) &&
        new RegExp(`['"\\s]${column}['"\\s]`, 'i').test(message)
    );
    if (!missing) break;
    delete payload[missing];
  }

  if (error) {
    const needsMigration = /schema cache|column/i.test(error.message || '');
    throw new Error(
      `Database save failed: ${error.message}` +
        (needsMigration
          ? ' (Run supabase/migrations/202611260001_listings_owner_fix.sql in the Supabase SQL Editor.)'
          : '')
    );
  }

  return {
    ...mapRowToProduct(data),
    images: (product.images || [product.image]).slice(0, 5)
  };
}

// Reads who owns a listing so we can check it in code and explain failures clearly.
async function readListingOwner(listingId) {
  let { data, error } = await supabase
    .from('listings')
    .select('id, owner_id, owner_email')
    .eq('id', listingId)
    .maybeSingle();

  // `owner_id` column not migrated yet -> email is all we have.
  if (error && /owner_id/i.test(error.message || '')) {
    ({ data, error } = await supabase
      .from('listings')
      .select('id, owner_email')
      .eq('id', listingId)
      .maybeSingle());
  }

  if (error) throw new Error(`Could not read the listing: ${error.message}`);
  return data;
}

function ownsListing(existing, authUser, cleanEmail) {
  const emailMatches =
    Boolean(existing.owner_email) &&
    existing.owner_email.trim().toLowerCase() === cleanEmail;
  const idMatches =
    Boolean(authUser?.id) &&
    Boolean(existing.owner_id) &&
    existing.owner_id === authUser.id;
  return emailMatches || idMatches;
}

const BLOCKED_BY_DATABASE =
  'Supabase blocked this change. Open Supabase > SQL Editor, paste supabase/migrations/202611260001_listings_owner_fix.sql, click Run, then try again.';

export async function updateListingInSupabase(product) {
  if (!supabase) return product;

  const cleanOwnerEmail = (product.ownerEmail || '').trim().toLowerCase();
  const authUser = await getSupabaseSessionUser();
  if (!authUser && !cleanOwnerEmail) {
    throw new Error('Sign in as the seller to edit this listing.');
  }

  const existing = await readListingOwner(product.id);
  if (!existing) {
    throw new Error('This listing no longer exists.');
  }
  if (!ownsListing(existing, authUser, cleanOwnerEmail)) {
    throw new Error('Only the seller who listed this sneaker can edit it.');
  }

  // Only the fields a seller can change. Rating, reviews and owner stay as they are.
  const changes = {
    brand: product.brand,
    name: product.name,
    subtitle: product.subtitle,
    description: product.description,
    specs: product.specs,
    option_label: product.optionLabel,
    options: product.options,
    price: product.price,
    original_price: product.originalPrice ?? null,
    discount_tag: product.discountTag ?? null,
    badge: product.badge || 'SELLER LISTING',
    category: product.category,
    image: product.image,
    images: (product.images || [product.image]).slice(0, 5),
    stock: Math.max(0, Math.floor(Number(product.stock ?? 1))),
    seller_name: product.seller.name,
    seller_location: product.seller.location,
    seller_avatar: product.seller.avatar || '',
    seller_bio: product.seller.bio || ''
  };
  // Listings saved before owner_id existed get their owner set the first time they are edited.
  if (authUser && 'owner_id' in existing && !existing.owner_id) {
    changes.owner_id = authUser.id;
  }

  let rows = [];
  let error = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    ({ data: rows, error } = await supabase
      .from('listings')
      .update(changes)
      .eq('id', product.id)
      .select());

    if (!error) break;

    // A column the live database does not have yet -> save without it.
    const message = error.message || '';
    const missing = ['images', 'owner_id', 'stock'].find(
      (column) =>
        column in changes &&
        /column|schema cache/i.test(message) &&
        new RegExp(`['"\\s]${column}['"\\s]`, 'i').test(message)
    );
    if (!missing) break;
    delete changes[missing];
  }

  if (error) {
    throw new Error(`Could not save changes: ${error.message}`);
  }

  // No error but nothing changed = row level security refused the update.
  if (!rows || rows.length === 0) {
    throw new Error(
      authUser
        ? BLOCKED_BY_DATABASE
        : 'Your Supabase sign-in has expired. Sign out, sign in again, then retry.'
    );
  }

  return {
    ...mapRowToProduct(rows[0]),
    images: (product.images || [product.image]).slice(0, 5)
  };
}

export async function deleteListingFromSupabase(listingId, ownerEmail) {
  if (!supabase) return true;

  const authUser = await getSupabaseSessionUser();
  const cleanEmail = (ownerEmail || '').trim().toLowerCase();

  if (!authUser && !cleanEmail) {
    throw new Error('You must sign in as the seller to delete this listing.');
  }

  const existing = await readListingOwner(listingId);
  if (!existing) return true; // already gone
  if (!ownsListing(existing, authUser, cleanEmail)) {
    throw new Error('Only the seller who listed this sneaker can delete it.');
  }

  const { data: removed, error } = await supabase
    .from('listings')
    .delete()
    .eq('id', listingId)
    .select('id');

  if (error) {
    throw new Error(`Delete failed: ${error.message}`);
  }
  if (removed && removed.length > 0) return true;

  // Row level security refused a plain delete. Ask the database to delete it for the
  // signed-in owner (it re-checks ownership itself, so nobody else's listing can go).
  if (!authUser) {
    throw new Error(
      'Your Supabase sign-in has expired. Sign out, sign in again, then delete the listing.'
    );
  }
  const { data: rpcDeleted, error: rpcError } = await supabase.rpc(
    'delete_own_listing',
    { p_listing_id: String(listingId) }
  );
  if (rpcError) {
    if (/could not find the function|schema cache|does not exist/i.test(rpcError.message || '')) {
      throw new Error(BLOCKED_BY_DATABASE);
    }
    throw new Error(`Delete failed: ${rpcError.message}`);
  }
  if (!rpcDeleted) {
    throw new Error(
      'Supabase did not delete this listing because it is not linked to your account. Run supabase/migrations/202611260001_listings_owner_fix.sql, then try again.'
    );
  }

  return true;
}

// Buying uses up stock. The database function checks and subtracts in one step, so
// two buyers can never both get the last pair.
export async function purchaseListingStockInSupabase(items) {
  if (!supabase) return true;

  for (const item of items) {
    const { error } = await supabase.rpc('purchase_listing_stock', {
      p_listing_id: String(item.id),
      p_qty: Math.max(1, Math.floor(Number(item.qty) || 1))
    });
    if (error) {
      const message = error.message || '';
      if (/could not find the function|schema cache|does not exist/i.test(message)) {
        throw new Error(
          'Stock is not set up in Supabase yet. Run supabase/migrations/202611270001_listing_stock.sql in the SQL Editor, then try again.'
        );
      }
      throw new Error(
        /not enough stock/i.test(message)
          ? 'Sorry, someone just bought the last pair. Please refresh and try again.'
          : `Could not place the order: ${message}`
      );
    }
  }
  return true;
}

export function subscribeToListings(onChange) {
  if (!supabase) return () => {};

  const channel = supabase
    .channel('public:listings-feed')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'listings' },
      () => {
        onChange();
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// =========================================================
// REAL USER-TO-USER MESSAGES (NO AUTOMATIC BOT REPLIES)
// =========================================================
export async function fetchUserMessagesFromSupabase(userEmail) {
  if (!supabase || !userEmail) return [];

  const cleanEmail = userEmail.trim().toLowerCase();
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .or(`buyer_email.eq.${cleanEmail},seller_email.eq.${cleanEmail}`)
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(`Failed to load messages: ${error.message}`);
  }

  return data || [];
}

export async function sendMessageInSupabase(payload) {
  if (!supabase) {
    return {
      id: Date.now(),
      created_at: new Date().toISOString(),
      ...payload
    };
  }

  const senderEmail = (payload.sender_email || '').trim().toLowerCase();
  if (!senderEmail) {
    throw new Error('Sign in before sending a message.');
  }

  const authUser = await getSupabaseSessionUser();
  const sellerEmail = payload.seller_email.trim().toLowerCase();
  const buyerEmail = payload.buyer_email.trim().toLowerCase();
  const isBuyerSender = senderEmail === buyerEmail;

  const { data, error } = await supabase
    .from('messages')
    .insert([
      {
        listing_id: String(payload.listing_id),
        listing_name: payload.listing_name,
        listing_image: payload.listing_image || '',
        listing_price: Number(payload.listing_price || 0),
        seller_email: sellerEmail,
        seller_name: payload.seller_name,
        buyer_email: buyerEmail,
        buyer_name: payload.buyer_name,
        sender_email: senderEmail,
        sender_name: payload.sender_name,
        message_text: payload.message_text.trim(),
        sender_user_id: authUser?.id || null,
        buyer_user_id: isBuyerSender
          ? authUser?.id || payload.buyer_user_id || null
          : payload.buyer_user_id || null,
        seller_user_id: isBuyerSender
          ? payload.seller_user_id || null
          : authUser?.id || payload.seller_user_id || null
      }
    ])
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to send message: ${error.message}`);
  }

  return data;
}

export async function deleteConversationInSupabase(listingId, buyerEmail) {
  if (!supabase) return true;

  const { error } = await supabase
    .from('messages')
    .delete()
    .eq('listing_id', String(listingId))
    .eq('buyer_email', buyerEmail.trim().toLowerCase());

  if (error) {
    throw new Error(`Failed to delete conversation: ${error.message}`);
  }

  return true;
}

export function subscribeToUserMessages(userEmail, onChange) {
  if (!supabase || !userEmail) return () => {};

  const channel = supabase
    .channel(`public:messages:${userEmail.trim().toLowerCase()}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'messages' },
      () => {
        onChange();
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
}

// =========================================================
// PER-ACCOUNT PERSISTENCE (WISHLIST, BAG, ORDERS, PROFILE)
// =========================================================
export async function fetchUserAccountFromSupabase(email) {
  if (!supabase || !email) return null;
  const cleanEmail = email.trim().toLowerCase();

  const { data, error } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('email', cleanEmail)
    .maybeSingle();

  if (error) {
    console.error('Supabase profile load error:', error.message);
    return null;
  }

  return data;
}

export async function saveUserAccountToSupabase(userObj, accountState) {
  if (!supabase || !userObj?.email) return;

  const cleanEmail = userObj.email.trim().toLowerCase();
  const authUser = await getSupabaseSessionUser();

  const row = {
    ...(authUser?.id ? { id: authUser.id } : {}),
    email: cleanEmail,
    google_sub: userObj.googleSub || null,
    auth_provider: userObj.authProvider || 'gmail-form',
    email_verified: Boolean(userObj.emailVerified),
    name: userObj.name || cleanEmail.split('@')[0],
    location: userObj.location || '',
    role: userObj.role || 'Buyer & Seller',
    avatar: userObj.avatar || '',
    bio: userObj.bio || '',
    favorites: Array.isArray(accountState?.favorites)
      ? accountState.favorites
      : [],
    cart: Array.isArray(accountState?.cart) ? accountState.cart : [],
    orders: Array.isArray(accountState?.orders) ? accountState.orders : [],
    updated_at: new Date().toISOString()
  };

  const { error } = await supabase
    .from('user_profiles')
    .upsert([row], { onConflict: 'email' });

  if (error) {
    console.error('Supabase profile save error:', error.message);
  }
}