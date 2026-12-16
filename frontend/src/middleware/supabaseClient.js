import { createClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured =
  Boolean(supabaseUrl) &&
  Boolean(supabaseAnonKey) &&
  !supabaseUrl.includes('YOUR_PROJECT_ID');

// "Remember me": ticked = the Supabase login is kept in this browser (localStorage, about
// 30 days); unticked = it only lives while this tab is open (sessionStorage).
const REMEMBER_KEY = 'solesyndicate_remember_v1';
function isRemembered() {
  try {
    const raw = localStorage.getItem(REMEMBER_KEY);
    if (!raw) return true;
    return Number(JSON.parse(raw).until) > Date.now();
  } catch {
    return true;
  }
}
const rememberAwareStorage = {
  getItem: (key) => {
    try {
      return localStorage.getItem(key) ?? sessionStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem: (key, value) => {
    try {
      if (isRemembered()) {
        localStorage.setItem(key, value);
        sessionStorage.removeItem(key);
      } else {
        sessionStorage.setItem(key, value);
        localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors
    }
  },
  removeItem: (key) => {
    try {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    } catch {
      // Ignore storage errors
    }
  }
};

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: rememberAwareStorage,
        persistSession: true,
        autoRefreshToken: true
      }
    })
  : null;

const BUCKET_NAME = 'sneaker-images';
console.info('[SoleSyndicate] supabaseClient v3 loaded (listing delete fix)');

export async function signUpWithSupabase({
  email,
  password,
  name,
  location,
  role,
  address
}) {
  if (!supabase) return null;

  const cleanEmail = email.trim().toLowerCase();
  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: {
      data: { name, location, role, address: address || null }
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

export async function resendSupabaseVerificationEmail(email) {
  if (!supabase) {
    throw new Error('Supabase authentication is not configured.');
  }

  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim().toLowerCase()
  });

  if (error) {
    throw new Error(error.message);
  }
}

export async function sendPasswordRecoveryEmail(email, redirectTo) {
  if (!supabase) {
    throw new Error('Supabase authentication is not configured.');
  }

  const { error } = await supabase.auth.resetPasswordForEmail(
    email.trim().toLowerCase(),
    { redirectTo }
  );

  if (error) {
    throw new Error(error.message);
  }
}

export async function updateSupabasePassword(password) {
  if (!supabase) {
    throw new Error('Supabase authentication is not configured.');
  }

  const { error } = await supabase.auth.updateUser({ password });

  if (error) {
    throw new Error(error.message);
  }
}

// Makes sure this member has a real Supabase login (needed for messaging).
// Google sign-in on its own never creates one. Signs in with the password; if the
// email has no account yet (e.g. a Google-only member), creates it with that password.
export async function ensureSupabaseSession({
  email,
  password,
  name,
  location,
  role
}) {
  if (!supabase) return null;
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !password) {
    throw new Error('Enter your password.');
  }

  const signedIn = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password
  });
  if (!signedIn.error) return signedIn.data.user;

  if (!/invalid login credentials/i.test(signedIn.error.message || '')) {
    throw new Error(signedIn.error.message);
  }

  // Wrong password, or no account yet: try to create one with this password.
  const created = await supabase.auth.signUp({
    email: cleanEmail,
    password,
    options: { data: { name, location, role } }
  });
  if (created.error) throw new Error(created.error.message);
  if (created.data?.session) return created.data.user;

  throw new Error(
    'Could not turn on messaging. If this email already has a password, re-enter it correctly. If we just sent you a confirmation email, confirm it and try again.'
  );
}

// Turns a Google sign-in into a real Supabase login, so Google members can message and
// manage listings without making a password. The ID token comes from Google's own button.
export async function signInToSupabaseWithGoogleIdToken(
  idToken,
  rawNonce,
  expectedEmail
) {
  if (!supabase) return null;
  if (!idToken) throw new Error('Google did not return a sign-in token. Try again.');

  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'google',
    token: idToken,
    nonce: rawNonce
  });
  if (error) {
    if (/provider.*(not enabled|disabled)|unsupported provider/i.test(error.message || '')) {
      throw new Error(
        'Google sign-in is not turned on in Supabase yet (Authentication > Providers > Google). Use a password instead for now.'
      );
    }
    throw new Error(error.message);
  }

  const gotEmail = String(data.user?.email || '').toLowerCase();
  const wantEmail = String(expectedEmail || '').trim().toLowerCase();
  if (wantEmail && gotEmail && gotEmail !== wantEmail) {
    await supabase.auth.signOut();
    throw new Error(
      `That Google account is ${gotEmail}, but you are signed in here as ${wantEmail}. Choose the same Google account.`
    );
  }
  return data.user;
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

  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    onChange(session?.user || null, event);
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
    // Stock for each size, e.g. { "US 8": 2 }. Older listings only have the total below.
    optionStocks:
      row.option_stocks &&
      typeof row.option_stocks === 'object' &&
      !Array.isArray(row.option_stocks)
        ? row.option_stocks
        : null,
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

// Thrown when an action needs a Supabase login and there is none yet (Google members).
function noSessionError(action) {
  const err = new Error(
    `${action} needs your secure Supabase login. Confirm your Google account to continue.`
  );
  err.code = 'NO_SESSION';
  return err;
}

export async function createListingInSupabase(product) {
  if (!supabase) return product;

  const cleanOwnerEmail = (product.ownerEmail || '').trim().toLowerCase();
  if (!cleanOwnerEmail) {
    throw new Error('Sign in before publishing a listing.');
  }

  const authUser = await getSupabaseSessionUser();
  if (!authUser) throw noSessionError('Publishing');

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
    option_stocks: product.optionStocks || null,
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
  const OPTIONAL_COLUMNS = ['images', 'owner_id', 'stock', 'option_stocks'];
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
  '[v3] Supabase still refused the change. Run supabase/migrations/202611260001_listings_owner_fix.sql in Supabase > SQL Editor (it resets the listing rules), then sign out, sign in and try again.';

export async function updateListingInSupabase(product) {
  if (!supabase) return product;

  const cleanOwnerEmail = (product.ownerEmail || '').trim().toLowerCase();
  const authUser = await getSupabaseSessionUser();
  if (!authUser) throw noSessionError('Saving changes');
  if (!cleanOwnerEmail) {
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
    option_stocks: product.optionStocks || null,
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
    const missing = ['images', 'owner_id', 'stock', 'option_stocks'].find(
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

// Public photo URLs -> paths inside the storage bucket, so deleted listings do not leave files behind.
function storagePathsFromUrls(urls) {
  const marker = `/${BUCKET_NAME}/`;
  return [
    ...new Set(
      (urls || [])
        .filter((url) => typeof url === 'string' && url.includes(marker))
        .map((url) => decodeURIComponent(url.split(marker)[1].split('?')[0]))
        .filter(Boolean)
    )
  ];
}

async function readListingPhotoUrls(listingId) {
  try {
    const { data } = await supabase
      .from('listings')
      .select('image, images')
      .eq('id', listingId)
      .maybeSingle();
    if (!data) return [];
    return [data.image, ...(Array.isArray(data.images) ? data.images : [])];
  } catch {
    return [];
  }
}

export async function deleteListingFromSupabase(listingId, ownerEmail) {
  if (!supabase) return true;

  const authUser = await getSupabaseSessionUser();
  const cleanEmail = (ownerEmail || '').trim().toLowerCase();

  if (!authUser) {
    throw new Error(
      'Your Supabase sign-in has expired. Sign out, sign in again, then retry.'
    );
  }

  const existing = await readListingOwner(listingId);
  if (!existing) return true; // already gone
  if (!ownsListing(existing, authUser, cleanEmail)) {
    throw new Error('Only the seller who listed this sneaker can delete it.');
  }

  // Remember the photos before the row disappears.
  const photoPaths = storagePathsFromUrls(await readListingPhotoUrls(listingId));

  // 1) Normal delete (row level security decides).
  let { data: removed, error } = await supabase
    .from('listings')
    .delete()
    .eq('id', listingId)
    .select('id');

  // 2) If security refused it, let the database function check ownership and delete.
  if (!error && (!removed || removed.length === 0)) {
    const rpc = await supabase.rpc('delete_my_listing', {
      p_listing_id: String(listingId)
    });
    if (rpc.error) {
      if (/could not find the function|schema cache|does not exist/i.test(rpc.error.message || '')) {
        throw new Error(
          'Delete function missing in Supabase. Run fix_listings_delete.sql in the SQL Editor, then try again.'
        );
      }
      throw new Error(`Delete failed: ${rpc.error.message}`);
    }
    removed = rpc.data ? [{ id: listingId }] : [];
    if (!rpc.data) {
      throw new Error(
        `Delete refused: this listing belongs to ${existing.owner_email || 'another account'}, ` +
          `but you are signed in as ${authUser.email}. Sign in with the seller account.`
      );
    }
  }

  if (error) {
    throw new Error(`Delete failed: ${error.message}`);
  }
  if (!removed || removed.length === 0) {
    throw new Error(BLOCKED_BY_DATABASE);
  }

  // Confirm the row is really gone from the database.
  const { data: stillThere } = await supabase
    .from('listings')
    .select('id')
    .eq('id', listingId)
    .maybeSingle();
  if (stillThere) {
    throw new Error(BLOCKED_BY_DATABASE);
  }

  // Clean up the photos. A failure here must not undo a successful delete.
  if (photoPaths.length > 0) {
    try {
      await supabase.storage.from(BUCKET_NAME).remove(photoPaths);
    } catch (storageError) {
      console.warn('Could not remove listing photos:', storageError);
    }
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
      p_qty: Math.max(1, Math.floor(Number(item.qty) || 1)),
      p_option: item.option || null
    });
    if (error) {
      const message = error.message || '';
      if (/could not find the function|schema cache|does not exist/i.test(message)) {
        throw new Error(
          'Stock is not set up in Supabase yet. Run supabase/migrations/202612050001_size_stock.sql in the SQL Editor, then try again.'
        );
      }
      throw new Error(
        /not enough stock/i.test(message)
          ? 'Sorry, someone just bought the last pair in that size. Please refresh and try again.'
          : `Could not place the order: ${message}`
      );
    }
  }
  return true;
}

// A cancelled order gives its pairs back. The database function reads the pairs and size
// from the order's own purchase message, checks the order is really cancelled, and does it
// only once per order. Returns true = stock was added back, false = nothing to do.
export async function restoreListingStockInSupabase(orderNumber) {
  if (!supabase || !orderNumber) return false;
  const { data, error } = await supabase.rpc('restore_listing_stock_for_order', {
    p_order_number: String(orderNumber)
  });
  if (error) {
    const message = error.message || '';
    if (/could not find the function|schema cache|does not exist/i.test(message)) {
      throw new Error('RESTORE_STOCK_NOT_SET_UP');
    }
    throw new Error(message);
  }
  return Boolean(data);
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
  if (!authUser) {
    const noSession = new Error(
      'Messaging needs a secure login. Confirm your password below to turn it on.'
    );
    noSession.code = 'NO_SESSION';
    throw noSession;
  }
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
    if (
      error.code === '42501' ||
      /row-level security/i.test(error.message || '')
    ) {
      throw new Error(
        'Message blocked by the database permissions. Please sign out and sign in again, then retry.'
      );
    }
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
    address: userObj.address || null,
    phone: userObj.phone || '',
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

  let { error } = await supabase
    .from('user_profiles')
    .upsert([row], { onConflict: 'email' });

  // The address / phone columns come from later migrations. Until those are run, save
  // everything else instead of failing the whole profile.
  if (error && /phone/i.test(error.message || '')) {
    const { phone: _skipPhone, ...rowWithoutPhone } = row;
    ({ error } = await supabase
      .from('user_profiles')
      .upsert([rowWithoutPhone], { onConflict: 'email' }));
    if (error && /address/i.test(error.message || '')) {
      const { address: _skipAddress, ...rowNoPhoneNoAddress } = rowWithoutPhone;
      ({ error } = await supabase
        .from('user_profiles')
        .upsert([rowNoPhoneNoAddress], { onConflict: 'email' }));
    }
  } else if (error && /address/i.test(error.message || '')) {
    const { address: _skipAddress, ...rowWithoutAddress } = row;
    ({ error } = await supabase
      .from('user_profiles')
      .upsert([rowWithoutAddress], { onConflict: 'email' }));
  }

  if (error) {
    console.error('Supabase profile save error:', error.message);
  }
}

// ---------- website feedback (shows in the reviews section) ----------
export async function fetchSiteFeedbackFromSupabase() {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('site_feedback')
    .select('id, author_name, rating, message, created_at')
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message);
  return data || [];
}

export async function saveSiteFeedbackToSupabase({ name, email, rating, message }) {
  if (!supabase) {
    throw new Error('Supabase is not set up, so feedback can not be saved.');
  }
  const { error } = await supabase.from('site_feedback').insert([
    {
      author_name: String(name || '').slice(0, 60),
      author_email: email || null,
      rating,
      message
    }
  ]);
  if (error) {
    // Only say "not set up" when the table is really missing. Other problems
    // (like a permission error) show their own message so they can be fixed.
    if (/could not find the table|schema cache|does not exist/i.test(error.message || '')) {
      throw new Error(
        'Feedback is not set up in Supabase yet. Run supabase/migrations/202612080001_site_feedback.sql in the SQL Editor, then try again.'
      );
    }
    throw new Error(`Could not send feedback: ${error.message}`);
  }
} 

// ---------- seller reviews (shown on the seller's profile for everyone) ----------
export async function fetchSellerReviewsFromSupabase() {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('seller_reviews')
    .select('id, seller_name, seller_email, reviewer_name, rating, comment, shoe_title, verified_purchase, created_at')
    .order('created_at', { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  return data || [];
}

export async function saveSellerReviewToSupabase({
  sellerName,
  sellerEmail,
  reviewerName,
  reviewerEmail,
  rating,
  comment,
  shoeTitle,
  verifiedPurchase
}) {
  if (!supabase) return;
  const { error } = await supabase.rpc('submit_seller_review', {
    p_seller_name: sellerName,
    p_reviewer_name: reviewerName,
    p_reviewer_email: reviewerEmail,
    p_rating: rating,
    p_comment: comment || '',
    p_shoe_title: shoeTitle || null,
    p_verified: Boolean(verifiedPurchase),
    p_seller_email: sellerEmail || null
  });
  if (error) throw new Error(error.message);
}

export async function deleteSellerReviewFromSupabase(reviewerEmail, sellerName) {
  if (!supabase) return;
  const { error } = await supabase.rpc('delete_seller_review', {
    p_reviewer_email: reviewerEmail,
    p_seller_name: sellerName
  });
  if (error) throw new Error(error.message);
}