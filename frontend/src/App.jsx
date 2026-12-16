import CheckoutSheet from './components/transactions/CheckoutSheet';
import { backdropClose } from './components/backdropClose';
import OrdersHubModal from './components/transactions/OrdersHubModal';
import { fetchOrders, transitionOrder } from './middleware/transactionService';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CircleUser,
  CircleUserRound,
  Handbag,
  Heart,
  HeartCheck,
  Mail,
  Message2,
  Plus,
  Search
} from 'pulsoicon-react';
import './styles/App.css';
import runningShoesIcon from './assets/running-shoes.png';
import shoppingBagIcon from './assets/shopping-bag.webp';
import aiScanBanner from './assets/ai-scan-banner.jpg';
import cameraIcon from './assets/camera.png';
import Portale from './portale/Portale';
import AiShoeScanner from './components/scanner/AiShoeScanner';
import ScanProgressBar from './components/ScanProgressBar';
import { flyToBag } from './utils/flyToBag';
import { EmojiText } from './components/EmojiIcons';
import {
  CLOUDINARY_MAX_UPLOAD_BYTES,
  isCloudinaryUploadReady,
  uploadProductImageToCloudinary
} from './services/cloudinary';
import LocationPin from './components/LocationPin';
import SortMenu from './components/SortMenu';
import SellerProfileModal from './components/SellerProfileModal';
import { verifyListingPhotoAuthenticity } from './services/aiImageDetector';
import {
  HERO_SHOE_SLIDES,
  BEST_SELLERS,
  DEFAULT_PRODUCTS,
  COLLECTIONS,
  CUSTOMER_REVIEWS,
  CATEGORIES,
  COLLECTION_NAMES,
  isInCollection,
  GENDERS,
  matchesGender,
  QUICK_CHAT_PROMPTS,
  DEFAULT_SHOE_PREVIEW,
  MAX_LISTING_PHOTOS,
  toPesoProduct,
  formatPeso,
  shuffleSlides,
  INITIAL_SELLER_REVIEWS,
  getSellerRatingSummary
} from './data/storeData';
import { loadAllExternalSneakers } from './services/sneakerApis';
import {
  NCR_PROVINCE_CODE,
  NCR_PROVINCE_NAME,
  fetchRegions,
  fetchProvinces,
  fetchRegionCities,
  fetchProvinceCities,
  fetchBarangays,
  fetchCountries,
  fetchStates,
  fetchStateCities,
  fetchCountryCities
} from './services/addressData';
import {
  createListingInSupabase,
  deleteConversationInSupabase,
  deleteListingFromSupabase,
  fetchListingsFromSupabase,
  fetchUserAccountFromSupabase,
  fetchUserMessagesFromSupabase,
  isSupabaseConfigured,
  purchaseListingStockInSupabase,
  restoreListingStockInSupabase,
  saveUserAccountToSupabase,
  sendMessageInSupabase,
  subscribeToListings,
  updateListingInSupabase,
  subscribeToUserMessages,
  uploadSneakerImageToSupabase,
  signInWithSupabase,
  ensureSupabaseSession,
  signInToSupabaseWithGoogleIdToken,
  resendSupabaseVerificationEmail,
  sendPasswordRecoveryEmail,
  updateSupabasePassword,
  subscribeToSupabaseAuth,
  fetchSiteFeedbackFromSupabase,
  saveSiteFeedbackToSupabase,
  fetchSellerReviewsFromSupabase,
  saveSellerReviewToSupabase,
  deleteSellerReviewFromSupabase,
  getSupabaseSessionUser,
  signOutOfSupabase,
  signUpWithSupabase
} from './middleware/supabaseClient';

// =========================================================
// GOOGLE / GMAIL OAUTH 2.0 API HELPER (DYNAMIC SDK LOADER)
// =========================================================
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const GOOGLE_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo';
const GOOGLE_CLIENT_ID =
  (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim() ||
  '51592992726-itv7lmapugm76dgv5fn74j1jsc42spn5.apps.googleusercontent.com';

let gisLoaderPromise = null;

function loadGoogleIdentityScript() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Browser environment is required.'));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve(window.google.accounts.oauth2);
  }
  if (gisLoaderPromise) {
    return gisLoaderPromise;
  }

  gisLoaderPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => {
        if (window.google?.accounts?.oauth2) {
          resolve(window.google.accounts.oauth2);
        } else {
          gisLoaderPromise = null;
          reject(new Error('Google OAuth2 client failed to initialize.'));
        }
      });
      existing.addEventListener('error', () => {
        gisLoaderPromise = null;
        reject(new Error('Failed to load Google Identity Services SDK.'));
      });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;

    script.onload = () => {
      if (window.google?.accounts?.oauth2) {
        resolve(window.google.accounts.oauth2);
      } else {
        gisLoaderPromise = null;
        reject(new Error('Google OAuth2 client unavailable after script load.'));
      }
    };

    script.onerror = () => {
      gisLoaderPromise = null;
      reject(
        new Error(
          'Unable to load Google Identity Services. Check your internet connection.'
        )
      );
    };

    document.head.appendChild(script);
  });

  return gisLoaderPromise;
}

function signOutGoogleSession(accessToken) {
  try {
    window.google?.accounts?.id?.disableAutoSelect();
    if (accessToken && window.google?.accounts?.oauth2?.revoke) {
      window.google.accounts.oauth2.revoke(accessToken, () => {});
    }
  } catch {
    // Ignore SDK cleanup errors
  }
}

// =========================================================
// TRANSPARENT SHOE CUTOUT & IMAGE UTILITIES
// =========================================================
const transparentShoeCache = new Map();

function TransparentShoeImg({ src, alt, className, draggable = false }) {
  const [cutoutSrc, setCutoutSrc] = useState(
    () => transparentShoeCache.get(src) || ''
  );

  useEffect(() => {
    if (!src) return;
    if (transparentShoeCache.has(src)) {
      setCutoutSrc(transparentShoeCache.get(src));
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      if (cancelled) return;
      try {
        const maxDim = 640;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);

        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;
        const total = w * h;

        const getRgb = (idx) => {
          const p = idx * 4;
          return [data[p], data[p + 1], data[p + 2]];
        };

        const colorDist = (a, b) =>
          Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

        const corners = [
          getRgb(2 * w + 2),
          getRgb(2 * w + (w - 3)),
          getRgb((h - 3) * w + 2),
          getRgb((h - 3) * w + (w - 3))
        ];

        const isBgCandidate = (rgb) => {
          let minD = Infinity;
          for (let c = 0; c < corners.length; c++) {
            const d = colorDist(rgb, corners[c]);
            if (d < minD) minD = d;
          }
          return minD < 64;
        };

        const bgMask = new Uint8Array(total);
        const queue = new Int32Array(total);
        let head = 0;
        let tail = 0;

        const tryEnqueue = (x, y) => {
          if (x < 0 || x >= w || y < 0 || y >= h) return;
          const idx = y * w + x;
          if (bgMask[idx]) return;
          if (isBgCandidate(getRgb(idx))) {
            bgMask[idx] = 1;
            queue[tail++] = idx;
          }
        };

        for (let x = 0; x < w; x++) {
          tryEnqueue(x, 0);
          tryEnqueue(x, h - 1);
        }
        for (let y = 0; y < h; y++) {
          tryEnqueue(0, y);
          tryEnqueue(w - 1, y);
        }

        while (head < tail) {
          const idx = queue[head++];
          const x = idx % w;
          const y = (idx / w) | 0;
          const curRgb = getRgb(idx);

          const neighbors = [
            [x - 1, y],
            [x + 1, y],
            [x, y - 1],
            [x, y + 1]
          ];

          for (let n = 0; n < 4; n++) {
            const nx = neighbors[n][0];
            const ny = neighbors[n][1];
            if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
            const nIdx = ny * w + nx;
            if (bgMask[nIdx]) continue;
            const nRgb = getRgb(nIdx);
            if (isBgCandidate(nRgb) && colorDist(curRgb, nRgb) < 22) {
              bgMask[nIdx] = 1;
              queue[tail++] = nIdx;
            }
          }
        }

        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const idx = y * w + x;
            const p = idx * 4;
            if (bgMask[idx]) {
              data[p + 3] = 0;
            } else {
              let nearBg1 = false;
              let nearBg2 = false;
              for (let dy = -2; dy <= 2; dy++) {
                for (let dx = -2; dx <= 2; dx++) {
                  const nx = x + dx;
                  const ny = y + dy;
                  if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
                    if (bgMask[ny * w + nx]) {
                      const step = Math.max(Math.abs(dx), Math.abs(dy));
                      if (step === 1) nearBg1 = true;
                      else if (step === 2) nearBg2 = true;
                    }
                  }
                }
              }
              if (nearBg1) {
                data[p + 3] = 95;
              } else if (nearBg2) {
                data[p + 3] = 210;
              }
            }
          }
        }

        ctx.putImageData(imageData, 0, 0);
        const resultUrl = canvas.toDataURL('image/png');
        transparentShoeCache.set(src, resultUrl);
        if (!cancelled) setCutoutSrc(resultUrl);
      } catch {
        if (!cancelled) setCutoutSrc(src);
      }
    };

    img.onerror = () => {
      if (!cancelled) setCutoutSrc(src);
    };

    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);

  return (
    <img
      src={cutoutSrc || src}
      alt={alt}
      className={`${className || ''} ${cutoutSrc ? 'cutout-ready' : 'cutout-loading'}`}
      draggable={draggable}
    />
  );
}

function compressImageFile(file, maxDim = 760, quality = 0.84) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(String(reader.result));
      img.src = String(reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// New accounts are not asked to pick a type: everyone starts as "Buyer & Seller" (both My
// Orders and Seller Center in their profile). Accounts that already have another value keep
// it ("Seller", "Buyer"; the old "Sneaker Buyer" counts as "Buyer").
const DEFAULT_ACCOUNT_ROLE = 'Buyer & Seller';

function normalizeAccountRole(role) {
  const r = String(role || '').trim().toLowerCase();
  if (r === 'seller') return 'Seller';
  if (r === 'buyer' || r === 'sneaker buyer') return 'Buyer';
  return 'Buyer & Seller';
}

// Which parts of the Orders Hub this account type gets in their profile:
// Buyer = My Orders, Seller = Seller Center, Buyer & Seller = both.
function accountOrderViews(role) {
  const r = normalizeAccountRole(role);
  if (r === 'Seller') return ['SELLER'];
  if (r === 'Buyer') return ['BUYER'];
  return ['BUYER', 'SELLER'];
}

function getInitials(name = 'SS') {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'SS'
  );
}

function formatMessageTimestamp(isoString) {
  if (!isoString) {
    return new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    });
  }
  return new Date(isoString).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit'
  });
}

function getProductSeller(product) {
  return (
    product.seller || {
      name: 'SoleSyndicate Concierge',
      location: 'Verified Dispatch Hub',
      avatar: '',
      bio: 'Official SoleSyndicate sneaker specialist'
    }
  );
}

// "Marcus Vance" -> "marcus-vance": a seller's web address (localhost:5173/marcus-vance).
function sellerSlug(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// The seller named in the page address, if any: localhost:5173/asd -> "asd".
function sellerSlugFromPath() {
  try {
    const first = window.location.pathname.split('/').filter(Boolean)[0] || '';
    return sellerSlug(decodeURIComponent(first));
  } catch {
    return '';
  }
}

// Photo check result for a seller listing (null for the built-in catalog).
// Shown as a green / red pill instead of a line in Key Specifications.
const PHOTO_AUTH_LINE = /^Photo Authenticity:/i;
// "Seller Location" and "Listed by" are already in the seller card, so they are not
// repeated in Key Specifications (older listings still have them saved).
const HIDDEN_SPEC_LINE = /^(Seller Location|Listed by):/i;

function getPhotoAuthenticity(product) {
  if (!product?.isUserListing) return null;
  const legacyLine = (product.specs || []).find((line) =>
    PHOTO_AUTH_LINE.test(line)
  );
  const verified =
    product.badge === 'VERIFIED AI' ||
    product.isAiVerified === true ||
    /Verified AI/i.test(legacyLine || '');
  return {
    verified,
    label: verified ? 'Verified Photo' : 'Unverified / AI-Generated Photo'
  };
}

// Photo strip in the listing view: which photo is in the middle of the strip,
// and how to slide a given photo into view.
function qvPhotoElements(strip) {
  return Array.from(strip?.children || []).filter((c) =>
    c.classList.contains('qv-photo')
  );
}
function qvActiveIndex(strip) {
  const photos = qvPhotoElements(strip);
  if (photos.length === 0) return 0;
  const middle = strip.scrollLeft + strip.clientWidth / 2;
  for (let i = 0; i < photos.length; i += 1) {
    if (middle < photos[i].offsetLeft + photos[i].offsetWidth) return i;
  }
  return photos.length - 1;
}
function qvScrollToPhoto(strip, index) {
  const photo = qvPhotoElements(strip)[index];
  if (photo) strip.scrollTo({ left: photo.offsetLeft, behavior: 'smooth' });
}

// Sizes the seller types are free text (up to 20 letters), each with its own stock.
const MAX_SIZE_LABEL_LENGTH = 20;
// Adds one typed size + stock to the list (or updates the stock if the size is already there).
function addSizeEntry(entries, labelText, stockText) {
  const label = String(labelText || '').trim().replace(/\s+/g, ' ');
  if (!label) return { entries, error: '' };
  if (label.length > MAX_SIZE_LABEL_LENGTH) {
    return {
      entries,
      error: `Keep the size to ${MAX_SIZE_LABEL_LENGTH} letters or fewer.`
    };
  }
  const stock = Math.floor(Number(stockText));
  if (
    String(stockText).trim() === '' ||
    !Number.isFinite(stock) ||
    stock < 1 ||
    stock > MAX_LISTING_STOCK
  ) {
    return {
      entries,
      error: `Stock for "${label}" must be a whole number from 1 to ${MAX_LISTING_STOCK}.`
    };
  }
  const at = entries.findIndex(
    (entry) => entry.label.toLowerCase() === label.toLowerCase()
  );
  const next =
    at >= 0
      ? entries.map((entry, i) => (i === at ? { ...entry, stock } : entry))
      : [...entries, { label, stock }];
  return { entries: next, error: '' };
}

// The automatic "<buyer> purchased <shoe>" message that checkout drops into a chat.
function isPurchaseMessage(text) {
  return String(text || '').trimStart().startsWith('🛍');
}

// Accept / cancel answers to a purchase message are chat messages that start
// with one of these. Each message names its order number (SS-261206-19F5AD),
// which is how Orders Hub knows which order was accepted or cancelled.
const ORDER_ACCEPTED_PREFIX = '✅ Order accepted';
const ORDER_CANCELLED_PREFIX = '❌ Order cancelled';
const ORDER_NUMBER_RE = /\bSS-\d{6}-[A-Z0-9]+\b/;
function extractOrderNumber(text) {
  const match = String(text || '').match(ORDER_NUMBER_RE);
  return match ? match[0] : '';
}
function getOrderDecision(messages, purchaseIndex, orderNo = '') {
  for (let i = purchaseIndex + 1; i < messages.length; i += 1) {
    const text = String(messages[i].text || '').trimStart();
    const isAccept = text.startsWith(ORDER_ACCEPTED_PREFIX);
    const isCancel = text.startsWith(ORDER_CANCELLED_PREFIX);
    if (orderNo) {
      // Match by order number, wherever the answer sits in the chat.
      if ((isAccept || isCancel) && extractOrderNumber(text) === orderNo) {
        return {
          type: isAccept ? 'accepted' : 'cancelled',
          by: messages[i].senderName
        };
      }
    } else {
      // Older purchase messages without an order number: next answer wins.
      if (isPurchaseMessage(text)) return null;
      if (isAccept) return { type: 'accepted', by: messages[i].senderName };
      if (isCancel) return { type: 'cancelled', by: messages[i].senderName };
    }
  }
  return null;
}
// Pair every accept / cancel answer in a chat with the purchase message it
// belongs to, so the purchase bubble can turn into its final state in place.
// Returns { decisions: { [purchaseIndex]: { type, by, time } }, hidden: Set }
// where `hidden` holds the answer messages that are now shown inside the
// purchase bubble (so they are not drawn a second time).
function resolveOrderDecisions(messages) {
  const decisions = {};
  const hidden = new Set();
  const list = messages || [];
  list.forEach((msg, i) => {
    const text = String(msg.text || '').trimStart();
    const isAccept = text.startsWith(ORDER_ACCEPTED_PREFIX);
    const isCancel = text.startsWith(ORDER_CANCELLED_PREFIX);
    if (!isAccept && !isCancel) return;
    const no = extractOrderNumber(text);
    let target = -1;
    if (no) {
      // Match by order number, wherever the purchase sits in the chat.
      for (let j = 0; j < list.length; j += 1) {
        const t = String(list[j].text || '').trimStart();
        if (isPurchaseMessage(t) && extractOrderNumber(t) === no) {
          target = j;
          break;
        }
      }
    } else {
      // Older answers without an order number: the closest earlier purchase
      // that is still waiting for an answer.
      for (let j = i - 1; j >= 0; j -= 1) {
        const t = String(list[j].text || '').trimStart();
        if (isPurchaseMessage(t) && !decisions[j]) {
          target = j;
          break;
        }
      }
    }
    if (target < 0) return;
    // The first answer decides; later duplicates are just hidden.
    if (!decisions[target]) {
      decisions[target] = {
        type: isAccept ? 'accepted' : 'cancelled',
        by: msg.senderName,
        byEmail: msg.senderEmail,
        time: msg.time
      };
    }
    hidden.add(i);
  });
  return { decisions, hidden };
}
// order number -> 'pending' | 'accepted' | 'cancelled', read from all chats.
function buildOrderDecisions(threads) {
  const result = {};
  const answers = [];
  Object.values(threads || {}).forEach((thread) => {
    (thread.messages || []).forEach((msg) => {
      const text = String(msg.text || '').trimStart();
      const no = extractOrderNumber(text);
      if (!no) return;
      if (isPurchaseMessage(text)) {
        if (!result[no]) result[no] = 'pending';
      } else if (text.startsWith(ORDER_ACCEPTED_PREFIX)) {
        answers.push({ no, status: 'accepted', at: msg.createdAt || '' });
      } else if (text.startsWith(ORDER_CANCELLED_PREFIX)) {
        answers.push({ no, status: 'cancelled', at: msg.createdAt || '' });
      }
    });
  });
  // Oldest first, so the latest answer wins.
  answers
    .sort((x, y) => String(x.at).localeCompare(String(y.at)))
    .forEach(({ no, status }) => {
      result[no] = status;
    });
  return result;
}
// Delivery answers the seller posts in the chat once an accepted order is on
// its way. They are chat messages so the buyer sees them too, and so the
// Seller Center can rebuild its order list from the chat.
const ORDER_DELIVERED_PREFIX = '📦 Order delivered';
const ORDER_NOT_DELIVERED_PREFIX = '🚫 Order not delivered';
// The buyer's answer once the seller says it was delivered.
const ORDER_RECEIVED_PREFIX = '📬 Order received';
const ORDER_NOT_RECEIVED_PREFIX = '⚠️ Order not received';
// order number -> 'delivered' | 'notdelivered' | 'received' | 'notreceived'
// (the latest answer in the chats wins).
function buildOrderDeliveryStates(threads) {
  const answers = [];
  Object.values(threads || {}).forEach((thread) => {
    (thread.messages || []).forEach((msg, idx) => {
      const text = String(msg.text || '').trimStart();
      const no = extractOrderNumber(text);
      if (!no) return;
      let state = '';
      if (text.startsWith(ORDER_DELIVERED_PREFIX)) state = 'delivered';
      else if (text.startsWith(ORDER_NOT_DELIVERED_PREFIX)) state = 'notdelivered';
      else if (text.startsWith(ORDER_RECEIVED_PREFIX)) state = 'received';
      else if (text.startsWith(ORDER_NOT_RECEIVED_PREFIX)) state = 'notreceived';
      if (state) answers.push({ no, state, at: msg.createdAt || '', idx });
    });
  });
  const result = {};
  answers
    .sort((x, y) => String(x.at).localeCompare(String(y.at)) || x.idx - y.idx)
    .forEach(({ no, state }) => {
      result[no] = state;
    });
  return result;
}
// order number -> { delivered, notdelivered, received, notreceived, cancelled }: when each delivery /
// receipt answer was sent in the chat (the latest one of each kind), for the Orders Hub.
function buildOrderDeliveryTimes(threads) {
  const times = {};
  const kinds = [
    ['delivered', ORDER_DELIVERED_PREFIX],
    ['notdelivered', ORDER_NOT_DELIVERED_PREFIX],
    ['received', ORDER_RECEIVED_PREFIX],
    ['notreceived', ORDER_NOT_RECEIVED_PREFIX],
    ['cancelled', ORDER_CANCELLED_PREFIX]
  ];
  Object.values(threads || {}).forEach((thread) => {
    (thread.messages || []).forEach((msg) => {
      const text = String(msg.text || '').trimStart();
      const no = extractOrderNumber(text);
      if (!no) return;
      const kind = kinds.find(([, prefix]) => text.startsWith(prefix));
      if (!kind) return;
      const at = msg.createdAt || '';
      const bucket = (times[no] = times[no] || {});
      if (!bucket[kind[0]] || String(at).localeCompare(String(bucket[kind[0]])) >= 0) {
        bucket[kind[0]] = at;
      }
    });
  });
  return times;
}
// Chat list: a shopping bag shows on a conversation while someone's purchase of the
// current member's pair is waiting for an answer. Once the seller accepts or
// declines it, the bag goes away.
function threadHasBuyerOrder(thread, myEmail) {
  const me = String(myEmail || '').trim().toLowerCase();
  if (!me || String(thread?.sellerEmail || '').trim().toLowerCase() !== me) {
    return false;
  }
  const messages = thread.messages || [];
  const { decisions } = resolveOrderDecisions(messages);
  return messages.some((m, i) => isPurchaseMessage(m.text) && !decisions[i]);
}
// Which delivery / receipt answer a chat message is (or '' for a normal message).
function getSystemMessageKind(text) {
  const t = String(text || '').trimStart();
  if (t.startsWith(ORDER_NOT_DELIVERED_PREFIX)) return 'notdelivered';
  if (t.startsWith(ORDER_DELIVERED_PREFIX)) return 'delivered';
  if (t.startsWith(ORDER_NOT_RECEIVED_PREFIX)) return 'notreceived';
  if (t.startsWith(ORDER_RECEIVED_PREFIX)) return 'received';
  return '';
}

// Small round icons used by the order messages in the chat.
function ChatGlyph({ name, size = 18 }) {
  const paths = {
    x: <path d="M7 7l10 10M17 7L7 17" />,
    check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
    bag: <path d="M6 8h12l-1 12H7L6 8zM9 8V6.5a3 3 0 0 1 6 0V8" />,
    box: <path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5v-9zM3.5 7.5L12 12l8.5-4.5M12 12v9" />,
    warn: <path d="M12 4l9 16H3L12 4zM12 10v4.5M12 17.5v.01" />
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {name === 'x-circle' && <circle cx="12" cy="12" r="9" />}
      {name === 'x-circle' ? paths.x : paths[name]}
    </svg>
  );
}

// A coloured card for an order update (purchased / canceled / delivered).
function ChatOrderCard({ tone, icon, title, time, children }) {
  return (
    <div className="chat-card-row">
      <div className={`chat-card ${tone}`}>
        <span className={`chat-card-icon ${tone}`}>
          <ChatGlyph name={icon} size={20} />
        </span>
        <div className="chat-card-body">
          <strong className="chat-card-title">{title}</strong>
          {children}
          <span className="chat-card-time">{time}</span>
        </div>
      </div>
    </div>
  );
}

const PURCHASE_TEXT_RE =
  /purchased (.+?) \((\d+) pairs?(?:, (.+?))?\) for ₱([\d,.]+)/;
// Orders this member sells, read from the purchase messages in their chats.
function buildSellerChatOrders(threads, myEmail) {
  const me = String(myEmail || '').trim().toLowerCase();
  const byNo = {};
  Object.values(threads || {}).forEach((thread) => {
    if (String(thread.sellerEmail || '').trim().toLowerCase() !== me) return;
    (thread.messages || []).forEach((msg) => {
      const text = String(msg.text || '').trimStart();
      const no = extractOrderNumber(text);
      if (!no) return;
      if (isPurchaseMessage(text)) {
        const m = text.match(PURCHASE_TEXT_RE);
        byNo[no] = {
          ...(byNo[no] || {}),
          order_number: no,
          threadKey: thread.threadKey,
          listing_id: thread.listingId,
          buyerName: msg.senderName || thread.buyerName || '',
          title: m ? m[1] : thread.listingName || 'Order',
          quantity: m ? Number(m[2]) : 1,
          size: m && m[3] ? m[3] : '',
          total: m ? Number(m[4].replace(/,/g, '')) : Number(thread.listingPrice || 0),
          image: thread.listingImage || '',
          created_at: msg.createdAt || ''
        };
      } else if (text.startsWith(ORDER_DELIVERED_PREFIX)) {
        byNo[no] = { ...(byNo[no] || {}), deliveryResult: 'delivered' };
      } else if (text.startsWith(ORDER_NOT_DELIVERED_PREFIX)) {
        byNo[no] = { ...(byNo[no] || {}), deliveryResult: 'notdelivered' };
      }
    });
  });
  return Object.values(byNo).filter((o) => o.threadKey);
}
const FEEDBACK_TITLES = {
  5: 'LOVING SOLESYNDICATE',
  4: 'GREAT EXPERIENCE',
  3: 'DECENT, ROOM TO GROW',
  2: 'NEEDS IMPROVEMENT',
  1: 'DISAPPOINTED'
};
function isListingOwner(product, user) {
  if (!product?.isUserListing || !user?.email || !product?.ownerEmail) {
    return false;
  }
  return (
    product.ownerEmail.trim().toLowerCase() === user.email.trim().toLowerCase()
  );
}

function buildThreadKey(listingId, buyerEmail) {
  return `${String(listingId)}::${buyerEmail.trim().toLowerCase()}`;
}

// Finds the chat I already have with a given person (any listing, and
// whichever of us is the buyer or the seller). The chat with the newest
// message wins; empty chats come last.
function findExistingThreadWithPerson(threads, myEmail, otherEmail) {
  const me = String(myEmail || '').trim().toLowerCase();
  const other = String(otherEmail || '').trim().toLowerCase();
  const lastActivity = (t) => {
    const last = t.messages?.[t.messages.length - 1];
    return last?.createdAt ? new Date(last.createdAt).getTime() || 0 : 0;
  };
  const matches = Object.values(threads || {})
    .filter(
      (t) =>
        (t.buyerEmail === me && t.sellerEmail === other) ||
        (t.sellerEmail === me && t.buyerEmail === other)
    )
    .sort((a, b) => lastActivity(b) - lastActivity(a));
  return matches[0] || null;
}

function groupMessageRowsIntoThreads(rows) {
  const map = {};
  (rows || []).forEach((row) => {
    const key = buildThreadKey(row.listing_id, row.buyer_email);
    if (!map[key]) {
      map[key] = {
        threadKey: key,
        listingId: String(row.listing_id),
        listingName: row.listing_name,
        listingImage: row.listing_image || '',
        listingPrice: Number(row.listing_price || 0),
        sellerEmail: row.seller_email.trim().toLowerCase(),
        sellerName: row.seller_name,
        buyerEmail: row.buyer_email.trim().toLowerCase(),
        buyerName: row.buyer_name,
        buyerUserId: row.buyer_user_id || null,
        sellerUserId: row.seller_user_id || null,
        messages: []
      };
    }
    map[key].messages.push({
      id: row.id,
      senderEmail: row.sender_email.trim().toLowerCase(),
      senderName: row.sender_name,
      text: row.message_text,
      time: formatMessageTimestamp(row.created_at),
      createdAt: row.created_at
    });
  });
  return map;
}

// =========================================================
// GMAIL / GOOGLE API LOGIN & REGISTRATION MODAL
// =========================================================
// Reads the name / email / photo out of Google's signed ID token.
function decodeGoogleCredential(idToken) {
  try {
    const base64 = idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((ch) => '%' + ch.charCodeAt(0).toString(16).padStart(2, '0'))
        .join('')
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

// Random value for Google's ID token, so a token can not be replayed (Supabase checks it).
async function makeGoogleNonce() {
  const raw =
    (window.crypto?.randomUUID ? window.crypto.randomUUID() : String(Math.random()))
      .replace(/-/g, '') + Date.now().toString(36);
  const digest = await window.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(raw)
  );
  const hashed = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  return { raw, hashed };
}

// Google's official "Continue with Google" button. One click, no password:
// it hands back a signed ID token for the Google account that is signed in.
function GoogleSignInButton({
  onCredential,
  onError,
  width = 260,
  text = 'continue_with'
}) {
  const holderRef = useRef(null);
  const handlersRef = useRef({ onCredential, onError });
  handlersRef.current = { onCredential, onError };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await loadGoogleIdentityScript();
        const gid = window.google?.accounts?.id;
        if (cancelled || !gid || !holderRef.current) return;
        const nonce = await makeGoogleNonce();
        if (cancelled) return;
        gid.initialize({
          client_id: GOOGLE_CLIENT_ID,
          nonce: nonce.hashed,
          ux_mode: 'popup',
          auto_select: false,
          callback: (response) =>
            handlersRef.current.onCredential?.(response.credential, nonce.raw)
        });
        holderRef.current.innerHTML = '';
        gid.renderButton(holderRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text,
          shape: 'pill',
          width
        });
      } catch (err) {
        handlersRef.current.onError?.(
          err?.message || 'Could not load the Google button.'
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return <div ref={holderRef} className="chat-auth-google-button" />;
}

// "Remember me": ticked = stay logged in for 30 days; unticked = only while
// this browser tab stays open.
const STORAGE_REMEMBER_KEY = 'solesyndicate_remember_v1';
// Signing in with this account sends you to the /admin analytics page.
const ADMIN_EMAIL = 'solesyndicateadmin@gmail.com';

const TAB_SESSION_KEY = 'solesyndicate_tab_session_v1';
const REMEMBER_DAYS = 30;
const STORAGE_REMEMBERED_EMAIL_KEY = 'solesyndicate_remembered_email_v1';

function readRememberedEmail() {
  try {
    return localStorage.getItem(STORAGE_REMEMBERED_EMAIL_KEY) || '';
  } catch {
    return '';
  }
}

function recordRememberChoice(remember) {
  try {
    localStorage.setItem(
      STORAGE_REMEMBER_KEY,
      JSON.stringify({
        until: remember ? Date.now() + REMEMBER_DAYS * 24 * 60 * 60 * 1000 : 0
      })
    );
    sessionStorage.setItem(TAB_SESSION_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}

function loadSavedSession() {
  try {
    const saved = JSON.parse(
      localStorage.getItem('solesyndicate_session_v1') || 'null'
    );
    if (!saved) return null;

    const rememberRaw = localStorage.getItem(STORAGE_REMEMBER_KEY);
    if (rememberRaw) {
      const { until } = JSON.parse(rememberRaw);
      const stillRemembered = Number(until) > Date.now();
      const sameTab = sessionStorage.getItem(TAB_SESSION_KEY) === '1';
      if (!stillRemembered && !sameTab) {
        localStorage.removeItem('solesyndicate_session_v1');
        return null;
      }
    }
    return saved;
  } catch {
    return null;
  }
}

// Small line icons for the login / sign-up form.
function AuthIcon({ name }) {
  const common = {
    width: 20,
    height: 20,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true
  };
  if (name === 'user') {
    return (
      <svg {...common}>
        <circle cx="12" cy="8" r="3.6" />
        <path d="M5 20c.8-3.6 3.6-5.4 7-5.4s6.2 1.8 7 5.4" />
      </svg>
    );
  }
  if (name === 'mail') {
    return (
      <svg {...common}>
        <rect x="3" y="5" width="18" height="14" rx="3" />
        <path d="m4 7 8 6 8-6" />
      </svg>
    );
  }
  if (name === 'eye') {
    return (
      <svg {...common}>
        <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    );
  }
  if (name === 'eye-off') {
    return (
      <svg {...common}>
        <path d="M3 3l18 18" />
        <path d="M10.6 6A10 10 0 0 1 12 5.5c6.4 0 10 6.5 10 6.5a17 17 0 0 1-3.1 3.9M6.6 7.6A16.5 16.5 0 0 0 2 12s3.6 6.5 10 6.5c1.5 0 2.8-.3 4-.9" />
        <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      </svg>
    );
  }
  if (name === 'chevron') {
    return (
      <svg {...common}>
        <path d="m9 6 6 6-6 6" />
      </svg>
    );
  }
  return null;
}

// "City, Province" (+ country when it is not the Philippines)
function formatLocation(a) {
  return [
    a?.city,
    a?.province,
    a?.country && a.country !== 'Philippines' ? a.country : ''
  ]
    .filter(Boolean)
    .join(', ');
}

// Mobile number helpers (Philippine format: 09171234567 or +639171234567).
function cleanPhone(raw) {
  return String(raw || '').replace(/[\s()-]/g, '');
}
function isValidPhone(raw) {
  return /^(\+?63|0)9\d{9}$/.test(cleanPhone(raw));
}

// Full address line for the profile:
// "Brgy. Zone 1, Digos City, Davao del Sur, Davao Region, 8002"
function formatFullAddress(a, { withPostal = false } = {}) {
  if (!a?.country) return '';
  const isPH = a.country === 'Philippines';
  const parts = isPH
    ? [
        a.street,
        a.barangay ? `Brgy. ${a.barangay}` : '',
        a.city,
        a.province,
        a.region,
        withPostal ? a.postalCode : ''
      ]
    : [a.street, a.city, a.province, a.country, withPostal ? a.postalCode : ''];
  return parts.filter(Boolean).join(', ');
}

// Tap-to-choose address: Country > (Philippines: Region > Province > City >
// Barangay) or (elsewhere: State/Province > City). Lists come from addressData.js.
function AddressPicker({ value, onChange, placeholder }) {
  const empty = { country: '', region: '', province: '', city: '', barangay: '' };
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState('country');
  const [sel, setSel] = useState(empty);
  const [codes, setCodes] = useState({ region: '', province: '', city: '' });
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [search, setSearch] = useState('');
  const [manual, setManual] = useState({ country: '', state: '', city: '' });
  const countriesRef = useRef([]);

  const isPH = (value?.country || '') === 'Philippines';
  const summary = value?.country
    ? (isPH
        ? [value.region, value.province, value.city, value.barangay]
        : [value.city, value.province, value.country]
      )
        .filter(Boolean)
        .join(', ')
    : '';

  const toOptions = (list) =>
    list.map((item) =>
      typeof item === 'string'
        ? { key: item, label: item }
        : { key: item.code, label: item.label || item.name, code: item.code }
    );

  const loadList = async (name, s, c) => {
    switch (name) {
      case 'country': {
        if (countriesRef.current.length === 0) {
          const list = await fetchCountries();
          // Philippines first, everything else A-Z.
          countriesRef.current = [...list].sort((a, b) =>
            a.name === 'Philippines' ? -1 : b.name === 'Philippines' ? 1 : 0
          );
        }
        return countriesRef.current.map((ct) => ({
          key: ct.name,
          label: ct.name
        }));
      }
      case 'region':
        return toOptions(await fetchRegions());
      case 'province':
        return toOptions(await fetchProvinces(c.region));
      case 'city':
        return toOptions(
          c.province === NCR_PROVINCE_CODE
            ? await fetchRegionCities(c.region)
            : await fetchProvinceCities(c.province)
        );
      case 'barangay':
        return toOptions(await fetchBarangays(c.city));
      case 'state':
        return toOptions(await fetchStates(s.country));
      case 'wcity':
        return toOptions(
          s.province
            ? await fetchStateCities(s.country, s.province)
            : await fetchCountryCities(s.country)
        );
      default:
        return [];
    }
  };

  // Show one step's list; returns the options (so callers can skip empty steps).
  const go = async (name, s, c) => {
    setLoading(true);
    setSearch('');
    try {
      const list = await loadList(name, s, c);
      setSel(s);
      setCodes(c);
      setStep(name);
      setOptions(list);
      return list;
    } catch {
      setFailed(true);
      setManual({ country: s.country || '', state: s.province || '', city: '' });
      setStep('manual');
      return [];
    } finally {
      setLoading(false);
    }
  };

  const openPicker = () => {
    setOpen(true);
    setFailed(false);
    go('country', empty, { region: '', province: '', city: '' });
  };

  const finish = (finalSel) => {
    onChange(finalSel);
    setOpen(false);
  };

  const pick = async (opt) => {
    if (step === 'country') {
      const ns = { ...empty, country: opt.label };
      const nc = { region: '', province: '', city: '' };
      if (opt.label === 'Philippines') {
        await go('region', ns, nc);
      } else {
        let list = await go('state', ns, nc);
        if (list.length === 0) {
          list = await go('wcity', ns, nc);
          if (list.length === 0) {
            setManual({ country: ns.country, state: '', city: '' });
            setStep('manual');
          }
        }
      }
    } else if (step === 'region') {
      const ns = { ...sel, region: opt.label };
      const nc = { ...codes, region: opt.code };
      const list = await go('province', ns, nc);
      if (list.length === 0) {
        // Metro Manila (NCR) has no provinces: go straight to cities.
        await go(
          'city',
          { ...ns, province: NCR_PROVINCE_NAME },
          { ...nc, province: NCR_PROVINCE_CODE }
        );
      }
    } else if (step === 'province') {
      await go(
        'city',
        { ...sel, province: opt.label },
        { ...codes, province: opt.code }
      );
    } else if (step === 'city') {
      const ns = { ...sel, city: opt.label };
      const nc = { ...codes, city: opt.code };
      const list = await go('barangay', ns, nc);
      if (list.length === 0) finish(ns);
    } else if (step === 'barangay') {
      finish({ ...sel, barangay: opt.label });
    } else if (step === 'state') {
      const ns = { ...sel, province: opt.label };
      const list = await go('wcity', ns, codes);
      if (list.length === 0) {
        setManual({ country: ns.country, state: ns.province, city: '' });
        setStep('manual');
      }
    } else if (step === 'wcity') {
      finish({ ...sel, city: opt.label });
    }
  };

  const goBack = () => {
    const none = { region: '', province: '', city: '' };
    if (step === 'region' || step === 'state' || step === 'manual') {
      go('country', empty, none);
    } else if (step === 'province') {
      go('region', { ...empty, country: sel.country }, none);
    } else if (step === 'city') {
      if (codes.province === NCR_PROVINCE_CODE) {
        go('region', { ...empty, country: sel.country }, none);
      } else {
        go(
          'province',
          { ...empty, country: sel.country, region: sel.region },
          { ...none, region: codes.region }
        );
      }
    } else if (step === 'barangay') {
      go(
        'city',
        {
          ...empty,
          country: sel.country,
          region: sel.region,
          province: sel.province
        },
        { ...codes, city: '' }
      );
    } else if (step === 'wcity') {
      if (sel.province) {
        go('state', { ...empty, country: sel.country }, none);
      } else {
        go('country', empty, none);
      }
    }
  };

  const stepTitle = {
    country: 'Select country',
    region: 'Select region',
    province: 'Select province',
    city: 'Select city / municipality',
    barangay: 'Select barangay',
    state: 'Select state / province',
    wcity: 'Select city',
    manual: 'Enter your area'
  }[step];

  const query = search.trim().toLowerCase();
  const shown = options
    .filter((o) => !query || o.label.toLowerCase().includes(query))
    .slice(0, 500);

  const trail = [sel.country, sel.region, sel.province, sel.city]
    .filter(Boolean)
    .join(' › ');

  return (
    <>
      <button
        type="button"
        className="ap-row"
        onClick={openPicker}
        aria-haspopup="dialog"
      >
        <span className={summary ? 'ap-row-text' : 'ap-row-text ap-empty'}>
          {summary || placeholder || 'Region, Province, City, Barangay'}
        </span>
        <span className="ap-row-chevron">
          <AuthIcon name="chevron" />
        </span>
      </button>

      {open &&
        createPortal(
          <div
            className="ap-overlay"
            {...backdropClose(() => setOpen(false))}
            role="dialog"
            aria-modal="true"
            aria-label="Choose your address"
          >
            <div className="ap-sheet" onClick={(e) => e.stopPropagation()}>
              <div className="ap-head">
                {step !== 'country' ? (
                  <button
                    type="button"
                    className="ap-icon-btn"
                    onClick={goBack}
                    aria-label="Back"
                  >
                    ‹
                  </button>
                ) : (
                  <span className="ap-icon-spacer" />
                )}
                <strong>{stepTitle}</strong>
                <button
                  type="button"
                  className="ap-icon-btn"
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                >
                  ✕
                </button>
              </div>

              {trail && <div className="ap-trail">{trail}</div>}

              {step === 'manual' ? (
                <div className="ap-manual">
                  {failed && (
                    <p className="ap-note">
                      The address list could not be loaded. Type your area
                      instead.
                    </p>
                  )}
                  <input
                    type="text"
                    placeholder="Country"
                    value={manual.country}
                    onChange={(e) =>
                      setManual({ ...manual, country: e.target.value })
                    }
                  />
                  <input
                    type="text"
                    placeholder="State / Province (optional)"
                    value={manual.state}
                    onChange={(e) =>
                      setManual({ ...manual, state: e.target.value })
                    }
                  />
                  <input
                    type="text"
                    placeholder="City"
                    value={manual.city}
                    onChange={(e) =>
                      setManual({ ...manual, city: e.target.value })
                    }
                  />
                  <button
                    type="button"
                    className="ap-done"
                    disabled={!manual.country.trim() || !manual.city.trim()}
                    onClick={() =>
                      finish({
                        ...empty,
                        country: manual.country.trim(),
                        province: manual.state.trim(),
                        city: manual.city.trim()
                      })
                    }
                  >
                    Done
                  </button>
                </div>
              ) : (
                <>
                  <input
                    type="search"
                    className="ap-search"
                    placeholder="Search..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  <div className="ap-list" role="listbox">
                    {loading && <div className="ap-status">Loading...</div>}
                    {!loading && shown.length === 0 && (
                      <div className="ap-status">No results</div>
                    )}
                    {!loading &&
                      shown.map((o) => (
                        <button
                          key={o.key}
                          type="button"
                          role="option"
                          className="ap-option"
                          onClick={() => pick(o)}
                        >
                          {o.label}
                        </button>
                      ))}
                  </div>
                </>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

function AuthModal({
  initialMode = 'login',
  registeredUsers,
  onClose,
  onCompleteAuth,
  onNotify,
  onSupabaseIssue
}) {
  const [mode, setMode] = useState(initialMode);
  const [isLoadingGoogle, setIsLoadingGoogle] = useState(false);
  const [googleButtonFailed, setGoogleButtonFailed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [verificationRequired, setVerificationRequired] = useState(false);

  const [email, setEmail] = useState(readRememberedEmail);
  const [password, setPassword] = useState('');
  // After sign up: the "What do we call you?" page
  const [pendingNewUser, setPendingNewUser] = useState(null);
  const [callName, setCallName] = useState('');
  const role = DEFAULT_ACCOUNT_ROLE;
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  // Address chosen from the picker (Country > Region > Province > City > Barangay)
  const [addr, setAddr] = useState({
    country: '',
    region: '',
    province: '',
    city: '',
    barangay: ''
  });
  const [postal, setPostal] = useState('');
  const [phone, setPhone] = useState('');
  const [onboardPhone, setOnboardPhone] = useState('');
  const [onboardAddr, setOnboardAddr] = useState({
    country: '',
    region: '',
    province: '',
    city: '',
    barangay: ''
  });

  // "City, Province" (+ country when it is not the Philippines)
  const locationFromAddress = formatLocation;

  // Every successful login remembers the "Remember me" choice first.
  const completeAuth = (user, isNew) => {
    recordRememberChoice(rememberMe);
    try {
      if (rememberMe && user?.email) {
        localStorage.setItem(STORAGE_REMEMBERED_EMAIL_KEY, user.email);
      } else {
        localStorage.removeItem(STORAGE_REMEMBERED_EMAIL_KEY);
      }
    } catch {
      // Ignore storage errors
    }
    return onCompleteAuth(user, isNew);
  };

  const [pendingGoogleProfile, setPendingGoogleProfile] = useState(null);
  const [onboardName, setOnboardName] = useState('');
  const onboardRole = DEFAULT_ACCOUNT_ROLE;

  // Everything that happens once we know which Google account is signing in.
  const finishGoogleLogin = async (googleUser) => {
    const cleanEmail = googleUser.email.trim().toLowerCase();
    const localMatch = registeredUsers.find(
      (u) =>
        u.email.toLowerCase() === cleanEmail ||
        (u.googleSub && u.googleSub === googleUser.googleSub)
    );
    const cloudMatch = isSupabaseConfigured
      ? await fetchUserAccountFromSupabase(cleanEmail)
      : null;

    const existing = cloudMatch
      ? {
          id: `user_${cleanEmail}`,
          googleSub: cloudMatch.google_sub || googleUser.googleSub,
          authProvider: 'google',
          emailVerified: true,
          name: cloudMatch.name || googleUser.name,
          email: cleanEmail,
          location: cloudMatch.location || '',
          address: cloudMatch.address || undefined,
          phone: cloudMatch.phone || '',
          role: cloudMatch.role || 'Buyer & Seller',
          avatar: googleUser.avatar || cloudMatch.avatar || '',
          bio: cloudMatch.bio || '',
          savedState: {
            favorites: cloudMatch.favorites || [],
            cart: cloudMatch.cart || [],
            orders: cloudMatch.orders || []
          }
        }
      : localMatch;

    if (existing) {
      await completeAuth(
        {
          ...existing,
          avatar: googleUser.avatar || existing.avatar,
          googleSub: googleUser.googleSub,
          authProvider: 'google',
          emailVerified: true,
          accessToken: googleUser.accessToken
        },
        false
      );
    } else {
      setPendingGoogleProfile(googleUser);
      setOnboardName(googleUser.name || '');
      setMode('google-onboard');
    }
  };

  // Main sign-in: Google's own button. It also creates the Supabase login in the same
  // step, so messaging and listings just work afterwards, with no extra password or click.
  const handleGoogleCredential = async (idToken, rawNonce) => {
    recordRememberChoice(rememberMe);
    setError('');
    setIsLoadingGoogle(true);
    try {
      const claims = decodeGoogleCredential(idToken);
      if (!claims?.email) {
        throw new Error('Google did not share your email. Try again.');
      }
      // Real Google accounts only: Google itself must have verified this email.
      if (!claims.email_verified) {
        throw new Error(
          'This Google account has not verified its email address, so it cannot be used to sign in.'
        );
      }
      // Real accounts only: Supabase checks Google's signed token on the server. If it
      // cannot confirm the account, nobody is let in (no unverified, local-only accounts).
      if (!isSupabaseConfigured) {
        throw new Error(
          'Google sign-in needs the Supabase connection to verify real accounts. Log in with your email and password instead.'
        );
      }
      await signInToSupabaseWithGoogleIdToken(idToken, rawNonce, claims.email);
      onSupabaseIssue?.('');

      await finishGoogleLogin({
        googleSub: claims.sub,
        email: claims.email,
        emailVerified: true,
        name: claims.name || claims.email.split('@')[0],
        avatar: claims.picture || '',
        accessToken: ''
      });
    } catch (err) {
      setError(err.message || 'Google authentication failed.');
    } finally {
      setIsLoadingGoogle(false);
    }
  };

  const handleFinishGoogleRegistration = async (e) => {
    e.preventDefault();
    if (!pendingGoogleProfile) return;
    const onboardLocationText = locationFromAddress(onboardAddr);
    if (!onboardName.trim() || !onboardAddr.country || !onboardAddr.city) {
      setError('Please enter your display name and choose your location.');
      return;
    }
    if (!isValidPhone(onboardPhone)) {
      setError('Please enter a valid mobile number, e.g. 0917 123 4567.');
      return;
    }

    setIsSubmitting(true);
    await completeAuth(
      {
        id: `user_${Date.now()}`,
        googleSub: pendingGoogleProfile.googleSub,
        authProvider: 'google',
        emailVerified: pendingGoogleProfile.emailVerified,
        name: onboardName.trim(),
        email: pendingGoogleProfile.email.trim().toLowerCase(),
        location: onboardLocationText,
        address: { ...onboardAddr },
        phone: cleanPhone(onboardPhone),
        role: onboardRole,
        avatar: pendingGoogleProfile.avatar || '',
        bio: `${onboardRole} • ${onboardLocationText}`,
        accessToken: pendingGoogleProfile.accessToken,
        createdAt: new Date().toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric'
        })
      },
      true
    );
    setIsSubmitting(false);
  };

  const handleManualLogin = async (e) => {
    e.preventDefault();
    recordRememberChoice(rememberMe);
    setError('');
    setNotice('');
    setVerificationRequired(false);
    setIsSubmitting(true);
    try {
      if (!isSupabaseConfigured) {
        setError(
          'Supabase authentication is not configured. Please try again later.'
        );
        return;
      }

      const cleanEmail = email.trim().toLowerCase();
      let authData;
      try {
        authData = await signInWithSupabase(cleanEmail, password);
      } catch (loginErr) {
        if (/email_not_confirmed|email not confirmed/i.test(loginErr.message || '')) {
          setError(
            'Please verify your email before signing in.'
          );
          setVerificationRequired(true);
        } else if (/invalid login credentials/i.test(loginErr.message || '')) {
          setError('Invalid email or password.');
        } else {
          setError(loginErr.message || 'Unable to sign in. Please try again.');
        }
        return;
      }

      const authUser = authData?.user;
      if (!authUser) {
        setError('Unable to sign in. Please try again.');
        return;
      }
      const emailIsVerified = Boolean(
        authUser.email_confirmed_at || authUser.confirmed_at
      );
      if (!emailIsVerified) {
        await signOutOfSupabase();
        setError('Please verify your email before signing in.');
        setVerificationRequired(true);
        return;
      }
      const cloudProfile = await fetchUserAccountFromSupabase(cleanEmail);
      await completeAuth(
        {
          id: authUser?.id,
          googleSub: cloudProfile?.google_sub,
          authProvider: 'gmail-form',
          emailVerified: emailIsVerified,
          name:
            cloudProfile?.name ||
            authUser?.user_metadata?.name ||
            cleanEmail.split('@')[0],
          email: cleanEmail,
          location: cloudProfile?.location || '',
          phone: cloudProfile?.phone || '',
          role: cloudProfile?.role || 'Buyer & Seller',
          avatar: cloudProfile?.avatar || '',
          bio: cloudProfile?.bio || '',
          savedState: {
            favorites: cloudProfile?.favorites || [],
            cart: cloudProfile?.cart || [],
            orders: cloudProfile?.orders || []
          }
        },
        false
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendVerificationEmail = async () => {
    if (!verificationRequired) return;
    setNotice('');
    setIsSubmitting(true);
    try {
      await resendSupabaseVerificationEmail(email.trim().toLowerCase());
      setNotice('Verification email sent. Check your inbox and spam folder.');
    } catch (resendError) {
      setError(
        resendError instanceof Error
          ? resendError.message
          : 'Unable to resend the verification email. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordRecoveryRequest = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!email.trim()) {
      setError('Enter your email address to receive a recovery link.');
      return;
    }

    setIsSubmitting(true);
    try {
      await sendPasswordRecoveryEmail(
        email.trim().toLowerCase(),
        window.location.origin
      );
      setNotice(
        'If an account exists for this address, a password recovery email has been sent.'
      );
    } catch (recoveryError) {
      setError(
        recoveryError instanceof Error
          ? recoveryError.message
          : 'Unable to send a password recovery email. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePasswordUpdate = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      await updateSupabasePassword(password);
      setPassword('');
      setMode('login');
      setNotice('Password updated. You can now sign in with your new password.');
    } catch (passwordError) {
      setError(
        passwordError instanceof Error
          ? passwordError.message
          : 'Unable to update your password. Please try again.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleManualRegister = async (e) => {
    e.preventDefault();
    recordRememberChoice(rememberMe);
    setError('');
    setNotice('');
    const cleanEmail = email.trim().toLowerCase();
    // Temporary name; the real one is asked on the next page.
    const cleanName = cleanEmail.split('@')[0];
    const cleanLocation = locationFromAddress(addr);
    const isPHAddr = addr.country === 'Philippines';
    const address = {
      ...addr,
      postalCode: postal.trim()
    };

    if (!cleanEmail) {
      setError('Please enter your Gmail address.');
      return;
    }
    if (!isValidPhone(phone)) {
      setError('Please enter a valid mobile number, e.g. 0917 123 4567.');
      return;
    }
    if (!addr.country || !addr.city || (isPHAddr && !addr.barangay)) {
      setError('Please choose your location (tap the Address row).');
      return;
    }
    if (isPHAddr ? !/^\d{4}$/.test(address.postalCode) : !/^[A-Za-z0-9][A-Za-z0-9 -]{1,9}$/.test(address.postalCode)) {
      setError(
        isPHAddr
          ? 'Postal code must be 4 digits.'
          : 'Please enter a valid postal / ZIP code.'
      );
      return;
    }

    if (!cleanEmail.endsWith('@gmail.com')) {
      setError('Please enter a valid @gmail.com address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      if (!isSupabaseConfigured) {
        setError(
          'Supabase authentication is not configured. Please try again later.'
        );
        return;
      }

      const existsInCloud = Boolean(await fetchUserAccountFromSupabase(cleanEmail));
      if (existsInCloud) {
        const message = 'An account with this Gmail already exists. Please Log In.';
        setError(message);
        onNotify?.(message);
        return;
      }

      const authData = await signUpWithSupabase({
        email: cleanEmail,
        password,
        name: cleanName,
        location: cleanLocation,
        role,
        address
      });
      const authUser = authData?.user;
      if (!authUser || authUser.identities?.length === 0) {
        const message = authUser
          ? 'An account with this Gmail already exists. Please Log In.'
          : 'Unable to create your account. Please try again.';
        setError(message);
        onNotify?.(message);
        return;
      }
      const emailIsVerified = Boolean(
        authUser.email_confirmed_at || authUser.confirmed_at
      );
      if (!authData.session || !emailIsVerified) {
        if (authData.session && !emailIsVerified) {
          await signOutOfSupabase();
        }
        setEmail(cleanEmail);
        setPassword('');
        setMode('login');
        setNotice(
          'Account created. Please check your email for the confirmation link, then sign in.'
        );
        return;
      }

      setPendingNewUser({
        id: authUser.id,
        authProvider: 'gmail-form',
        emailVerified: emailIsVerified,
        name: cleanName,
        email: cleanEmail,
        location: cleanLocation,
        address,
        phone: cleanPhone(phone),
        role,
        avatar: '',
        bio: `${role} • ${cleanLocation}`,
        createdAt: new Date().toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric'
        })
      });
      setMode('what-call-you');
    } catch (registerError) {
      const detail =
        registerError instanceof Error ? registerError.message : String(registerError || '');
      const message = /already registered|already exists/i.test(detail)
        ? 'An account with this Gmail already exists. Please Log In.'
        : detail || 'Unable to create your account. Please try again.';
      setError(message);
      onNotify?.(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Last sign-up step: "What do we call you?", then enter the storefront.
  const handleFinishCallName = async (e) => {
    e.preventDefault();
    setError('');
    const chosen = callName.trim();
    if (!chosen) {
      setError('Please tell us what to call you.');
      return;
    }
    if (!pendingNewUser) return;
    setIsSubmitting(true);
    try {
      await completeAuth({ ...pendingNewUser, name: chosen }, true);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="qv-backdrop auth-glass-backdrop"
      {...backdropClose(onClose)}
      role="dialog"
      aria-modal="true"
      aria-label="SoleSyndicate Account Authentication"
    >
      <div
        className="auth-modal auth-glass"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="qv-close auth-glass-close"
          aria-label="Close authentication modal"
          onClick={onClose}
        >
          ✕
        </button>

        {mode === 'what-call-you' && pendingNewUser ? (
          <>
            <h2 className="auth-glass-title">What do we call you?</h2>
            <p className="auth-glass-sub">
              This is the name buyers and sellers will see on your profile.
            </p>

            {error && <div className="auth-glass-error">{error}</div>}

            <form className="auth-glass-form" onSubmit={handleFinishCallName}>
              <div className="glass-input">
                <input
                  id="call-name"
                  type="text"
                  required
                  autoFocus
                  maxLength={40}
                  aria-label="What do we call you?"
                  autoComplete="nickname"
                  value={callName}
                  onChange={(e) => setCallName(e.target.value)}
                  placeholder="Your name or nickname"
                />
                <span className="glass-icon">
                  <AuthIcon name="user" />
                </span>
              </div>
              <button
                type="submit"
                className="glass-submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Setting things up...' : 'Continue'}
              </button>
            </form>
          </>
        ) : mode === 'google-onboard' && pendingGoogleProfile ? (
          <>
            <h2 className="auth-glass-title">Almost there</h2>
            <p className="auth-glass-sub">
              Confirm your profile to start buying and listing sneakers.
            </p>

            <div className="google-onboard-card auth-glass-card">
              <ProfileImage
                src={pendingGoogleProfile.avatar}
                alt={pendingGoogleProfile.name}
                fallback={
                  <div className="seller-mini-initials">
                    {getInitials(pendingGoogleProfile.name)}
                  </div>
                }
              />
              <div>
                <div className="google-onboard-email">
                  {pendingGoogleProfile.email}
                </div>
              </div>
            </div>

            {error && <div className="auth-glass-error">{error}</div>}

            <form
              className="auth-glass-form"
              onSubmit={handleFinishGoogleRegistration}
            >
              <div className="glass-input">
                <input
                  id="onboard-name"
                  type="text"
                  required
                  aria-label="Display name"
                  value={onboardName}
                  onChange={(e) => setOnboardName(e.target.value)}
                  placeholder="Display name"
                />
                <span className="glass-icon">
                  <AuthIcon name="user" />
                </span>
              </div>

              <div className="glass-input">
                <input
                  id="onboard-phone"
                  type="tel"
                  inputMode="tel"
                  required
                  aria-label="Mobile number"
                  autoComplete="tel"
                  value={onboardPhone}
                  onChange={(e) =>
                    setOnboardPhone(e.target.value.replace(/[^\d+\s()-]/g, ''))
                  }
                  placeholder="Mobile number (e.g. 0917 123 4567)"
                />
              </div>

              <AddressPicker
                value={onboardAddr}
                onChange={setOnboardAddr}
                placeholder="Country, Region, City"
              />

              <button
                type="submit"
                className="glass-submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Creating account...' : 'Done'}
              </button>
            </form>
          </>
        ) : (
          <>
            <h2 className="auth-glass-title">
              {mode === 'login'
                ? 'Login'
                : mode === 'register'
                ? 'Sign up'
                : mode === 'forgot-password'
                ? 'Forgot password?'
                : 'Choose a new password'}
            </h2>
            <p className="auth-glass-sub">
              {mode === 'login'
                ? 'Welcome back please login to your account'
                : mode === 'register'
                ? 'Create your account to start buying and selling'
                : mode === 'forgot-password'
                ? 'Enter your email and we will send a password recovery link'
                : 'Enter a new password for your account'}
            </p>

            {error && (
              <div className="auth-glass-error" role="alert">
                {error}
                {verificationRequired && mode === 'login' && (
                  <button
                    type="button"
                    className="glass-link"
                    disabled={isSubmitting}
                    onClick={handleResendVerificationEmail}
                  >
                    {isSubmitting
                      ? 'Sending...'
                      : 'Resend verification email'}
                  </button>
                  )}
              </div>
            )}
            {notice && (
              <div className="auth-glass-success" role="status">
                {notice}
              </div>
            )}

            {mode === 'login' ? (
              <form className="auth-glass-form" onSubmit={handleManualLogin}>
                <div className="glass-input">
                  <input
                    id="login-email"
                    type="email"
                    required
                    aria-label="Gmail address"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setVerificationRequired(false);
                      setError('');
                      setNotice('');
                    }}
                    placeholder="Gmail address"
                  />
                  <span className="glass-icon">
                    <AuthIcon name="user" />
                  </span>
                </div>

                <div className="glass-input">
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    aria-label="Password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password"
                  />
                  <button
                    type="button"
                    className="glass-icon glass-eye"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    <AuthIcon name={showPassword ? 'eye' : 'eye-off'} />
                  </button>
                </div>

                <label className="glass-remember">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                  />
                  <span>Remember me</span>
                </label>

                <button
                  type="submit"
                  className="glass-submit"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Logging in...' : 'Login'}
                </button>
              </form>
            ) : mode === 'forgot-password' ? (
              <form
                className="auth-glass-form"
                onSubmit={handlePasswordRecoveryRequest}
              >
                <div className="glass-input">
                  <input
                    id="recovery-email"
                    type="email"
                    required
                    aria-label="Email address"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email address"
                  />
                  <span className="glass-icon">
                    <AuthIcon name="mail" />
                  </span>
                </div>
                <button
                  type="submit"
                  className="glass-submit"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Sending...' : 'Send recovery email'}
                </button>
              </form>
            ) : mode === 'password-recovery' ? (
              <form
                className="auth-glass-form"
                onSubmit={handlePasswordUpdate}
              >
                <div className="glass-input">
                  <input
                    id="new-password"
                    type={showPassword ? 'text' : 'password'}
                    minLength={6}
                    required
                    aria-label="New password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="New password (min. 6 characters)"
                  />
                  <button
                    type="button"
                    className="glass-icon glass-eye"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    <AuthIcon name={showPassword ? 'eye' : 'eye-off'} />
                  </button>
                </div>
                <button
                  type="submit"
                  className="glass-submit"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Updating...' : 'Update password'}
                </button>
              </form>
            ) : (
              <form
                className="auth-glass-form"
                onSubmit={handleManualRegister}
              >
                <div className="glass-input">
                  <input
                    id="reg-email"
                    type="email"
                    required
                    aria-label="Gmail address"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Gmail address"
                  />
                  <span className="glass-icon">
                    <AuthIcon name="mail" />
                  </span>
                </div>

                <div className="glass-input">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    minLength={6}
                    required
                    aria-label="Create password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password (min. 6 characters)"
                  />
                  <button
                    type="button"
                    className="glass-icon glass-eye"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    <AuthIcon name={showPassword ? 'eye' : 'eye-off'} />
                  </button>
                </div>

                <div className="glass-input">
                  <input
                    id="reg-phone"
                    type="tel"
                    inputMode="tel"
                    required
                    aria-label="Mobile number"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) =>
                      setPhone(e.target.value.replace(/[^\d+\s()-]/g, ''))
                    }
                    placeholder="Mobile number (e.g. 0917 123 4567)"
                  />
                </div>

                <div className="glass-group-title">Address</div>
                <AddressPicker value={addr} onChange={setAddr} />

                <div className="glass-input">
                  <input
                    id="reg-postal"
                    type="text"
                    inputMode={addr.country === 'Philippines' ? 'numeric' : 'text'}
                    required
                    maxLength={addr.country === 'Philippines' ? 4 : 10}
                    aria-label="Postal code"
                    autoComplete="postal-code"
                    value={postal}
                    onChange={(e) =>
                      setPostal(
                        addr.country === 'Philippines'
                          ? e.target.value.replace(/\D/g, '')
                          : e.target.value.replace(/[^A-Za-z0-9 -]/g, '')
                      )
                    }
                    placeholder="Postal Code"
                  />
                </div>

                <button
                  type="submit"
                  className="glass-submit"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Creating account...' : 'Sign up'}
                </button>
              </form>
            )}

            {mode === 'login' && (
              <p className="glass-switch">
                <button
                  type="button"
                  className="glass-link"
                  onClick={() => {
                    setMode('forgot-password');
                    setError('');
                    setNotice('');
                    setVerificationRequired(false);
                  }}
                >
                  Forgot password?
                </button>
              </p>
            )}

            {(mode === 'login' || mode === 'register') && (
              <>
                <div className="glass-or">
                  <span>or</span>
                </div>

                {googleButtonFailed ? (
                  <div className="google-oauth-official">
                    <p className="google-oauth-status">
                      Google sign-in could not load. Check your internet connection
                      and that accounts.google.com is not blocked, then try again.
                      You can still log in with your email and password.
                    </p>
                    <button
                      type="button"
                      className="glass-link"
                      onClick={() => setGoogleButtonFailed(false)}
                    >
                      Try Google again
                    </button>
                  </div>
                ) : (
                  <div className="google-oauth-official">
                    <GoogleSignInButton
                      key={mode}
                      width={300}
                      text={mode === 'login' ? 'continue_with' : 'signup_with'}
                      onCredential={handleGoogleCredential}
                      onError={() => setGoogleButtonFailed(true)}
                    />
                    {isLoadingGoogle && (
                      <div className="google-oauth-status">
                        Connecting to Google…
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {mode === 'login' || mode === 'register' ? (
              <p className="glass-switch">
                {mode === 'login'
                  ? "Don't have an account? "
                  : 'Already have an account? '}
                <button
                  type="button"
                  className="glass-link"
                  onClick={() => {
                    setMode(mode === 'login' ? 'register' : 'login');
                    setError('');
                    setNotice('');
                    setVerificationRequired(false);
                  }}
                >
                  {mode === 'login' ? 'Signup' : 'Login'}
                </button>
              </p>
            ) : (
              <p className="glass-switch">
                <button
                  type="button"
                  className="glass-link"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setNotice('');
                    setVerificationRequired(false);
                  }}
                >
                  Back to Login
                </button>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

// Group purchased items by seller so the buyer can optionally review each one.
function getPurchaseReviewTargets(items, user) {
  const myEmail = (user?.email || '').trim().toLowerCase();
  const myName = (user?.name || '').trim().toLowerCase();
  const map = new Map();
  (items || []).forEach((it) => {
    const seller = getProductSeller(it);
    const sellerName = seller?.name;
    if (!sellerName) return;
    const ownerEmail = (it.ownerEmail || '').trim().toLowerCase();
    if (
      (myEmail && ownerEmail === myEmail) ||
      (myName && sellerName.trim().toLowerCase() === myName)
    ) {
      return; // can't review yourself
    }
    if (!map.has(sellerName)) {
      map.set(sellerName, {
        sellerName,
        sellerEmail: ownerEmail,
        location: seller.location,
        shoes: []
      });
    }
    map.get(sellerName).shoes.push(it.name);
  });
  return [...map.values()];
}

// Optional post-purchase review prompt (shown after checkout / from Order History).
function PurchaseReviewModal({ targets, onSubmitReview, onClose }) {
  const [drafts, setDrafts] = useState({});
  const [error, setError] = useState('');

  const setDraft = (name, patch) =>
    setDrafts((prev) => ({ ...prev, [name]: { ...prev[name], ...patch } }));

  const ratedCount = targets.filter((t) => drafts[t.sellerName]?.rating).length;

  const handleSubmit = () => {
    setError('');
    for (const t of targets) {
      const d = drafts[t.sellerName];
      if (!d?.rating) continue; // optional: skip sellers left unrated
      const res = onSubmitReview({
        sellerName: t.sellerName,
        sellerEmail: t.sellerEmail,
        rating: d.rating,
        comment: d.comment || '',
        shoeTitle: t.shoes.join(', '),
        verifiedPurchase: true
      });
      if (res && !res.ok) {
        setError(res.error || 'Could not save review.');
        return;
      }
    }
    onClose();
  };

  return (
    <div
      className="qv-backdrop"
      {...backdropClose(onClose)}
      role="dialog"
      aria-modal="true"
      aria-label="Review your seller"
    >
      <div className="pr-modal" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="qv-close"
          aria-label="Skip review"
          onClick={onClose}
        >
          ✕
        </button>
        <h3 className="pr-title">How was your purchase?</h3>
        <p className="pr-sub">
          Leave a review for your seller. This is optional, you can skip it.
        </p>

        {targets.map((t) => {
          const d = drafts[t.sellerName] || {};
          return (
            <div className="pr-seller-card" key={t.sellerName}>
              <div className="pr-seller-head">
                <strong>{t.sellerName}</strong>
                {t.location && <span>{t.location}</span>}
              </div>
              <div className="pr-shoes">Bought: {t.shoes.join(', ')}</div>
              <div className="pr-stars" role="radiogroup" aria-label="Rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={d.rating === n}
                    aria-label={`${n} star${n > 1 ? 's' : ''}`}
                    className={`pr-star ${n <= (d.rating || 0) ? 'on' : ''}`}
                    onClick={() => setDraft(t.sellerName, { rating: n })}
                  >
                    ★
                  </button>
                ))}
              </div>
              <textarea
                className="pr-comment"
                rows={2}
                maxLength={400}
                placeholder="Optional: share how the transaction went..."
                value={d.comment || ''}
                onChange={(e) =>
                  setDraft(t.sellerName, { comment: e.target.value })
                }
              />
            </div>
          );
        })}

        {error && <div className="pr-error">{error}</div>}

        <div className="pr-actions">
          <button type="button" className="pr-skip" onClick={onClose}>
            Skip for now
          </button>
          <button
            type="button"
            className="pr-submit"
            disabled={ratedCount === 0}
            onClick={handleSubmit}
          >
            Submit review{ratedCount > 1 ? 's' : ''}
          </button>
        </div>
      </div>
    </div>
  );
}

// Small line icons for the account hub (one place, so every icon shares the same stroke).
const HUB_ICONS = {
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
    </>
  ),
  tag: (
    <>
      <path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
      <circle cx="7.5" cy="7.5" r="1" />
    </>
  ),
  clipboard: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <rect x="9" y="2" width="6" height="4" rx="1" />
      <path d="M9 12h6M9 16h4" />
    </>
  ),
  cart: (
    <>
      <circle cx="9" cy="20" r="1.3" />
      <circle cx="18" cy="20" r="1.3" />
      <path d="M2 3h3l2.6 12.4a1 1 0 0 0 1 .8h9.4a1 1 0 0 0 1-.8L21 7H6" />
    </>
  ),
  star: <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />,
  mail: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 7l9 6 9-6" />
    </>
  ),
  logout: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="M16 17l5-5-5-5M21 12H9" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  phone: (
    <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z" />
  ),
  people: (
    <>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3 20a6 6 0 0 1 12 0" />
      <path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M18 14a6 6 0 0 1 3 6" />
    </>
  ),
  chevron: <path d="M9 6l6 6-6 6" />,
  close: <path d="M6 6l12 12M18 6L6 18" />
};

// A profile picture that falls back to the no-photo look when its link is broken or
// blocked (otherwise the browser shows the person's name as text inside the circle).
function ProfileImage({ src, alt, className, fallback }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  if (!src || failed) return fallback;
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

function HubIcon({ name }) {
  if (name === 'avatar') {
    // grey person silhouette, shown when there is no profile photo
    return (
      <svg viewBox="0 0 96 96" className="ah-icon-avatar" aria-hidden="true">
        <rect width="96" height="96" fill="#e5e7eb" />
        <circle cx="48" cy="38" r="17" fill="#b4b9c2" />
        <path d="M14 96c2-20 16-32 34-32s32 12 34 32z" fill="#b4b9c2" />
      </svg>
    );
  }
  if (name === 'starFill') {
    return (
      <svg viewBox="0 0 24 24" className="ah-icon" aria-hidden="true" fill="currentColor">
        <path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 24 24"
      className="ah-icon"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {HUB_ICONS[name]}
    </svg>
  );
}

function AccountHubModal({
  user,
  userListings,
  initialTab = 'profile',
  ordersPanel = null,
  orders = [],
  favoritesCount,
  sellerReviewsMap,
  allBuyerReviews = [],
  onClose,
  onUpdateProfile,
  onDeleteListing,
  onEditListing,
  onOpenSellModal,
  onSignOut
}) {
  const [activeTab, setActiveTab] = useState(initialTab);
  const [nameDraft, setNameDraft] = useState(user.name || '');
  const [locationDraft, setLocationDraft] = useState(user.location || '');
  // The address chosen at sign-up, ready to edit.
  const [addressDraft, setAddressDraft] = useState(user.address || {});
  const [bioDraft, setBioDraft] = useState(user.bio || '');
  const [phoneDraft, setPhoneDraft] = useState(user.phone || '');
  const [phoneError, setPhoneError] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  // Reviews other users left about me + reviews I wrote about others.
  const myReviewSummary = getSellerRatingSummary(
    { name: user.name },
    sellerReviewsMap
  );
  // Reviews follow the account: by email, by my name, or by the seller name my
  // listings were posted under (so renaming the profile never hides reviews).
  const myEmailKey = String(user.email || '').trim().toLowerCase();
  const myNameKeys = new Set(
    [user.name, ...userListings.map((p) => p.seller?.name)]
      .filter(Boolean)
      .map((n) => String(n).trim().toLowerCase())
  );
  const reviewsAboutMe = (() => {
    const seen = new Set();
    const out = [];
    const add = (r) => {
      if (!r || seen.has(r.id)) return;
      seen.add(r.id);
      out.push(r);
    };
    myReviewSummary.reviews.forEach(add);
    allBuyerReviews.forEach((r) => {
      const byEmail =
        myEmailKey && String(r.sellerEmail || '').toLowerCase() === myEmailKey;
      const byName = myNameKeys.has(String(r.sellerName).trim().toLowerCase());
      if (byEmail || byName) add(r);
    });
    return out;
  })();

  const handleSaveProfile = (e) => {
    e.preventDefault();
    if (phoneDraft.trim() && !isValidPhone(phoneDraft)) {
      setPhoneError('Enter a valid mobile number, e.g. 0917 123 4567.');
      return;
    }
    setPhoneError('');
    const nextAddress = addressDraft.country
      ? { ...addressDraft, postalCode: user.address?.postalCode || '' }
      : user.address;
    onUpdateProfile({
      ...user,
      name: nameDraft.trim() || user.name,
      // Location and full address always come from the same picker.
      location:
        (addressDraft.country && formatLocation(addressDraft)) ||
        locationDraft.trim() ||
        user.location,
      address: nextAddress,
      phone: phoneDraft.trim() ? cleanPhone(phoneDraft) : '',
      bio: bioDraft.trim()
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  };

  const reviewsLabel =
    reviewsAboutMe.length > 0
      ? `${myReviewSummary.rating} (${reviewsAboutMe.length} ${
          reviewsAboutMe.length === 1 ? 'review' : 'reviews'
        })`
      : 'No reviews yet';
  const fullAddress = formatFullAddress(user.address) || user.location;
  const isAdmin = String(user?.email || '').trim().toLowerCase() === ADMIN_EMAIL;

  // Left menu and the tab pills both drive the same `activeTab`.
  // Buyer = My Orders, Seller = Seller Center, Buyer & Seller = both.
  const orderViews = accountOrderViews(user.role);
  const canBuy = orderViews.includes('BUYER');
  const canSell = orderViews.includes('SELLER');
  const ordersMenuLabel = canSell && !canBuy ? 'Seller Center' : 'My Orders';
  const ordersTabLabel =
    canBuy && canSell ? 'My Orders & Seller Center' : canSell ? 'Seller Center' : 'My Orders';

  const menuItems = [
    { id: 'profile', label: 'My Account', icon: 'user' },
    { id: 'listings', label: 'My Listings', icon: 'tag' },
    { id: 'orders', label: ordersMenuLabel, icon: 'clipboard' },
    { id: 'reviews', label: 'My Reviews', icon: 'star' }
  ];
  const tabItems = [
    { id: 'profile', label: 'Account & Profile', icon: 'user' },
    { id: 'listings', label: `My Listings (${userListings.length})`, icon: 'tag' },
    { id: 'orders', label: ordersTabLabel, icon: 'cart' },
    { id: 'reviews', label: `My Reviews (${reviewsAboutMe.length})`, icon: 'star' }
  ];
  const stats = [
    { label: 'Saved', value: favoritesCount },
    { label: 'Listings', value: userListings.length, tab: 'listings' },
    // what you bought: sellers-only accounts do not have this
    ...(canBuy ? [{ label: 'Orders', value: orders.length, tab: 'orders' }] : []),
    { label: 'Reviews', value: reviewsAboutMe.length, tab: 'reviews' }
  ];

  return (
    <div
      className="qv-backdrop"
      {...backdropClose(onClose)}
      role="dialog"
      aria-modal="true"
      aria-label="Member Account Hub"
    >
      <div className="ah-modal" onClick={(e) => e.stopPropagation()}>
        <aside className="ah-sidebar">
          <div className="ah-brand">
            SoleSyndicate<span>.</span>
          </div>
          <nav className="ah-menu" aria-label="Account menu">
            {menuItems.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`ah-menu-item ${activeTab === item.id ? 'active' : ''}`}
                aria-current={activeTab === item.id ? 'page' : undefined}
                onClick={() => setActiveTab(item.id)}
              >
                <HubIcon name={item.icon} />
                {item.label}
              </button>
            ))}
            <button type="button" className="ah-menu-item ah-menu-logout" onClick={onSignOut}>
              <HubIcon name="logout" />
              Log Out
            </button>
          </nav>
        </aside>

        <div className="ah-main">
          <header className="ah-banner">
            <button
              type="button"
              className="ah-close"
              aria-label="Close account hub"
              onClick={onClose}
            >
              <HubIcon name="close" />
            </button>

            <div className="ah-avatar">
              <ProfileImage
                src={user.avatar}
                alt={user.name}
                fallback={<HubIcon name="avatar" />}
              />
            </div>

            <div className="ah-identity">
              <h2>{user.name}</h2>
              <p className="ah-line">
                <HubIcon name="mail" />
                <span>{user.email}</span>
              </p>
              {fullAddress && (
                <p className="ah-line">
                  <HubIcon name="pin" />
                  <span>{fullAddress}</span>
                </p>
              )}
              {user.phone && (
                <p className="ah-line">
                  <HubIcon name="phone" />
                  <span>{user.phone}</span>
                </p>
              )}
              <button
                type="button"
                className="ah-rating"
                onClick={() => setActiveTab('reviews')}
                aria-label="View reviews about you"
              >
                {reviewsAboutMe.length > 0 && <HubIcon name="starFill" />}
                {reviewsAboutMe.length > 0 ? (
                  <>
                    <strong>{myReviewSummary.rating}</strong>
                    <span>
                      ({reviewsAboutMe.length}{' '}
                      {reviewsAboutMe.length === 1 ? 'review' : 'reviews'})
                    </span>
                  </>
                ) : (
                  <span>{reviewsLabel}</span>
                )}
              </button>
            </div>

            <div className="ah-stats">
              {stats.map((st) =>
                st.tab ? (
                  <button
                    key={st.label}
                    type="button"
                    className="ah-stat ah-stat-link"
                    onClick={() => setActiveTab(st.tab)}
                  >
                    <strong>{st.value}</strong>
                    <span>{st.label}</span>
                  </button>
                ) : (
                  <div key={st.label} className="ah-stat">
                    <strong>{st.value}</strong>
                    <span>{st.label}</span>
                  </div>
                )
              )}
            </div>
          </header>

          <div className="ah-tabs" role="tablist" aria-label="Account sections">
            {tabItems.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={`ah-tab ${activeTab === tab.id ? 'active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <HubIcon name={tab.icon} />
                {tab.label}
              </button>
            ))}
          </div>

          <div className="ah-panel profile-tab-panel" role="tabpanel">
            {activeTab === 'profile' && (
              <form className="ah-form" onSubmit={handleSaveProfile}>
                <h3 className="ah-form-title">Profile Information</h3>

                {savedNotice && (
                  <div className="profile-saved-toast">
                    ✓ Profile updated and saved to your account!
                  </div>
                )}

                <div className="ah-row-2">
                  <div className="ah-field">
                    <label htmlFor="hub-name">Display Name</label>
                    <input
                      id="hub-name"
                      type="text"
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                    />
                  </div>
                  <div className="ah-field">
                    <label htmlFor="hub-phone">Phone Number</label>
                    <input
                      id="hub-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      value={phoneDraft}
                      onChange={(e) => setPhoneDraft(e.target.value)}
                      placeholder="0917 123 4567"
                    />
                    {phoneError && <small className="ah-error">{phoneError}</small>}
                  </div>
                </div>

                <div className="ah-field">
                  <label htmlFor="hub-location">Address</label>
                  <div className="ah-addr">
                    <HubIcon name="pin" />
                    <AddressPicker
                      value={addressDraft}
                      onChange={(a) => {
                        setAddressDraft(a);
                        setLocationDraft(formatLocation(a));
                      }}
                      placeholder={
                        formatFullAddress(user.address) ||
                        locationDraft ||
                        'Choose your address'
                      }
                    />
                  </div>
                </div>

                <div className="ah-field">
                  <label htmlFor="hub-bio">Bio / Meetup Preferences</label>
                  <div className="ah-with-icon">
                    <HubIcon name="people" />
                    <textarea
                      id="hub-bio"
                      rows={2}
                      value={bioDraft}
                      onChange={(e) => setBioDraft(e.target.value)}
                    />
                  </div>
                </div>

                <div className="ah-form-actions">
                  {isAdmin && (
                    <a href="/admin" className="ah-analytics-link">
                      Go to Analytics
                    </a>
                  )}
                  <button type="submit" className="ah-save">
                    Save Profile Changes
                    <HubIcon name="chevron" />
                  </button>
                </div>
              </form>
            )}

          {activeTab === 'listings' && (
            <>
              {userListings.length === 0 ? (
                <div className="profile-empty-box">
                  <p>You haven&apos;t listed any sneakers yet.</p>
                  <button
                    type="button"
                    className="sell-submit-btn"
                    onClick={() => {
                      onClose();
                      onOpenSellModal();
                    }}
                  >
                    + List Your First Pair
                  </button>
                </div>
              ) : (
                <div className="profile-items-list">
                  {userListings.map((item) => {
                    // How many pairs are left (all sizes together) and per size.
                    const perSize = item.optionStocks || null;
                    const sizeSum = perSize
                      ? Object.values(perSize).reduce((a, v) => a + (Number(v) || 0), 0)
                      : null;
                    const stockNum = Number(item.stock);
                    const pairsLeft = Number.isFinite(stockNum)
                      ? Math.max(0, Math.floor(stockNum))
                      : sizeSum ?? 1;
                    const isSoldOut = pairsLeft <= 0;
                    return (
                    <div key={item.id} className="profile-list-card">
                      <img src={item.image} alt={item.name} />
                      <div className="profile-list-info">
                        <span className="brand-pill">{item.brand}</span>
                        <h4>{item.name}</h4>
                        <p>
                          {formatPeso(item.price)} • Sizes:{' '}
                          {(item.options || [])
                            .map((o) =>
                              perSize && o in perSize
                                ? `${o} (${Math.max(0, Number(perSize[o]) || 0)})`
                                : o
                            )
                            .join(', ')}
                        </p>
                        <span
                          className={`profile-stock-badge ${
                            isSoldOut ? 'sold-out' : pairsLeft <= 3 ? 'low' : 'in-stock'
                          }`}
                        >
                          {isSoldOut
                            ? 'Sold out'
                            : pairsLeft <= 3
                              ? `Only ${pairsLeft} left`
                              : `${pairsLeft} in stock`}
                        </span>
                      </div>
                      <div className="profile-list-actions">
                        <button
                          type="button"
                          className="qv-edit-listing-btn"
                          onClick={() => {
                            onClose();
                            onEditListing(item);
                          }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="account-signout-btn"
                          onClick={() => onDeleteListing(item.id)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {activeTab === 'reviews' && (
            <div className="sp-reviews">
              <h4 className="hub-reviews-heading">
                Reviews about you ({reviewsAboutMe.length})
              </h4>
              {reviewsAboutMe.length === 0 ? (
                <div className="profile-empty-box">
                  <p>
                    No one has reviewed you yet. Reviews from buyers will show
                    up here.
                  </p>
                </div>
              ) : (
                <>
                  <div className="sp-reviews-summary">
                    <strong>{myReviewSummary.rating}</strong>
                    <div>
                      <span className="sp-stars">
                        {'★'.repeat(Math.round(Number(myReviewSummary.rating) || 0))}
                      </span>
                      <span>
                        Average from {reviewsAboutMe.length}{' '}
                        {reviewsAboutMe.length === 1 ? 'review' : 'reviews'}
                      </span>
                    </div>
                  </div>
                  {reviewsAboutMe.map((r) => (
                    <article key={r.id} className="sp-review">
                      <div className="sp-review-top">
                        <span className="sp-review-avatar">
                          {(r.reviewerName || 'SS').slice(0, 2).toUpperCase()}
                        </span>
                        <div>
                          <strong>{r.reviewerName}</strong>
                          <span className="sp-stars">
                            {'★'.repeat(Math.round(r.rating))}
                            <span className="sp-stars-off">
                              {'★'.repeat(5 - Math.round(r.rating))}
                            </span>
                          </span>
                        </div>
                        <span className="sp-review-date">{r.createdAt}</span>
                      </div>
                      {r.comment && <p>{r.comment}</p>}
                    </article>
                  ))}
                </>
              )}
            </div>
          )}

          {activeTab === 'orders' && ordersPanel}
          </div>
        </div>
      </div>
    </div>
  );
}

// =========================================================
// STOREFRONT CATALOG & DATA
// =========================================================
const STORAGE_LISTINGS_KEY = 'solesyndicate_user_listings_v1';
const STORAGE_USERS_KEY = 'solesyndicate_users_v1';
const STORAGE_SESSION_KEY = 'solesyndicate_session_v1';
const STORAGE_REVIEWS_KEY = 'solesyndicate_seller_reviews_v1';
// Catalog (non-community) pairs start with this much stock; sales are tracked in this browser.
// How many sneakers the catalog shows at first, and how many more each "View more" adds.
const PRODUCTS_PAGE_SIZE = 15;

const DEFAULT_CATALOG_STOCK = 10;

// ---------- Sale banner: built from the real product list ----------
const SALE_MAX_PCT = 50; // the banner features shoes with up to this much off
const SALE_ROTATE_MS = 4500; // how often the banner changes to the next sale shoe
const SALE_MAX_SLIDES = 24;

// Percent off, from the old and new price (falls back to a "-20% OFF" tag).
function getDiscountPct(p) {
  const price = Number(p?.price);
  const was = Number(p?.originalPrice);
  if (was > price && price > 0) return Math.round((1 - price / was) * 100);
  const tag = /(\d+)\s*%/.exec(p?.discountTag || '');
  return tag ? Number(tag[1]) : 0;
}

// index 0 = main photo; the small card asks for index 1 (a second photo of the same shoe,
// when the listing has one) and otherwise reuses the main photo.
function getSaleImage(p, index = 0) {
  const photos = Array.isArray(p?.images) ? p.images.filter(Boolean) : [];
  return photos[index] || photos[0] || p?.image || '';
}
const STORAGE_SOLD_KEY = 'solesyndicate_catalog_sold_v1';
const MAX_LISTING_STOCK = 999;
// Saved ids can come back as numbers or strings (storage / cloud), so compare as text.
const hasFav = (list, id) => list.some((f) => String(f) === String(id));
const STORAGE_ACCOUNT_DATA_PREFIX = 'solesyndicate_account_data_';

function loadLocalAccountData(email) {
  if (!email) {
    return { favorites: [], cart: [], orders: [] };
  }
  try {
    const raw = localStorage.getItem(
      `${STORAGE_ACCOUNT_DATA_PREFIX}${email.trim().toLowerCase()}`
    );
    if (!raw) return { favorites: [], cart: [], orders: [] };
    const parsed = JSON.parse(raw);
    return {
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
      cart: Array.isArray(parsed.cart) ? parsed.cart : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : []
    };
  } catch {
    return { favorites: [], cart: [], orders: [] };
  }
}

function saveLocalAccountData(email, data) {
  if (!email) return;
  try {
    localStorage.setItem(
      `${STORAGE_ACCOUNT_DATA_PREFIX}${email.trim().toLowerCase()}`,
      JSON.stringify({
        favorites: data.favorites || [],
        cart: data.cart || [],
        orders: data.orders || []
      })
    );
  } catch {
    // Ignore storage quota warnings
  }
}

const FREE_SHIPPING_THRESHOLD = 8000;
const SHIPPING_FEE = 150;

const formatMoney = (amount) =>
  amount.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

// Peso amount for the Confirm Add to Bag dialog, e.g. ₱5,895.00
const formatBagPrice = (value) =>
  `₱${Number(value || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

const getOptionTypeName = (optionLabel = 'SELECT SIZE') => {
  const raw = optionLabel.replace(/^SELECT\s+/i, '').toLowerCase();
  return raw.charAt(0).toUpperCase() + raw.slice(1);
};

export default function App() {
  const [query, setQuery] = useState('');
  // Seller opened from the web address (/asd). Typing in the search box lets go of it.
  const [sellerSlugView, setSellerSlugView] = useState(
    () => sellerSlugFromPath() || null
  );
  const [listingsLoaded, setListingsLoaded] = useState(!isSupabaseConfigured);
  const [headerSearchOpen, setHeaderSearchOpen] = useState(false);
  const [sellerProfile, setSellerProfile] = useState(null);
  const [sellerProfileTab, setSellerProfileTab] = useState('products');
  // Sale banner: which sale shoe is showing; paused while the mouse is over it
  const [saleSlide, setSaleSlide] = useState(0);
  const [salePaused, setSalePaused] = useState(false);
  const saleCountRef = useRef(0);
  useEffect(() => {
    if (salePaused) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return undefined;
    }
    const timer = setInterval(() => {
      if (document.hidden) return;
      const total = saleCountRef.current;
      if (total > 1) setSaleSlide((i) => (i + 1) % total);
    }, SALE_ROTATE_MS);
    return () => clearInterval(timer);
  }, [salePaused]);
  const [soldCounts, setSoldCounts] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_SOLD_KEY) || '{}') || {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SOLD_KEY, JSON.stringify(soldCounts));
    } catch {
      // ignore storage quota warnings
    }
  }, [soldCounts]);
  const headerSearchInputRef = useRef(null);
  const [category, setCategory] = useState('All');
  const [genderFilter, setGenderFilter] = useState('All');
  const [wishlistOnly, setWishlistOnly] = useState(false);
  // Where the page was scrolled before the heart opened the Saved Wishlist.
  const scrollBeforeWishlistRef = useRef(null);
  const [sortBy, setSortBy] = useState('featured');
  const [showCart, setShowCart] = useState(false);
  const [checkoutProduct, setCheckoutProduct] = useState(null);
  // Items from the bag that are being checked out together.
  const [cartCheckoutItems, setCartCheckoutItems] = useState(null);
  const [cartReviewItems, setCartReviewItems] = useState([]);
  // After the review popup, open My Orders if the buyer tapped "View My Orders".
  // Which tab the Profile opens on (Orders live inside the Profile).
  const [accountHubTab, setAccountHubTab] = useState('profile');
  const [pendingBagItem, setPendingBagItem] = useState(null);
  const [bagToast, setBagToast] = useState('');
  const [activeNav, setActiveNav] = useState('Home');
  // Header look: 'light' over the photo, 'dark' on the second screen, 'solid' once scrolled past it
  const [navMode, setNavMode] = useState('light');

  // External Free Sneaker APIs (SneakerDB, DummyJSON, Platzi)
  const [externalCatalog, setExternalCatalog] = useState([]);

  // Gmail / Google OAuth 2.0 Authentication & Per-Account State
  const [registeredUsers, setRegisteredUsers] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_USERS_KEY) || '[]');
    } catch {
      return [];
    }
  });
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      return loadSavedSession();
    } catch {
      return null;
    }
  });

  // Per-account Bag, Saved Wishlist, and Order History
  const [cart, setCart] = useState(() => {
    try {
      const savedUser = loadSavedSession();
      return savedUser ? loadLocalAccountData(savedUser.email).cart : [];
    } catch {
      return [];
    }
  });
  const [favorites, setFavorites] = useState(() => {
    try {
      const savedUser = loadSavedSession();
      return savedUser ? loadLocalAccountData(savedUser.email).favorites : [];
    } catch {
      return [];
    }
  });
  const [orders, setOrders] = useState(() => {
    try {
      const savedUser = loadSavedSession();
      return savedUser ? loadLocalAccountData(savedUser.email).orders : [];
    } catch {
      return [];
    }
  });
  const [isAccountHydrated, setIsAccountHydrated] = useState(true);

  const [authModalMode, setAuthModalMode] = useState(null);
  useEffect(
    () =>
      subscribeToSupabaseAuth((_user, event) => {
        if (event === 'PASSWORD_RECOVERY') {
          setAuthModalMode('password-recovery');
        }
      }),
    []
  );
  const [showAccountHub, setShowAccountHub] = useState(false);
  // Sellers the buyer may (optionally) review after a purchase.
  const [purchaseReviewTargets, setPurchaseReviewTargets] = useState([]);

  // Community seller listings
  const [userListings, setUserListings] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_LISTINGS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isPublishing, setIsPublishing] = useState(false);

  // Seller reviews written by signed-in users (persisted locally).
  const [userReviews, setUserReviews] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_REVIEWS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_REVIEWS_KEY, JSON.stringify(userReviews));
    } catch {
      // Ignore storage quota warnings
    }
  }, [userReviews]);

  // Reviews saved in the database, so a seller sees them on their profile from any device.
  const [cloudReviews, setCloudReviews] = useState([]);
  const loadCloudReviews = useCallback(() => {
    if (!isSupabaseConfigured) return;
    fetchSellerReviewsFromSupabase()
      .then((rows) =>
        setCloudReviews(
          rows.map((row) => ({
            id: `cr-${row.id}`,
            sellerName: row.seller_name,
            sellerEmail: row.seller_email || '',
            reviewerName: row.reviewer_name,
            reviewerEmail: '',
            rating: row.rating,
            comment: row.comment || '',
            ...(row.shoe_title ? { shoeTitle: row.shoe_title } : {}),
            verifiedPurchase: Boolean(row.verified_purchase),
            createdAt: new Date(row.created_at).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric'
            })
          }))
        )
      )
      .catch(() => {
        /* reviews saved in this browser still show */
      });
  }, []);
  useEffect(() => {
    loadCloudReviews();
    const refresh = () => {
      if (document.visibilityState === 'visible') loadCloudReviews();
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [loadCloudReviews]);

  // Seed reviews + saved reviews, keyed by seller name (newest first).
  const sellerReviewsMap = useMemo(() => {
    const keyOf = (r) =>
      `${String(r.sellerName).trim().toLowerCase()}|${String(r.reviewerName)
        .trim()
        .toLowerCase()}`;
    const map = {};
    for (const [name, list] of Object.entries(INITIAL_SELLER_REVIEWS)) {
      map[name] = [...list];
    }
    // Database reviews: skip ones this browser already has, and older repeats.
    const localKeys = new Set(userReviews.map(keyOf));
    const seen = new Set();
    const cloudOnly = cloudReviews.filter((r) => {
      const k = keyOf(r);
      if (localKeys.has(k) || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    for (const r of [...cloudOnly].reverse()) {
      (map[r.sellerName] = map[r.sellerName] || []).unshift(r);
    }
    for (const r of userReviews) {
      (map[r.sellerName] = map[r.sellerName] || []).unshift(r);
    }
    return map;
  }, [userReviews, cloudReviews]);

  // Every review written by buyers, so a profile can find its own by account email.
  const allBuyerReviews = useMemo(() => {
    const keyOf = (r) =>
      `${String(r.sellerName).trim().toLowerCase()}|${String(r.reviewerName)
        .trim()
        .toLowerCase()}`;
    const localKeys = new Set(userReviews.map(keyOf));
    const seen = new Set();
    const cloudOnly = cloudReviews.filter((r) => {
      const k = keyOf(r);
      if (localKeys.has(k) || seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return [...userReviews, ...cloudOnly];
  }, [userReviews, cloudReviews]);

  // Real User-to-User Chat Drawer & Conversation Threads
  const [chatThreads, setChatThreads] = useState({});
  const [activeThreadKey, setActiveThreadKey] = useState(null);
  const [isChatDrawerOpen, setIsChatDrawerOpen] = useState(false);
  // 'list' = all conversations, 'chat' = one open conversation.
  const [chatView, setChatView] = useState('chat');
  const [chatFilter, setChatFilter] = useState('all');
  // When each conversation was last read here, to show unread badges.
  const [chatReadAt, setChatReadAt] = useState({});
  const [waitingSellerProduct, setWaitingSellerProduct] = useState(null);
  const [chatInput, setChatInput] = useState('');
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  // Shown inside the chat drawer when a message could not be sent.
  const [chatSendError, setChatSendError] = useState('');
  // Members who signed in with Google have no Supabase login yet; messaging asks once.
  const [needsChatAuth, setNeedsChatAuth] = useState(false);
  const [chatAuthPassword, setChatAuthPassword] = useState('');
  const [chatAuthBusy, setChatAuthBusy] = useState(false);
  const [chatUsePassword, setChatUsePassword] = useState(false);
  // Why the Supabase login behind Google sign-in did not work (shown in the chat).
  const [googleSupabaseIssue, setGoogleSupabaseIssue] = useState('');
  // Publishing needs the Supabase login too: shows a one-click Google confirmation in the form.
  const [needsSellAuth, setNeedsSellAuth] = useState(false);
  const [sellAuthBusy, setSellAuthBusy] = useState(false);
  const [sellAuthError, setSellAuthError] = useState('');
  const [chatAuthError, setChatAuthError] = useState('');
  const chatMessagesEndRef = useRef(null);

  // Sell / List a Product Modal & Form State
  const [showSellModal, setShowSellModal] = useState(false);
  // True only when a click began on the dark backdrop itself (not inside the form).
  const sellBackdropPressRef = useRef(false);
  const [pendingOpenSell, setPendingOpenSell] = useState(false);
  const [pendingChatProduct, setPendingChatProduct] = useState(null);
  const [listingToast, setListingToast] = useState('');

  const [shoeBrand, setShoeBrand] = useState('');
  const [shoeGender, setShoeGender] = useState(''); // 'Male' | 'Female'
  const [shoeName, setShoeName] = useState('');
  const [shoeCategory, setShoeCategory] = useState('Limited Edition');
  const [shoeCondition, setShoeCondition] = useState(
    'Brand New Deadstock • Original Box'
  );
  const [shoePrice, setShoePrice] = useState('');
  // Optional sale discount in % (1-90). Buyers see the discounted total.
  const [shoeDiscountPct, setShoeDiscountPct] = useState('');
  const [shoeSizes, setShoeSizes] = useState([]);
  const [sizeDraft, setSizeDraft] = useState('');
  const [sizeStockDraft, setSizeStockDraft] = useState('1');
  const [sizeError, setSizeError] = useState('');
  const [shoeDescription, setShoeDescription] = useState('');
  // Up to MAX_LISTING_PHOTOS photos: [{ id, file, preview, scan }]
  const [shoePhotos, setShoePhotos] = useState([]);
  const [qvImageIndex, setQvImageIndex] = useState(0);
  // Photo scans in progress on the sell form (so removing a photo or closing the form can stop them).
  const sellFormEpochRef = useRef(0);
  const scanAbortersRef = useRef(new Map());
  const pendingScanIdsRef = useRef(new Set());
  const qvScrollRef = useRef(null);
  const qvMouseDragRef = useRef(null);
  const qvIgnoreScrollUntilRef = useRef(0);
  const [qvDragging, setQvDragging] = useState(false);
  const [sellFormError, setSellFormError] = useState('');
  const [isScanningPhoto, setIsScanningPhoto] = useState(false);
  // The listing being edited in the sell form (null = creating a new one).
  const [editingListing, setEditingListing] = useState(null);

  useEffect(() => {
    let cancelled = false;
    loadAllExternalSneakers().then((items) => {
      if (!cancelled && items.length > 0) {
        setExternalCatalog(items);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Seller listings are already in pesos; seed + API catalog is converted.
  const allProducts = useMemo(
    () => [
      ...userListings,
      ...DEFAULT_PRODUCTS.map(toPesoProduct),
      ...externalCatalog.map(toPesoProduct)
    ],
    [userListings, externalCatalog]
  );

  // Every seller who has a pair on the site, by web address. Searching a seller's exact
  // name (or opening /their-name) shows only that seller's sneakers.
  const sellerDirectory = useMemo(() => {
    const map = new Map();
    allProducts.forEach((p) => {
      const key = sellerSlug(p.seller?.name);
      if (key && !map.has(key)) map.set(key, p.seller);
    });
    return map;
  }, [allProducts]);
  const searchedSellerSlug = sellerDirectory.has(sellerSlug(query))
    ? sellerSlug(query)
    : null;
  const activeSellerSlug = searchedSellerSlug || sellerSlugView;
  const activeSeller = activeSellerSlug
    ? sellerDirectory.get(activeSellerSlug) || null
    : null;

  // Best sellers must use the SAME peso-converted data as the catalog and
  // Quick View, otherwise card price and Quick View price disagree.
  const bestSellersPeso = useMemo(() => BEST_SELLERS.map(toPesoProduct), []);

  // Combined authenticity result for the selected photos.
  const photoAiScan = useMemo(() => {
    if (shoePhotos.length === 0) return null;
    if (shoePhotos.some((ph) => !ph.scan)) {
      // Photo scan errored out: never award the badge.
      return {
        verifiedAiBadge: false,
        scanFailed: true,
        reason: 'Photo scan failed. Try uploading again.',
        geminiResult: { reason: 'Photo scan failed. Try uploading again.' }
      };
    }
    const scans = shoePhotos.map((ph) => ph.scan);
    const flagged = scans.find((sc) => !sc.verifiedAiBadge);
    const base = flagged || scans[0];
    return { ...base, verifiedAiBadge: !flagged };
  }, [shoePhotos]);

  // Publishing is only allowed once every photo has been scanned and passed as a real photo.
  const photoPublishBlock = useMemo(() => {
    if (shoePhotos.length === 0) {
      return 'Add at least one real photo of the shoe.';
    }
    if (shoePhotos.some((ph) => !ph.scan)) {
      return 'A photo could not be scanned. Remove it and upload it again.';
    }
    const bad = shoePhotos.find((ph) => !ph.scan.verifiedAiBadge);
    if (bad) {
      return bad.scan.scanFailed
        ? 'A photo could not be verified. Remove it and upload a real photo.'
        : 'AI-generated photos are not allowed. Remove the flagged photo and upload a real photo of the shoe.';
    }
    return '';
  }, [shoePhotos]);

  const [heroSlides, setHeroSlides] = useState(() =>
    shuffleSlides(HERO_SHOE_SLIDES)
  );
  const [slideIndex, setSlideIndex] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const dragOffsetRef = useRef(0);
  const dragStartXRef = useRef(null);
  const heroStageRef = useRef(null);
  const dragFrameRef = useRef(0);
  const tiltFrameRef = useRef(0);

  const headerRef = useRef(null);
  const [headerHeight, setHeaderHeight] = useState(125);
  const [reviewOffset, setReviewOffset] = useState(0);

  // Website feedback: members send it from the footer and it shows in the reviews above.
  const [feedbackRows, setFeedbackRows] = useState([]);
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [feedbackText, setFeedbackText] = useState('');
  const [feedbackBusy, setFeedbackBusy] = useState(false);
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackError, setFeedbackError] = useState('');

  const [showSustainabilityModal, setShowSustainabilityModal] = useState(false);

  const [promoInput, setPromoInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState('');
  const [promoError, setPromoError] = useState('');

  const [quickViewProduct, setQuickViewProduct] = useState(null);
  const [selectedOption, setSelectedOption] = useState('');
  const [modalQty, setModalQty] = useState(1);

  const activeSlide = heroSlides[slideIndex] || heroSlides[0];
  const slideNumberLabel = String(slideIndex + 1).padStart(2, '0');

  // Keep the marketplace in step with the database: a listing deleted in Supabase
  // (or by its seller on another device) disappears here without a refresh.
  const knownListingIdsRef = useRef(new Set());
  const listingsSignatureRef = useRef('');

  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;

    let cancelled = false;
    // Performance lab (Part 9): skip a fetch while one is already running, so the
    // realtime event, focus and visibilitychange cannot stack duplicate requests.
    let inFlight = false;

    const loadAllListings = () => {
      if (inFlight) return;
      inFlight = true;
      fetchListingsFromSupabase()
        .then((rows) => {
          if (cancelled) return;

          const liveIds = new Set(rows.map((row) => row.id));
          const goneIds = [...knownListingIdsRef.current].filter(
            (id) => !liveIds.has(id)
          );
          knownListingIdsRef.current = liveIds;

          // Only re-render when something really changed.
          const signature = JSON.stringify(rows);
          if (signature !== listingsSignatureRef.current) {
            listingsSignatureRef.current = signature;
            setUserListings(rows);
          }

          setListingsLoaded(true);

          // Clean up everything that still pointed at a deleted listing.
          if (goneIds.length > 0) {
            setFavorites((prev) => prev.filter((id) => !goneIds.includes(id)));
            setCart((prev) => prev.filter((item) => !goneIds.includes(item.id)));
            setQuickViewProduct((prev) =>
              prev && goneIds.includes(prev.id) ? null : prev
            );
          }
        })
        .catch((err) => {
          console.error('Supabase fetch error:', err.message);
          setListingsLoaded(true);
        })
        .finally(() => {
          inFlight = false;
        });
    };

    loadAllListings();
    const unsubscribe = subscribeToListings(loadAllListings);

    // Backup in case live updates are off. Realtime already pushes changes, so the
    // backup poll runs every 30 s (was 8 s) and only while the tab is visible.
    // Also reload whenever the tab comes back into view.
    const LISTINGS_POLL_MS = 30000;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') loadAllListings();
    }, LISTINGS_POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadAllListings();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', loadAllListings);

    return () => {
      cancelled = true;
      unsubscribe();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', loadAllListings);
    };
  }, []);

  useEffect(() => {
    if (!currentUser?.email) {
      setChatThreads({});
      setActiveThreadKey(null);
      setIsChatDrawerOpen(false);
      return;
    }

    if (!isSupabaseConfigured) return;

    let cancelled = false;
    const syncMessages = () => {
      fetchUserMessagesFromSupabase(currentUser.email)
        .then((rows) => {
          if (cancelled) return;
          const grouped = groupMessageRowsIntoThreads(rows);
          setChatThreads((prev) => {
            const merged = { ...grouped };
            Object.keys(prev).forEach((k) => {
              if (!merged[k] && prev[k]?.messages?.length === 0) {
                merged[k] = prev[k];
              }
            });
            return merged;
          });
        })
        .catch((err) => {
          console.error('Messages fetch error:', err.message);
        });
    };

    syncMessages();
    const unsubscribe = subscribeToUserMessages(currentUser.email, syncMessages);
    const pollInterval = setInterval(syncMessages, 4000);

    return () => {
      cancelled = true;
      unsubscribe();
      clearInterval(pollInterval);
    };
  }, [currentUser?.email]);

  useEffect(() => {
    if (!currentUser?.email || !isAccountHydrated) return;

    const stateSnapshot = { favorites, cart, orders };
    saveLocalAccountData(currentUser.email, stateSnapshot);

    if (isSupabaseConfigured) {
      saveUserAccountToSupabase(currentUser, stateSnapshot);
    }
  }, [currentUser, favorites, cart, orders, isAccountHydrated]);

  useEffect(() => {
    if (!currentUser?.email || !isSupabaseConfigured) return;
    let cancelled = false;

    fetchUserAccountFromSupabase(currentUser.email).then((cloudRow) => {
      if (cancelled || !cloudRow) return;
      const localData = loadLocalAccountData(currentUser.email);
      const nextFavs =
        Array.isArray(cloudRow.favorites) && cloudRow.favorites.length > 0
          ? cloudRow.favorites
          : localData.favorites;
      const nextCart =
        Array.isArray(cloudRow.cart) && cloudRow.cart.length > 0
          ? cloudRow.cart
          : localData.cart;
      const nextOrders =
        Array.isArray(cloudRow.orders) && cloudRow.orders.length > 0
          ? cloudRow.orders
          : localData.orders;

      setFavorites(nextFavs);
      setCart(nextCart);
      setOrders(nextOrders);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const resetSellForm = () => {
    console.info('[SoleSyndicate] sell form reset (build 173)');
    // Stop every scan that is still running and ignore anything that comes back late.
    sellFormEpochRef.current += 1;
    scanAbortersRef.current.forEach((controller) => controller.abort());
    scanAbortersRef.current.clear();
    pendingScanIdsRef.current.clear();
    setIsScanningPhoto(false);

    setShoeName('');
    setShoeBrand('');
    setShoeGender('');
    setShoeCategory('Limited Edition');
    setShoeCondition('Brand New Deadstock • Original Box');
    setShoePrice('');
    setShoeDiscountPct('');
    setShoeSizes([]);
    setSizeDraft('');
    setSizeStockDraft('1');
    setSizeError('');
    setShoeDescription('');
    setShoePhotos([]);
    setSellFormError('');
  };

  // Safety net: however the sell modal gets closed (publish, cancel, sign-out, login
  // redirect...), the form and any running photo scan are cleared.
  const sellModalWasOpenRef = useRef(false);
  useEffect(() => {
    if (sellModalWasOpenRef.current && !showSellModal) {
      resetSellForm();
    }
    sellModalWasOpenRef.current = showSellModal;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showSellModal]);

  const openSellPortal = () => {
    if (!currentUser) {
      setPendingOpenSell(true);
      setAuthModalMode('login');
      return;
    }
    // Never show leftovers from a listing that was being edited.
    if (editingListing) {
      setEditingListing(null);
      resetSellForm();
    }
    setShowSellModal(true);
  };

  // Closing the form (✕, Cancel, Esc or clicking outside) clears everything typed in it.
  const closeSellModal = () => {
    setNeedsSellAuth(false);
    setSellAuthError('');
    setShowSellModal(false);
    setEditingListing(null);
    resetSellForm();
  };

  // Seller edits one of their own listings: open the sell form filled in.
  const openEditListing = (product) => {
    if (!isListingOwner(product, currentUser)) {
      setListingToast('Only the seller who listed this sneaker can edit it.');
      setTimeout(() => setListingToast(''), 4000);
      return;
    }

    const specGender = (product.specs || [])
      .map((line) => /^Gender:\s*(Male|Female)/i.exec(line)?.[1])
      .find(Boolean);
    const gender =
      product.gender ||
      (specGender
        ? specGender.charAt(0).toUpperCase() + specGender.slice(1).toLowerCase()
        : '');
    const discountMatch = /(\d+)\s*%/.exec(product.discountTag || '');
    const wasVerified =
      product.badge === 'VERIFIED AI' || product.isAiVerified === true;
    const savedPhotos = (
      Array.isArray(product.images) && product.images.length > 0
        ? product.images
        : [product.image]
    )
      .filter(Boolean)
      .slice(0, MAX_LISTING_PHOTOS);

    setShoeBrand(product.brand || '');
    setShoeGender(gender);
    setShoeName(product.name || '');
    setShoeCategory(
      COLLECTION_NAMES.includes(product.category)
        ? product.category
        : 'Limited Edition'
    );
    setShoeCondition(product.subtitle || '');
    setShoePrice(String(product.originalPrice || product.price || ''));
    setShoeDiscountPct(discountMatch ? discountMatch[1] : '');
    {
      // Older listings only had one total stock: give every size that stock to start with.
      const total = Number.isFinite(Number(product.stock)) ? Number(product.stock) : 1;
      setShoeSizes(
        (Array.isArray(product.options) ? product.options : []).map((label) => ({
          label,
          stock: Math.max(
            0,
            Math.floor(Number(product.optionStocks?.[label] ?? total))
          )
        }))
      );
    }
    setShoeDescription(product.description || '');
    setShoePhotos(
      savedPhotos.map((url, i) => ({
        id: `saved-${product.id}-${i}`,
        file: null, // already uploaded
        preview: url,
        scan: {
          verifiedAiBadge: wasVerified,
          reason: wasVerified
            ? 'These photos were already verified. Any new photo you add is scanned again.'
            : 'These photos were listed without the Verified AI badge. Replace them with real photos to earn it.'
        }
      }))
    );
    setSellFormError('');
    setQuickViewProduct(null);
    setEditingListing(product);
    setShowSellModal(true);
  };

  const startConversationForProduct = (product, loggedInUser = currentUser) => {
    if (!product || !loggedInUser?.email) return;

    const myEmail = loggedInUser.email.trim().toLowerCase();
    const seller = getProductSeller(product);
    const sellerEmail = (
      product.ownerEmail || 'concierge@solesyndicate.com'
    )
      .trim()
      .toLowerCase();

    setQuickViewProduct(null);
    setShowCart(false);
    setChatInput('');
    setChatView('chat');

    if (myEmail === sellerEmail) {
      const matchingBuyerThreads = Object.values(chatThreads).filter(
        (t) => t.listingId === String(product.id)
      );

      if (matchingBuyerThreads.length > 0) {
        const latestThread =
          matchingBuyerThreads[matchingBuyerThreads.length - 1];
        setWaitingSellerProduct(null);
        setActiveThreadKey(latestThread.threadKey);
        setIsChatDrawerOpen(true);
      } else {
        setActiveThreadKey(null);
        setWaitingSellerProduct(product);
        setIsChatDrawerOpen(true);
      }
      return;
    }

    const key = buildThreadKey(product.id, myEmail);
    setWaitingSellerProduct(null);

    // If I already have a chat with this same person (any listing, any role),
    // go back to it instead of opening a new empty one.
    const existingChat = findExistingThreadWithPerson(
      chatThreads,
      myEmail,
      sellerEmail
    );
    if (existingChat) {
      setActiveThreadKey(existingChat.threadKey);
      setIsChatDrawerOpen(true);
      return;
    }

    setChatThreads((prev) => {
      if (prev[key]) return prev;
      return {
        ...prev,
        [key]: {
          threadKey: key,
          listingId: String(product.id),
          listingName: product.name,
          listingImage: product.image,
          listingPrice: product.price,
          sellerEmail,
          sellerName: seller.name,
          sellerUserId: product.ownerId || null,
          buyerEmail: myEmail,
          buyerName: loggedInUser.name || myEmail.split('@')[0],
          buyerUserId: loggedInUser.id || null,
          messages: []
        }
      };
    });

    setActiveThreadKey(key);
    setIsChatDrawerOpen(true);
  };

  const openChatWithSeller = (product) => {
    const targetProduct = product || allProducts[0];
    if (!targetProduct) return;

    if (!currentUser) {
      setPendingChatProduct(targetProduct);
      setAuthModalMode('login');
      return;
    }

    startConversationForProduct(targetProduct, currentUser);
  };

  const openMessagesInbox = () => {
    if (!currentUser) {
      setAuthModalMode('login');
      return;
    }

    const threads = Object.values(chatThreads);
    setChatView('list');
    setChatFilter('all');
    if (threads.length > 0) {
      const latest = threads[threads.length - 1];
      setWaitingSellerProduct(null);
      setActiveThreadKey(latest.threadKey);
      setIsChatDrawerOpen(true);
    } else {
      setActiveThreadKey(null);
      setWaitingSellerProduct(null);
      setIsChatDrawerOpen(true);
    }
  };

  const handleCompleteAuth = async (userObj, isNewRegistration) => {
    setIsAccountHydrated(false);
    const cleanEmail = userObj.email.trim().toLowerCase();
    const normalizedUser = { ...userObj, email: cleanEmail };

    setRegisteredUsers((prev) => {
      const filtered = prev.filter(
        (u) => u.email.toLowerCase() !== cleanEmail
      );
      const next = [normalizedUser, ...filtered];
      try {
        localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });

    setAppliedPromo('');
    setPromoInput('');
    setPromoError('');
    setWishlistOnly(false);
    setCategory('All');
    setQuery('');
    setChatThreads({});
    setActiveThreadKey(null);
    setIsChatDrawerOpen(false);
    setWaitingSellerProduct(null);

    if (isNewRegistration) {
      const freshState = { favorites: [], cart: [], orders: [] };
      setFavorites([]);
      setCart([]);
      setOrders([]);
      saveLocalAccountData(cleanEmail, freshState);

      if (isSupabaseConfigured) {
        await saveUserAccountToSupabase(normalizedUser, freshState);
      }
    } else {
      let restored = loadLocalAccountData(cleanEmail);

      if (userObj.savedState) {
        restored = {
          favorites: userObj.savedState.favorites || restored.favorites,
          cart: userObj.savedState.cart || restored.cart,
          orders: userObj.savedState.orders || restored.orders
        };
      } else if (isSupabaseConfigured) {
        const cloudRow = await fetchUserAccountFromSupabase(cleanEmail);
        if (cloudRow) {
          restored = {
            favorites: Array.isArray(cloudRow.favorites)
              ? cloudRow.favorites
              : restored.favorites,
            cart: Array.isArray(cloudRow.cart) ? cloudRow.cart : restored.cart,
            orders: Array.isArray(cloudRow.orders)
              ? cloudRow.orders
              : restored.orders
          };
        }
      }

      setFavorites(restored.favorites);
      setCart(restored.cart);
      setOrders(restored.orders);
      saveLocalAccountData(cleanEmail, restored);
    }

    setCurrentUser(normalizedUser);
    try {
      localStorage.setItem(
        STORAGE_SESSION_KEY,
        JSON.stringify(normalizedUser)
      );
    } catch {
      // Ignore storage errors
    }
    setIsAccountHydrated(true);
    setAuthModalMode(null);

    // Admin account goes straight to the analytics dashboard. The Supabase
    // session is already stored, so /admin opens without asking to sign in again.
    if (!isNewRegistration && cleanEmail === ADMIN_EMAIL) {
      window.location.assign('/admin');
      return;
    }

    if (pendingOpenSell) {
      setPendingOpenSell(false);
      setShowSellModal(true);
    } else if (pendingChatProduct) {
      const targetProd = pendingChatProduct;
      setPendingChatProduct(null);
      startConversationForProduct(targetProd, normalizedUser);
    }

    setListingToast(
      isNewRegistration
        ? `New account created for ${normalizedUser.name}! Starting fresh.`
        : `You're logged in as ${normalizedUser.name}. Your saved items, bag, and messages are restored.`
    );
    setTimeout(() => setListingToast(''), 5500);
  };

  const handleUpdateUserProfile = async (updatedUser) => {
    setCurrentUser(updatedUser);
    try {
      localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(updatedUser));
    } catch {
      // Ignore storage errors
    }
    setRegisteredUsers((prev) => {
      const next = prev.map((u) =>
        u.email.toLowerCase() === updatedUser.email.toLowerCase()
          ? updatedUser
          : u
      );
      try {
        localStorage.setItem(STORAGE_USERS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });

    if (isSupabaseConfigured) {
      await saveUserAccountToSupabase(updatedUser, {
        favorites,
        cart,
        orders
      });
    }
  };

  const handleSignOut = async () => {
    if (currentUser?.email) {
      const snapshot = { favorites, cart, orders };
      saveLocalAccountData(currentUser.email, snapshot);
      if (isSupabaseConfigured) {
        await saveUserAccountToSupabase(currentUser, snapshot);
      }
    }

    if (currentUser?.accessToken) {
      signOutGoogleSession(currentUser.accessToken);
    }
    if (isSupabaseConfigured) {
      await signOutOfSupabase();
    }

    setIsAccountHydrated(false);
    setCurrentUser(null);
    setFavorites([]);
    setCart([]);
    setOrders([]);
    setChatThreads({});
    setActiveThreadKey(null);
    setIsChatDrawerOpen(false);
    setWaitingSellerProduct(null);
    setAppliedPromo('');
    setPromoInput('');
    setPromoError('');
    setWishlistOnly(false);
    setCategory('All');
    setQuery('');
    setShowAccountHub(false);
    setShowSellModal(false);
    setShowCart(false);
    try {
      localStorage.removeItem(STORAGE_SESSION_KEY);
    } catch {
      // Ignore storage errors
    }

    setIsAccountHydrated(true);
    setListingToast('Saved your progress and signed out.');
    setTimeout(() => setListingToast(''), 4000);
  };

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LISTINGS_KEY, JSON.stringify(userListings));
    } catch {
      // Ignore storage quota warnings
    }
  }, [userListings]);

  useEffect(() => {
    if (isChatDrawerOpen && chatMessagesEndRef.current) {
      chatMessagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isChatDrawerOpen, activeThreadKey, chatThreads]);

  // Unread badges: remember when each conversation was last read on this device.
  const chatReadStoreKey = `solesyndicate_chat_read:${(currentUser?.email || '')
    .trim()
    .toLowerCase()}`;
  useEffect(() => {
    if (!currentUser?.email) {
      setChatReadAt({});
      return;
    }
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(chatReadStoreKey) || '{}') || {};
    } catch {
      saved = {};
    }
    // First time on this device: what is already here counts as read.
    if (!saved.__start) saved.__start = new Date().toISOString();
    setChatReadAt(saved);
    try {
      localStorage.setItem(chatReadStoreKey, JSON.stringify(saved));
    } catch {
      /* storage blocked: badges just reset next visit */
    }
  }, [chatReadStoreKey]);

  useEffect(() => {
    if (!isChatDrawerOpen || chatView !== 'chat' || !activeThreadKey) return;
    const msgs = chatThreads[activeThreadKey]?.messages || [];
    const newest = msgs.reduce(
      (latest, m) => (m.createdAt && m.createdAt > latest ? m.createdAt : latest),
      ''
    );
    if (!newest) return;
    setChatReadAt((prev) => {
      if (prev[activeThreadKey] && prev[activeThreadKey] >= newest) return prev;
      const next = { ...prev, [activeThreadKey]: newest };
      try {
        localStorage.setItem(chatReadStoreKey, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, [isChatDrawerOpen, chatView, activeThreadKey, chatThreads, chatReadStoreKey]);

  useEffect(() => {
    const measureHeader = () => {
      if (headerRef.current) {
        setHeaderHeight(headerRef.current.offsetHeight);
      }
    };
    measureHeader();
    window.addEventListener('resize', measureHeader);
    return () => window.removeEventListener('resize', measureHeader);
  }, []);

  useEffect(() => {
    const targets = Array.from(document.querySelectorAll('[data-scroll-up]'));
    if (!targets.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.08,
        rootMargin: '0px 0px -24px 0px'
      }
    );

    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [
    category,
    genderFilter,
    wishlistOnly,
    sortBy,
    query,
    userListings,
    externalCatalog
  ]);

  const prevSlide = () => {
    setSlideIndex((i) => (i - 1 + heroSlides.length) % heroSlides.length);
  };

  const nextSlide = () => {
    setSlideIndex((i) => (i + 1) % heroSlides.length);
  };

  const handleRandomizeHero = () => {
    setHeroSlides((prev) => shuffleSlides(prev));
    setSlideIndex(0);
  };

  const handleHeroPointerDown = (e) => {
    if (
      e.target.closest('button') ||
      e.target.closest('.card') ||
      e.target.closest('.hero-sale-floating-card')
    ) {
      return;
    }
    dragStartXRef.current = e.clientX;
    setIsDragging(true);
  };

  const handleHeroPointerMove = (e) => {
    if (!isDragging || dragStartXRef.current === null) return;
    dragOffsetRef.current = e.clientX - dragStartXRef.current;
    if (dragFrameRef.current) return;
    dragFrameRef.current = requestAnimationFrame(() => {
      dragFrameRef.current = 0;
      if (heroStageRef.current) {
        heroStageRef.current.style.transform = `translate3d(${
          dragOffsetRef.current * 0.45
        }px, 0, 0)`;
      }
    });
  };

  const handleHeroPointerEnd = () => {
    if (!isDragging) return;
    const offset = dragOffsetRef.current;
    if (offset <= -50) {
      nextSlide();
    } else if (offset >= 50) {
      prevSlide();
    }
    cancelAnimationFrame(dragFrameRef.current);
    dragFrameRef.current = 0;
    dragOffsetRef.current = 0;
    dragStartXRef.current = null;
    if (heroStageRef.current) heroStageRef.current.style.transform = '';
    setIsDragging(false);
  };

  const handle3DCardMouseMove = (e) => {
    const card = e.currentTarget;
    const { clientX, clientY } = e;
    if (tiltFrameRef.current) return;
    tiltFrameRef.current = requestAnimationFrame(() => {
      tiltFrameRef.current = 0;
      const rect = card.getBoundingClientRect();
      const x = (clientX - rect.left) / rect.width - 0.5;
      const y = (clientY - rect.top) / rect.height - 0.5;
      card.style.transform = `rotateX(${-y * 16}deg) rotateY(${x * 20}deg)`;
    });
  };

  const handle3DCardMouseLeave = (e) => {
    cancelAnimationFrame(tiltFrameRef.current);
    tiltFrameRef.current = 0;
    e.currentTarget.style.transform = '';
  };

  const openQuickView = (product) => {
    setQuickViewProduct(product);
    setQvImageIndex(0);
    setSelectedOption(firstAvailableOption(product));
    setModalQty(1);
  };

  const closeQuickView = () => {
    setQuickViewProduct(null);
  };

  // Open a seller's public profile (products, reviews, about).
  const openSellerProfile = (seller, tab = 'products') => {
    if (!seller?.name) return;
    setQuickViewProduct(null);
    setSellerProfileTab(tab);
    setSellerProfile(seller);
  };

  const sendChatMessage = async (rawText) => {
    const trimmed = rawText.trim();
    if (!trimmed || !activeThreadKey || !currentUser || isSendingMessage) return;

    const currentThread = chatThreads[activeThreadKey];
    if (!currentThread) return;

    const myEmail = currentUser.email.trim().toLowerCase();
    const myName = currentUser.name || myEmail.split('@')[0];

    setIsSendingMessage(true);
    setChatSendError('');
    setChatInput('');

    try {
      const savedRow = await sendMessageInSupabase({
        listing_id: currentThread.listingId,
        listing_name: currentThread.listingName,
        listing_image: currentThread.listingImage,
        listing_price: currentThread.listingPrice,
        seller_email: currentThread.sellerEmail,
        seller_name: currentThread.sellerName,
        buyer_email: currentThread.buyerEmail,
        buyer_name: currentThread.buyerName,
        sender_email: myEmail,
        sender_name: myName,
        buyer_user_id: currentThread.buyerUserId,
        seller_user_id: currentThread.sellerUserId,
        message_text: trimmed
      });

      const newMsgObj = {
        id: savedRow.id,
        senderEmail: myEmail,
        senderName: myName,
        text: trimmed,
        time: formatMessageTimestamp(savedRow.created_at),
        createdAt: savedRow.created_at
      };

      setChatThreads((prev) => {
        const existing = prev[activeThreadKey] || currentThread;
        const alreadyPresent = existing.messages.some(
          (m) => m.id === newMsgObj.id
        );
        return {
          ...prev,
          [activeThreadKey]: {
            ...existing,
            messages: alreadyPresent
              ? existing.messages
              : [...existing.messages, newMsgObj]
          }
        };
      });
      return true;
    } catch (err) {
      // Show the problem inside the chat and give the text back so it can be retried.
      if (err.code === 'NO_SESSION') {
        setNeedsChatAuth(true);
        setChatAuthError('');
      } else {
        setChatSendError(
          err.message || 'Unable to send message. Please try again.'
        );
      }
      setChatInput((current) => (current ? current : trimmed));
      return false;
    } finally {
      setIsSendingMessage(false);
    }
  };

  // Accept / cancel a purchase from inside the chat. The answer is posted as a
  // chat message so both the buyer and the seller see it.
  const respondToOrder = async (decision, orderNo = '') => {
    if (!currentUser || isSendingMessage) return;
    const myName =
      currentUser.name || currentUser.email.trim().toLowerCase().split('@')[0];
    const draft = chatInput;
    const orderText = orderNo ? ` Order ${orderNo}.` : '';
    const text =
      decision === 'accept'
        ? `${ORDER_ACCEPTED_PREFIX} by ${myName}.${orderText} Your pair will be prepared.`
        : `${ORDER_CANCELLED_PREFIX} by ${myName}.${orderText}`;
    const sent = await sendChatMessage(text);
    if (draft) setChatInput(draft); // keep anything already typed
    // A declined order is closed and its pairs go back into stock.
    if (sent && decision === 'cancel') await closeDeclinedOrder(orderNo);
  };

  // The seller declined an order from the chat: close it in the order list and
  // return the pairs to the product's stock.
  const closeDeclinedOrder = async (orderNo) => {
    if (!orderNo) return;
    const thread = chatThreads[activeThreadKey];
    const purchase = (thread?.messages || []).find(
      (m) => isPurchaseMessage(m.text) && extractOrderNumber(m.text) === orderNo
    );
    const parsed = purchase ? String(purchase.text).match(PURCHASE_TEXT_RE) : null;
    let order = {
      order_number: orderNo,
      listing_id: thread?.listingId,
      quantity: parsed ? Number(parsed[2]) : 1,
      shoe_size: parsed && parsed[3] ? parsed[3] : ''
    };
    try {
      const list = await fetchOrders({ role: 'SELLER', userId: currentUser?.id });
      const hit = list.find((o) => o.order_number === orderNo);
      if (hit) {
        order = hit;
        try {
          await transitionOrder({
            orderId: hit.id,
            nextStatus: 'CANCELLED',
            actorRole: 'SELLER',
            note: 'Seller declined the order'
          });
        } catch (err) {
          console.warn('Order list not updated:', err.message);
        }
      }
    } catch (err) {
      console.warn('Could not look up the declined order:', err.message);
    }
    try {
      await returnStockForCancelledOrder(order);
    } catch (err) {
      console.warn('Could not return the stock:', err.message);
    }
  };

  // Seller Center: tell the buyer in the chat that an accepted order was
  // delivered / not delivered.
  const postOrderDelivery = async (chatOrder, result) => {
    if (!currentUser || !chatOrder?.threadKey) return;
    const thread = chatThreads[chatOrder.threadKey];
    if (!thread) throw new Error('Could not find this order\'s chat.');
    const myEmail = currentUser.email.trim().toLowerCase();
    const myName = currentUser.name || myEmail.split('@')[0];
    const prefix = {
      accepted: ORDER_ACCEPTED_PREFIX,
      delivered: ORDER_DELIVERED_PREFIX,
      notdelivered: ORDER_NOT_DELIVERED_PREFIX,
      received: ORDER_RECEIVED_PREFIX,
      notreceived: ORDER_NOT_RECEIVED_PREFIX,
      cancelled: ORDER_CANCELLED_PREFIX
    }[result];
    const text = `${prefix} by ${myName}. Order ${chatOrder.order_number}.`;
    const savedRow = await sendMessageInSupabase({
      listing_id: thread.listingId,
      listing_name: thread.listingName,
      listing_image: thread.listingImage,
      listing_price: thread.listingPrice,
      seller_email: thread.sellerEmail,
      seller_name: thread.sellerName,
      buyer_email: thread.buyerEmail,
      buyer_name: thread.buyerName,
      sender_email: myEmail,
      sender_name: myName,
      buyer_user_id: thread.buyerUserId,
      seller_user_id: thread.sellerUserId,
      message_text: text
    });
    const msgObj = {
      id: savedRow.id,
      senderEmail: myEmail,
      senderName: myName,
      text,
      time: formatMessageTimestamp(savedRow.created_at),
      createdAt: savedRow.created_at
    };
    setChatThreads((prev) => {
      const existing = prev[chatOrder.threadKey] || thread;
      if (existing.messages.some((m) => m.id === msgObj.id)) return prev;
      return {
        ...prev,
        [chatOrder.threadKey]: {
          ...existing,
          messages: [...existing.messages, msgObj]
        }
      };
    });
  };

  // My Orders: the buyer answers "Did you receive this order?" in the chat so
  // the seller sees it too.
  const postOrderReceipt = async (order, result) => {
    // Find the chat this order was made in (the purchase message carries the order number).
    let threadKey = '';
    Object.values(chatThreads).forEach((thread) => {
      if (
        !threadKey &&
        (thread.messages || []).some(
          (m) =>
            isPurchaseMessage(m.text) &&
            extractOrderNumber(m.text) === order.order_number
        )
      ) {
        threadKey = thread.threadKey;
      }
    });
    if (!threadKey) throw new Error("Could not find this order's chat.");
    await postOrderDelivery({ threadKey, order_number: order.order_number }, result);
    if (result === 'received') {
      // Offer the optional seller review (it opens on top of the Profile).
      const title = order.item_snapshot?.title || 'your order';
      const product = allProducts.find(
        (x) => String(x.id) === String(order.listing_id)
      );
      const targets = product
        ? getPurchaseReviewTargets([{ ...product, name: title }], currentUser)
        : [
            {
              sellerName: order.seller_name || 'Seller',
              sellerEmail: '',
              location: '',
              shoes: [title]
            }
          ];
      if (targets.length > 0) setPurchaseReviewTargets(targets);
    }
  };

  // A buyer cancelled an order: the pairs go back into the product's stock.
  const returnStockForCancelledOrder = async (order) => {
    const orderKey = String(order.order_number || order.id || '');
    if (!orderKey) return;

    // Never give the same order's stock back twice on this device.
    const STORE_KEY = 'solesyndicate_stock_restored_orders';
    let done = [];
    try {
      done = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
    } catch {
      done = [];
    }
    if (done.includes(orderKey)) return;
    const markDone = () => {
      try {
        localStorage.setItem(
          STORE_KEY,
          JSON.stringify([...done, orderKey].slice(-500))
        );
      } catch {
        /* storage can be full or blocked; the database still guards against a repeat */
      }
    };

    const qty = Math.max(1, Math.floor(Number(order.quantity) || 1));
    const option = order.shoe_size || '';
    const listingId = String(order.listing_id || '');
    const live = allProducts.find((x) => String(x.id) === listingId);

    // Community listing: the database adds the pairs back for everyone. Only change the
    // screen once the database really did it, so the number never "comes back" wrongly.
    if (isSupabaseConfigured && (!live || live.isUserListing)) {
      try {
        const restored = await restoreListingStockInSupabase(order.order_number);
        markDone();
        // false = the database already gave this order's pairs back (or the listing is gone).
        if (!restored) return;
      } catch (err) {
        if (err.message === 'RESTORE_STOCK_NOT_SET_UP') {
          setListingToast(
            'Order cancelled, but the stock was not put back. Run supabase/migrations/202612100001_restore_stock.sql in the Supabase SQL Editor.'
          );
        } else {
          console.warn('Could not restore stock in the database:', err.message);
          setListingToast(`Order cancelled, but the stock was not put back: ${err.message}`);
        }
        setTimeout(() => setListingToast(''), 9000);
        return;
      }
    } else {
      markDone();
    }

    // Show the new stock on screen right away.
    if (live && live.isUserListing) {
      setUserListings((prev) =>
        prev.map((item) => {
          if (String(item.id) !== listingId) return item;
          const optionStocks = item.optionStocks ? { ...item.optionStocks } : null;
          if (optionStocks && option in optionStocks) {
            optionStocks[option] = (Number(optionStocks[option]) || 0) + qty;
          }
          return {
            ...item,
            stock: (Number(item.stock) || 0) + qty,
            ...(optionStocks ? { optionStocks } : {})
          };
        })
      );
    } else if (live) {
      setSoldCounts((prev) => ({
        ...prev,
        [live.id]: Math.max(0, (prev[live.id] || 0) - qty)
      }));
    }
  };

  // One-time step: give this member a Supabase login, then send the waiting message.
  const handleEnableMessaging = async (e) => {
    e.preventDefault();
    if (!currentUser || !chatAuthPassword || chatAuthBusy) return;
    setChatAuthBusy(true);
    setChatAuthError('');
    try {
      await ensureSupabaseSession({
        email: currentUser.email,
        password: chatAuthPassword,
        name: currentUser.name,
        location: currentUser.location,
        role: currentUser.role
      });
      setChatAuthPassword('');
      setNeedsChatAuth(false);
      setChatSendError('');
      await sendChatMessage(chatInput);
    } catch (err) {
      setChatAuthError(err.message || 'Could not turn on messaging.');
    } finally {
      setChatAuthBusy(false);
    }
  };

  // Google members: one click on Google's button turns messaging on, no password.
  const handleEnableMessagingWithGoogle = async (idToken, rawNonce) => {
    if (!currentUser || chatAuthBusy) return;
    setChatAuthBusy(true);
    setChatAuthError('');
    try {
      await signInToSupabaseWithGoogleIdToken(
        idToken,
        rawNonce,
        currentUser.email
      );
      setNeedsChatAuth(false);
      setChatUsePassword(false);
      setChatSendError('');
      await sendChatMessage(chatInput);
    } catch (err) {
      setChatAuthError(err.message || 'Could not turn on messaging.');
    } finally {
      setChatAuthBusy(false);
    }
  };

  // After checkout, drop a "<buyer> purchased <shoe>" message into the
  // seller's chat thread for every item, so the seller sees it in Messages.
  const postPurchaseMessages = async (purchasedItems, buyer, placedOrders = []) => {
    if (!buyer?.email || !Array.isArray(purchasedItems)) return;

    const myEmail = buyer.email.trim().toLowerCase();
    const myName = buyer.name || myEmail.split('@')[0];

    // Local copy so several items from the same seller land in one chat.
    const localThreads = { ...chatThreads };

    for (const [itemIndex, item] of purchasedItems.entries()) {
      const seller = getProductSeller(item);
      const sellerEmail = (item.ownerEmail || 'concierge@solesyndicate.com')
        .trim()
        .toLowerCase();
      if (sellerEmail === myEmail) continue; // don't message yourself

      const sizeText = item.selectedOption ? `, ${item.selectedOption}` : '';
      const text = `🛍️ ${myName} purchased ${item.name} (${item.qty} pair${
        item.qty > 1 ? 's' : ''
      }${sizeText}) for ${formatPeso(item.price * item.qty)}.${
        placedOrders[itemIndex]?.order_number
          ? ` Order ${placedOrders[itemIndex].order_number}.`
          : ''
      }`;

      // Use the chat I already have with this seller, if any.
      const existingChat = findExistingThreadWithPerson(
        localThreads,
        myEmail,
        sellerEmail
      );
      const baseThread = existingChat
        ? {
            threadKey: existingChat.threadKey,
            listingId: existingChat.listingId,
            listingName: existingChat.listingName,
            listingImage: existingChat.listingImage,
            listingPrice: existingChat.listingPrice,
            sellerEmail: existingChat.sellerEmail,
            sellerName: existingChat.sellerName,
            sellerUserId: existingChat.sellerUserId,
            buyerEmail: existingChat.buyerEmail,
            buyerName: existingChat.buyerName,
            buyerUserId: existingChat.buyerUserId
          }
        : {
            threadKey: buildThreadKey(item.id, myEmail),
            listingId: String(item.id),
            listingName: item.name,
            listingImage: item.image,
            listingPrice: item.price,
            sellerEmail,
            sellerName: seller.name,
            sellerUserId: item.ownerId || null,
            buyerEmail: myEmail,
            buyerName: myName,
            buyerUserId: buyer.id || null
          };
      const key = baseThread.threadKey;
      if (!localThreads[key]) localThreads[key] = { ...baseThread, messages: [] };

      try {
        const savedRow = await sendMessageInSupabase({
          listing_id: baseThread.listingId,
          listing_name: baseThread.listingName,
          listing_image: baseThread.listingImage,
          listing_price: baseThread.listingPrice,
          seller_email: baseThread.sellerEmail,
          seller_name: baseThread.sellerName,
          buyer_email: baseThread.buyerEmail,
          buyer_name: baseThread.buyerName,
          sender_email: myEmail,
          sender_name: myName,
          buyer_user_id: baseThread.buyerUserId,
          seller_user_id: baseThread.sellerUserId,
          message_text: text
        });

        const msgObj = {
          id: savedRow.id,
          senderEmail: myEmail,
          senderName: myName,
          text,
          time: formatMessageTimestamp(savedRow.created_at),
          createdAt: savedRow.created_at
        };

        localThreads[key] = {
          ...localThreads[key],
          messages: [...(localThreads[key].messages || []), msgObj]
        };

        setChatThreads((prev) => {
          const existing = prev[key] || { ...baseThread, messages: [] };
          if (existing.messages.some((m) => m.id === msgObj.id)) return prev;
          return {
            ...prev,
            [key]: { ...existing, messages: [...existing.messages, msgObj] }
          };
        });
      } catch (err) {
        console.warn('Could not notify seller about purchase:', err);
      }
    }
  };

  const deleteChatThread = async (threadKeyToRemove) => {
    const target = chatThreads[threadKeyToRemove];
    if (!target) return;

    try {
      if (isSupabaseConfigured) {
        await deleteConversationInSupabase(
          target.listingId,
          target.buyerEmail
        );
      }

      const updated = { ...chatThreads };
      delete updated[threadKeyToRemove];
      setChatThreads(updated);

      if (activeThreadKey === threadKeyToRemove) {
        const remaining = Object.values(updated);
        if (remaining.length > 0) {
          setActiveThreadKey(remaining[remaining.length - 1].threadKey);
        } else {
          setActiveThreadKey(null);
          setIsChatDrawerOpen(false);
        }
      }
    } catch (err) {
      setListingToast(err.message || 'Failed to delete conversation.');
      setTimeout(() => setListingToast(''), 4000);
    }
  };

  // Scroll gate: logged out = the page stays on the hero screen only,
  // logged in = the whole page scrolls.
  useEffect(() => {
    const root = document.documentElement;
    if (currentUser) {
      root.removeAttribute('data-gated');
      return;
    }
    root.setAttribute('data-gated', '');
    window.scrollTo(0, 0);
    return () => root.removeAttribute('data-gated');
  }, [currentUser]);

  useEffect(() => {
    if (
      !quickViewProduct &&
      !showCart &&
      !showSustainabilityModal &&
      !showSellModal &&
      !isChatDrawerOpen &&
      !authModalMode &&
      !showAccountHub &&
      !sellerProfile
    ) {
      return;
    }
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (authModalMode) {
          setAuthModalMode(null);
          setPendingOpenSell(false);
          setPendingChatProduct(null);
        } else if (sellerProfile) setSellerProfile(null);
        else if (showAccountHub) setShowAccountHub(false);
        else if (isChatDrawerOpen) setIsChatDrawerOpen(false);
        else if (showSellModal) closeSellModal();
        else if (quickViewProduct) closeQuickView();
        else if (showCart) setShowCart(false);
        else if (showSustainabilityModal) setShowSustainabilityModal(false);
      }
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    quickViewProduct,
    showCart,
    showSustainabilityModal,
    showSellModal,
    isChatDrawerOpen,
    authModalMode,
    showAccountHub,
    sellerProfile,
    editingListing
  ]);

  // Left / right arrow keys flip through the photos in the listing view.
  useEffect(() => {
    if (!quickViewProduct || showSellModal || isChatDrawerOpen) return undefined;
    const total = Array.isArray(quickViewProduct.images)
      ? Math.min(quickViewProduct.images.length, MAX_LISTING_PHOTOS)
      : 1;
    if (total < 2) return undefined;
    const onKeyDown = (e) => {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return;
      if (e.key === 'ArrowRight') setQvImageIndex((i) => (i + 1) % total);
      if (e.key === 'ArrowLeft') setQvImageIndex((i) => (i - 1 + total) % total);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quickViewProduct, showSellModal, isChatDrawerOpen]);

  // Arrows, dots and the keyboard change qvImageIndex; slide the strip to match.
  useEffect(() => {
    const strip = qvScrollRef.current;
    if (!strip || !quickViewProduct) return;
    if (qvActiveIndex(strip) !== qvImageIndex) {
      qvIgnoreScrollUntilRef.current = Date.now() + 700;
      qvScrollToPhoto(strip, qvImageIndex);
    }
  }, [qvImageIndex, quickViewProduct]);

  // Load the website feedback that shows in the reviews section.
  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;
    let cancelled = false;
    fetchSiteFeedbackFromSupabase()
      .then((rows) => {
        if (!cancelled) setFeedbackRows(rows);
      })
      .catch(() => {
        /* the seller testimonials still show */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // One login, not two: a member who is already signed in with Google but has no Supabase
  // login yet (signed in before this existed) gets it linked automatically. Google confirms
  // them in the background; if the browser will not do that silently, the one-click Google
  // box in the form / chat is still there as a backup.
  const silentLinkTriedRef = useRef('');
  useEffect(() => {
    if (!isSupabaseConfigured) return undefined;
    if (!currentUser?.email || currentUser.authProvider !== 'google') return undefined;
    const email = currentUser.email.trim().toLowerCase();
    if (silentLinkTriedRef.current === email) return undefined;
    silentLinkTriedRef.current = email;

    let cancelled = false;
    (async () => {
      try {
        if (await getSupabaseSessionUser()) return; // already one login
        await loadGoogleIdentityScript();
        const gid = window.google?.accounts?.id;
        if (cancelled || !gid) return;
        const nonce = await makeGoogleNonce();
        gid.initialize({
          client_id: GOOGLE_CLIENT_ID,
          nonce: nonce.hashed,
          auto_select: true,
          cancel_on_tap_outside: false,
          use_fedcm_for_prompt: true,
          callback: async (response) => {
            try {
              await signInToSupabaseWithGoogleIdToken(
                response.credential,
                nonce.raw,
                email
              );
              setGoogleSupabaseIssue('');
              setNeedsChatAuth(false);
              setNeedsSellAuth(false);
            } catch (err) {
              setGoogleSupabaseIssue(err.message || '');
            }
          }
        });
        gid.prompt();
      } catch {
        // Nothing to do: the backup box handles it.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.email, currentUser?.authProvider]);

  const categoryCounts = useMemo(() => {
    const byGender = allProducts.filter((p) => matchesGender(p, genderFilter));
    const counts = { All: byGender.length };
    CATEGORIES.slice(1).forEach((cat) => {
      counts[cat] = byGender.filter((p) => isInCollection(p, cat)).length;
    });
    return counts;
  }, [allProducts, genderFilter]);

  const shown = useMemo(() => {
    const filtered = allProducts.filter((p) => {
      const matchesCategory = category === 'All' || isInCollection(p, category);
      const matchesWishlist = !wishlistOnly || hasFav(favorites, p.id);
      const matchesGenderFilter = matchesGender(p, genderFilter);
      const q = query.trim().toLowerCase();
      // A seller view keeps only that seller's pairs.
      if (
        activeSellerSlug &&
        sellerSlug(p.seller?.name) !== activeSellerSlug
      ) {
        return false;
      }
      const matchesQuery =
        !q ||
        sellerSlug(q) === searchedSellerSlug ||
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        (p.seller?.name && p.seller.name.toLowerCase().includes(q)) ||
        (p.seller?.location && p.seller.location.toLowerCase().includes(q));
      return (
        matchesCategory &&
        matchesGenderFilter &&
        matchesWishlist &&
        matchesQuery
      );
    });

    const sorted = [...filtered];
    if (sortBy === 'price-asc') {
      sorted.sort((a, b) => a.price - b.price);
    } else if (sortBy === 'price-desc') {
      sorted.sort((a, b) => b.price - a.price);
    } else if (sortBy === 'rating') {
      sorted.sort((a, b) => b.rating - a.rating || b.reviews - a.reviews);
    } else if (sortBy === 'reviews') {
      sorted.sort((a, b) => b.reviews - a.reviews);
    }

    // Sold-out pairs always go to the bottom (the order inside each group stays the same).
    const isSoldOut = (p) => {
      if (p.isUserListing) {
        const n = Number(p.stock);
        return Number.isFinite(n) ? n <= 0 : false;
      }
      return DEFAULT_CATALOG_STOCK - (soldCounts[p.id] || 0) <= 0;
    };
    return [
      ...sorted.filter((p) => !isSoldOut(p)),
      ...sorted.filter((p) => isSoldOut(p))
    ];
  }, [
    allProducts,
    category,
    genderFilter,
    wishlistOnly,
    favorites,
    query,
    sortBy,
    soldCounts,
    activeSellerSlug,
    searchedSellerSlug
  ]);

  // Show the first 15 sneakers, then 15 more each time "View more" is pressed.
  // It starts over at 15 whenever the search, filters or sorting change.
  const [visibleCount, setVisibleCount] = useState(PRODUCTS_PAGE_SIZE);
  useEffect(() => {
    setVisibleCount(PRODUCTS_PAGE_SIZE);
  }, [category, genderFilter, wishlistOnly, query, sortBy, activeSellerSlug]);
  const visibleProducts = shown.slice(0, visibleCount);
  const hiddenCount = Math.max(0, shown.length - visibleProducts.length);

  const toggleFavorite = (id) => {
    setFavorites((prev) =>
      hasFav(prev, id)
        ? prev.filter((x) => String(x) !== String(id))
        : [...prev, id]
    );
  };

  // Chat-style size box: type a size and its stock, press Enter (or send) and it is saved.
  const addTypedSize = () => {
    if (!sizeDraft.trim()) return;
    const result = addSizeEntry(shoeSizes, sizeDraft, sizeStockDraft);
    if (result.error) {
      setSizeError(result.error);
      return;
    }
    setShoeSizes(result.entries);
    setSizeDraft('');
    setSizeStockDraft('1');
    setSizeError('');
  };

  const removeShoeSize = (label) => {
    setShoeSizes((prev) => prev.filter((entry) => entry.label !== label));
  };

  // Leave the seller view (and the search that opened it) and show everything again.
  const resetSellerView = () => {
    setSellerSlugView(null);
    setQuery('');
  };

  const resetFilters = () => {
    setCategory('All');
    setGenderFilter('All');
    setWishlistOnly(false);
    setSortBy('featured');
    setQuery('');
    setSellerSlugView(null);
  };

  // Keep the web address in step with the seller on screen: /asd while only asd's
  // sneakers show, back to / when the view is cleared.
  useEffect(() => {
    const want = activeSellerSlug ? `/${activeSellerSlug}` : '/';
    if (window.location.pathname !== want) {
      window.history.replaceState(
        null,
        '',
        want + window.location.search + window.location.hash
      );
    }
  }, [activeSellerSlug]);

  // Opened straight from /asd: once the intro has finished loading, go to the sneakers.
  useEffect(() => {
    if (!sellerSlugView) return undefined;
    let tries = 0;
    let after;
    const timer = setInterval(() => {
      tries += 1;
      const locked = document.documentElement.hasAttribute('data-locked');
      if (locked && tries < 100) return;
      clearInterval(timer);
      after = setTimeout(() => scrollToSection('catalog-storefront'), 600);
    }, 150);
    return () => {
      clearInterval(timer);
      clearTimeout(after);
    };
    // only for the address the page was opened with
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scrollToSection = (sectionId, filterCat = null) => {
    if (filterCat) {
      setCategory(filterCat);
      setWishlistOnly(false);
    }
    if (sectionId === 'top-hero') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(sectionId);
    if (el) {
      const y =
        el.getBoundingClientRect().top + window.scrollY - headerHeight + 2;
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    }
  };

  const handleShoePhotoUpload = async (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = '';
    if (picked.length === 0) return;

    setSellFormError('');
    const slotsLeft = MAX_LISTING_PHOTOS - shoePhotos.length;
    if (slotsLeft <= 0) {
      setSellFormError(`You can upload up to ${MAX_LISTING_PHOTOS} photos only.`);
      return;
    }
    if (picked.length > slotsLeft) {
      setSellFormError(
        `Limit is ${MAX_LISTING_PHOTOS} photos. Only the first ${slotsLeft} selected photo${
          slotsLeft === 1 ? ' was' : 's were'
        } added.`
      );
    }

    const accepted = picked
      .filter((f) => f.type.startsWith('image/'))
      .slice(0, slotsLeft);

    const epoch = sellFormEpochRef.current;
    const updateScanningFlag = () =>
      setIsScanningPhoto(pendingScanIdsRef.current.size > 0);

    const added = [];
    for (const file of accepted) {
      let preview;
      try {
        preview = await compressImageFile(file, 800, 0.84);
      } catch {
        setSellFormError('One of the photos could not be read. Try another photo.');
        continue;
      }
      // The form was closed or reset while the photo was loading: stop here.
      if (epoch !== sellFormEpochRef.current) return;

      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      pendingScanIdsRef.current.add(id);
      scanAbortersRef.current.set(id, new AbortController());
      updateScanningFlag();
      setShoePhotos((prev) =>
        prev.length >= MAX_LISTING_PHOTOS
          ? prev
          : [...prev, { id, file, preview, scan: null }]
      );
      added.push({ id, preview });
    }

    // Scan every new photo at the same time (each scan has its own time limit).
    try {
      await Promise.all(
      added.map(async ({ id, preview }) => {
        const controller = scanAbortersRef.current.get(id);
        let scan = null;
        try {
          scan = await verifyListingPhotoAuthenticity(preview, {
            signal: controller?.signal
          });
        } catch {
          scan = null;
        }
        // The photo was removed, or the form was closed: drop the result.
        if (
          epoch !== sellFormEpochRef.current ||
          !pendingScanIdsRef.current.has(id)
        ) {
          return;
        }
        pendingScanIdsRef.current.delete(id);
        scanAbortersRef.current.delete(id);
        updateScanningFlag();
        setShoePhotos((prev) =>
          prev.map((ph) => (ph.id === id ? { ...ph, scan } : ph))
        );
      })
    );
    } finally {
      // Only touch the flag if this form is still the same one (not closed/reset).
      if (epoch === sellFormEpochRef.current) updateScanningFlag();
    }
  };

  const removeShoePhoto = (id) => {
    // Removing a photo cancels its scan.
    scanAbortersRef.current.get(id)?.abort();
    scanAbortersRef.current.delete(id);
    pendingScanIdsRef.current.delete(id);
    setIsScanningPhoto(pendingScanIdsRef.current.size > 0);
    setShoePhotos((prev) => prev.filter((ph) => ph.id !== id));
    setSellFormError('');
  };

  // One review per reviewer per seller (writing again updates it).
  const handleSubmitReview = ({
    sellerName,
    sellerEmail = '',
    rating,
    comment,
    shoeTitle,
    verifiedPurchase = false
  }) => {
    if (!currentUser) return { ok: false, error: 'Please sign in to review.' };
    const email = currentUser.email.trim().toLowerCase();
    const reviewerName = currentUser.name || email.split('@')[0];
    if (reviewerName.trim().toLowerCase() === String(sellerName).trim().toLowerCase()) {
      return { ok: false, error: "You can't review yourself." };
    }
    const stars = Math.min(5, Math.max(1, Math.round(Number(rating))));
    const text = String(comment || '').trim();
    if (!text && !verifiedPurchase) {
      return { ok: false, error: 'Please write a short comment.' };
    }

    setUserReviews((prev) => [
      {
        id: `ur-${Date.now()}`,
        sellerName,
        sellerEmail: String(sellerEmail || '').trim().toLowerCase(),
        reviewerName,
        reviewerEmail: email,
        rating: stars,
        comment: text.slice(0, 400),
        ...(shoeTitle ? { shoeTitle } : {}),
        verifiedPurchase,
        createdAt: new Date().toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric'
        })
      },
      ...prev.filter(
        (r) => !(r.reviewerEmail === email && r.sellerName === sellerName)
      )
    ]);

    // Save it to the seller's profile in the database (shows for everyone).
    if (isSupabaseConfigured) {
      saveSellerReviewToSupabase({
        sellerName,
        sellerEmail,
        reviewerName,
        reviewerEmail: email,
        rating: stars,
        comment: text.slice(0, 400),
        shoeTitle,
        verifiedPurchase
      })
        .then(() => {
          loadCloudReviews();
        })
        .catch((err) => {
          const msg = String(err?.message || '');
          const notSetUp = /seller_reviews|submit_seller_review|schema cache|does not exist|could not find/i.test(msg);
          setBagToast(
            notSetUp
              ? "Review saved on this device only. Run supabase/migrations/202612100001_seller_reviews.sql in the Supabase SQL Editor so the seller can see it."
              : `Review saved on this device only: ${msg}`
          );
          setTimeout(() => setBagToast(''), 9000);
        });
    }
    return { ok: true };
  };

  const handleDeleteReview = (reviewId) => {
    if (!currentUser) return;
    const email = currentUser.email.trim().toLowerCase();
    const target = userReviews.find(
      (r) => r.id === reviewId && r.reviewerEmail === email
    );
    setUserReviews((prev) =>
      prev.filter((r) => !(r.id === reviewId && r.reviewerEmail === email))
    );
    if (target && isSupabaseConfigured) {
      deleteSellerReviewFromSupabase(email, target.sellerName)
        .then(loadCloudReviews)
        .catch((err) => console.warn('Could not remove the review:', err.message));
    }
  };

  const handlePublishListing = async (e) => {
    e.preventDefault();
    setSellFormError('');

    if (!currentUser) {
      setShowSellModal(false);
      setPendingOpenSell(true);
      setAuthModalMode('login');
      return;
    }

    const cleanShoeName = shoeName.trim();
    const numericPrice = Number(shoePrice);
    // Sale discount is optional: blank = regular price.
    const rawSalePct = shoeDiscountPct === '' ? 0 : Number(shoeDiscountPct);

    const finalBrand = shoeBrand.trim().toUpperCase();

    if (!finalBrand) {
      setSellFormError('Please specify the sneaker brand.');
      return;
    }
    if (!shoeGender) {
      setSellFormError('Please choose Male or Female.');
      return;
    }
    if (!cleanShoeName) {
      setSellFormError('Please enter the sneaker model name.');
      return;
    }
    if (!numericPrice || numericPrice <= 0) {
      setSellFormError('Please enter a valid selling price.');
      return;
    }
    if (
      shoeDiscountPct !== '' &&
      (!Number.isFinite(rawSalePct) || rawSalePct < 1 || rawSalePct > 90)
    ) {
      setSellFormError('Sale discount must be between 1% and 90% (or leave it blank).');
      return;
    }
    // Anything still typed in the size box counts too.
    const sized = addSizeEntry(shoeSizes, sizeDraft, sizeStockDraft);
    if (sized.error) {
      setSellFormError(sized.error);
      return;
    }
    const finalSizes = sized.entries;
    if (finalSizes.length === 0) {
      setSellFormError('Please add at least one size with its stock.');
      return;
    }
    const stockCount = finalSizes.reduce((sum, entry) => sum + entry.stock, 0);

    // Saving to Supabase needs a Supabase login: ask for it before uploading anything.
    if (isSupabaseConfigured && !(await getSupabaseSessionUser())) {
      setNeedsSellAuth(true);
      return;
    }

    if (isScanningPhoto) {
      setSellFormError('Please wait for the photo scan to finish.');
      return;
    }
    if (photoPublishBlock) {
      setSellFormError(photoPublishBlock);
      return;
    }

    setIsPublishing(true);

    try {
      let finalImages = shoePhotos
        .slice(0, MAX_LISTING_PHOTOS)
        .map((ph) => ph.preview);

      const hasVerifiedAiBadge = photoAiScan
        ? photoAiScan.verifiedAiBadge
        : false;

      if (
        (isSupabaseConfigured || isCloudinaryUploadReady) &&
        shoePhotos.length > 0
      ) {
        const uploaded = [];
        let cloudinaryProblem = '';
        for (const ph of shoePhotos.slice(0, MAX_LISTING_PHOTOS)) {
          // Photos that are already saved with the listing have no new file to upload.
          let publicUrl = null;
          if (ph.file) {
            // 1) Cloudinary (the main home for product photos)
            if (isCloudinaryUploadReady) {
              try {
                publicUrl = await uploadProductImageToCloudinary(
                  ph.file.size <= CLOUDINARY_MAX_UPLOAD_BYTES
                    ? ph.file
                    : ph.preview
                );
              } catch (err) {
                cloudinaryProblem = err?.message || 'unknown error';
                console.error(
                  'Cloudinary upload failed, using Supabase storage instead:',
                  err
                );
              }
            }
            // 2) Backup: Supabase storage, so publishing never gets stuck
            if (!publicUrl && isSupabaseConfigured) {
              publicUrl = await uploadSneakerImageToSupabase(ph.file);
            }
          }
          uploaded.push(publicUrl || ph.preview);
        }
        finalImages = uploaded;
        if (cloudinaryProblem) {
          // Publishing still works (backup storage), but say why nothing reached Cloudinary.
          setListingToast(
            `Photo saved to backup storage, not Cloudinary: ${cloudinaryProblem}`
          );
          setTimeout(() => setListingToast(''), 9000);
        }
      }

      if (finalImages.length === 0) finalImages = [DEFAULT_SHOE_PREVIEW];
      const finalImage = finalImages[0];

      const sellerName = currentUser.name || currentUser.email.split('@')[0];
      const sellerLocation = currentUser.location || 'Verified Seller';

      const profileObj = {
        name: sellerName,
        location: sellerLocation,
        avatar: currentUser.avatar || '',
        bio:
          currentUser.bio ||
          'Verified SoleSyndicate community seller • Fast dispatch'
      };

      const salePct = rawSalePct >= 1 ? Math.round(rawSalePct) : 0;
      const salePrice = salePct
        ? Math.max(1, Math.round(numericPrice * (1 - salePct / 100)))
        : numericPrice;

      const draftProduct = {
        id: editingListing ? editingListing.id : Date.now(),
        isUserListing: true,
        isAiVerified: hasVerifiedAiBadge,
        ownerEmail: currentUser.email.trim().toLowerCase(),
        brand: finalBrand,
        name: cleanShoeName.toUpperCase(),
        subtitle: shoeCondition.trim() || 'Community Verified Listing',
        description:
          shoeDescription.trim() ||
          `Listed by ${sellerName} in ${sellerLocation}. Inspected and ready for local meetup or tracked shipping.`,
        gender: shoeGender,
        specs: [
          `Gender: ${shoeGender}`,
          `Condition: ${shoeCondition.trim() || 'Excellent / Deadstock'}`
        ],
        optionLabel: 'SELECT SIZE',
        options: finalSizes.map((entry) => entry.label),
        optionStocks: Object.fromEntries(
          finalSizes.map((entry) => [entry.label, entry.stock])
        ),
        price: salePrice,
        originalPrice: salePct ? numericPrice : undefined,
        discountTag: salePct ? `-${salePct}% OFF` : undefined,
        badge: 'SELLER LISTING',
        stock: stockCount,
        rating: 0,
        reviews: 0,
        category: shoeCategory,
        image: finalImage,
        images: finalImages,
        seller: {
          ...profileObj,
          listedAt:
            editingListing?.seller?.listedAt ||
            new Date().toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              year: 'numeric'
            })
        }
      };

      // ---- editing an existing listing: update it in place ----
      if (editingListing) {
        const updated = isSupabaseConfigured
          ? await updateListingInSupabase(draftProduct)
          : draftProduct;
        const merged = {
          ...updated,
          ownerId: updated.ownerId || editingListing.ownerId || null,
          ownerEmail: updated.ownerEmail || editingListing.ownerEmail,
          isAiVerified: hasVerifiedAiBadge
        };

        setUserListings((prev) =>
          prev.map((item) => (item.id === merged.id ? merged : item))
        );
        setEditingListing(null);
        resetSellForm();
        setShowSellModal(false);
        openQuickView(merged);
        setListingToast(`Saved your changes to "${merged.name}".`);
        setTimeout(() => setListingToast(''), 4500);
        return;
      }

      const savedProduct = isSupabaseConfigured
        ? await createListingInSupabase(draftProduct)
        : draftProduct;

      setUserListings((prev) => [savedProduct, ...prev]);

      // Clear the whole form (sizes, stock, photos, scan state, category...).
      setEditingListing(null);
      resetSellForm();
      setShowSellModal(false);

      resetFilters();
      scrollToSection('catalog-storefront', 'All');
      setListingToast(`Listed "${savedProduct.name}"!`);
      setTimeout(() => setListingToast(''), 5500);
    } catch (err) {
      if (err.code === 'NO_SESSION') {
        setNeedsSellAuth(true);
      } else {
        setSellFormError(err.message || 'Failed to publish listing to Supabase.');
      }
    } finally {
      setIsPublishing(false);
    }
  };

  // Google members: one click on Google's button, then the listing publishes by itself.
  const handleSellGoogleAuth = async (idToken, rawNonce) => {
    if (!currentUser || sellAuthBusy) return;
    setSellAuthBusy(true);
    setSellAuthError('');
    try {
      await signInToSupabaseWithGoogleIdToken(idToken, rawNonce, currentUser.email);
      setNeedsSellAuth(false);
      setGoogleSupabaseIssue('');
      await handlePublishListing({ preventDefault() {} });
    } catch (err) {
      setSellAuthError(err.message || 'Could not confirm your Google account.');
    } finally {
      setSellAuthBusy(false);
    }
  };

  const handleDeleteUserListing = async (productId) => {
    const targetListing = userListings.find((item) => item.id === productId);
    if (!targetListing) return;

    if (!isListingOwner(targetListing, currentUser)) {
      setListingToast('Only the seller who listed this sneaker can delete it.');
      setTimeout(() => setListingToast(''), 4000);
      return;
    }

    try {
      if (isSupabaseConfigured) {
        await deleteListingFromSupabase(productId, currentUser.email);
      }

      setUserListings((prev) => prev.filter((item) => item.id !== productId));
      setFavorites((prev) => prev.filter((id) => id !== productId));
      if (quickViewProduct?.id === productId) {
        closeQuickView();
      }
      setListingToast(`Removed "${targetListing.name}" from the marketplace.`);
      setTimeout(() => setListingToast(''), 4000);
    } catch (err) {
      setListingToast(err.message || 'Unable to delete listing.');
      setTimeout(() => setListingToast(''), 4500);
    }
  };

  // Close the checkout sheet. (No review pop-up after an order; reviews are
  // still available from Order History > "Review seller".)
  const closeCheckoutSheet = () => {
    setCartReviewItems([]);
    setCheckoutProduct(null);
    setCartCheckoutItems(null);
  };

  // ---------- Stock: every pair has a limit; sellers set it, sales use it up ----------
  const stockOf = (p, option) => {
    const live = allProducts.find((x) => x.id === p.id) || p;
    if (live.isUserListing) {
      const perSize = live.optionStocks;
      if (
        option &&
        perSize &&
        Object.prototype.hasOwnProperty.call(perSize, option)
      ) {
        const left = Number(perSize[option]);
        return Number.isFinite(left) ? Math.max(0, Math.floor(left)) : 0;
      }
      const n = Number(live.stock);
      return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 1;
    }
    return Math.max(0, DEFAULT_CATALOG_STOCK - (soldCounts[live.id] || 0));
  };
  const inBagCount = (p, option) =>
    cart.reduce(
      (sum, x) =>
        x.id === p.id && (!option || x.selectedOption === option)
          ? sum + x.qty
          : sum,
      0
    );
  const roomToAdd = (p, option) =>
    Math.max(0, stockOf(p, option) - inBagCount(p, option));
  // First size that still has stock (so "Add to Bag" never picks a sold-out size).
  const firstAvailableOption = (p) =>
    (p.options || []).find((opt) => stockOf(p, opt) > 0) ||
    p.options?.[0] ||
    '';

  const OWN_LISTING_MSG = "You can't buy your own listing.";
  const isOwnListing = (p) => isListingOwner(p, currentUser);

  const add = (p, qty = 1, optionArg) => {
    if (isOwnListing(p)) {
      setListingToast(OWN_LISTING_MSG);
      setTimeout(() => setListingToast(''), 3500);
      return;
    }
    const option = optionArg ?? firstAvailableOption(p);
    const stock = stockOf(p, option);
    const room = roomToAdd(p, option);
    if (stock <= 0) {
      setListingToast(
        `${option ? `Size ${option} of ` : ''}"${p.name}" is sold out.`
      );
      setTimeout(() => setListingToast(''), 3500);
      return;
    }
    if (room <= 0) {
      setListingToast(
        `Your bag already has all ${stock} available "${p.name}"${
          option ? ` in ${option}` : ''
        }.`
      );
      setTimeout(() => setListingToast(''), 3500);
      return;
    }
    const addQty = Math.min(qty, room);
    const cartKey = `${p.id}-${option}`;
    setCart((old) => {
      const item = old.find((x) => x.cartKey === cartKey);
      return item
        ? old.map((x) =>
            x.cartKey === cartKey ? { ...x, qty: x.qty + addQty } : x
          )
        : [...old, { ...p, cartKey, selectedOption: option, qty: addQty }];
    });
    return true;
  };

  const handleRequestAddToBag = (
    shoe,
    selectedSize = null,
    quantity = 1,
    { closeQuickViewOnConfirm = false, closeChatOnConfirm = false } = {}
  ) => {
    setPendingBagItem({
      ...shoe,
      selectedSize:
        selectedSize ||
        shoe.selectedSize ||
        shoe.size ||
        firstAvailableOption(shoe) ||
        'US 9',
      pendingQuantity: quantity,
      closeQuickViewOnConfirm,
      closeChatOnConfirm
    });
  };

  const handleConfirmAddToBag = () => {
    if (!pendingBagItem) return;

    const {
      pendingQuantity,
      closeQuickViewOnConfirm,
      closeChatOnConfirm,
      ...shoe
    } = pendingBagItem;
    // Grab the photo and the bag icon now, before the confirm window closes.
    const flyImg = document.querySelector('.bag-confirm-img');
    const flyBag = document.querySelector('.bag-pill-btn');
    const added = add(shoe, pendingQuantity, shoe.selectedSize);
    if (added) flyToBag(flyImg, flyBag);
    setPendingBagItem(null);
    if (!added) return;

    if (closeQuickViewOnConfirm) closeQuickView();
    if (closeChatOnConfirm) setIsChatDrawerOpen(false);

  };

  const updateCartQty = (cartKey, delta) => {
    const target = cart.find((item) => item.cartKey === cartKey);
    if (target && delta > 0 && roomToAdd(target, target.selectedOption) <= 0) {
      setListingToast(
        `Only ${stockOf(target, target.selectedOption)} in stock for "${target.name}".`
      );
      setTimeout(() => setListingToast(''), 3500);
      return;
    }
    setCart((old) =>
      old
        .map((item) =>
          item.cartKey === cartKey ? { ...item, qty: item.qty + delta } : item
        )
        .filter((item) => item.qty > 0)
    );
  };

  // Rating stars come from the SELLER's real reviews (0 until buyers review them).
  const renderSellerRating = (product) => {
    const seller = getProductSeller(product);
    const summary = getSellerRatingSummary(seller, sellerReviewsMap);
    const count = summary.count;
    const value = count > 0 ? Number(summary.rating) : 0;
    return (
      <button
        type="button"
        className="rating rating-link"
        title={`See reviews on ${seller.name}'s profile`}
        onClick={(e) => {
          e.stopPropagation();
          openSellerProfile(seller, 'reviews');
        }}
      >
        <span className="stars" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={n <= Math.round(value) ? 'on' : 'off'}>
              ★
            </span>
          ))}
        </span>
        <strong>{value.toFixed(1)}</strong>
        <span className="reviews">
          ({count} seller {count === 1 ? 'review' : 'reviews'})
        </span>
      </button>
    );
  };

  // Charge stock when an order is placed. Throws if someone bought the last pair first.
  const commitStockForOrder = async (items) => {
    const wanted = {};
    items.forEach((it) => {
      const option = it.selectedOption || '';
      const key = `${it.id}||${option}`;
      wanted[key] = {
        product: it,
        option,
        qty: (wanted[key]?.qty || 0) + it.qty
      };
    });
    const entries = Object.values(wanted);

    for (const { product, option, qty } of entries) {
      const have = stockOf(product, option);
      if (qty > have) {
        throw new Error(
          have <= 0
            ? `"${product.name}"${option ? ` in ${option}` : ''} just sold out.`
            : `Only ${have} of "${product.name}"${
                option ? ` in ${option}` : ''
              } left. Lower the quantity in your bag.`
        );
      }
    }
    // Several sizes of one pair together can not be more than the pair's total stock.
    const perProduct = {};
    entries.forEach(({ product, qty }) => {
      perProduct[product.id] = {
        product,
        qty: (perProduct[product.id]?.qty || 0) + qty
      };
    });
    for (const { product, qty } of Object.values(perProduct)) {
      if (qty > stockOf(product)) {
        throw new Error(
          `Only ${stockOf(product)} of "${product.name}" left. Lower the quantity in your bag.`
        );
      }
    }

    const communityItems = entries.filter(({ product }) => {
      const live = allProducts.find((x) => x.id === product.id) || product;
      return live.isUserListing;
    });
    if (isSupabaseConfigured && communityItems.length > 0) {
      await purchaseListingStockInSupabase(
        communityItems.map(({ product, option, qty }) => ({
          id: product.id,
          qty,
          option
        }))
      );
    }

    setUserListings((prev) =>
      prev.map((item) => {
        const hits = entries.filter(({ product }) => product.id === item.id);
        if (hits.length === 0) return item;
        let stock = Number(item.stock) || 0;
        const optionStocks = item.optionStocks ? { ...item.optionStocks } : null;
        hits.forEach(({ option, qty }) => {
          stock = Math.max(0, stock - qty);
          if (optionStocks && option in optionStocks) {
            optionStocks[option] = Math.max(0, optionStocks[option] - qty);
          }
        });
        return { ...item, stock, ...(optionStocks ? { optionStocks } : {}) };
      })
    );
    setSoldCounts((prev) => {
      const next = { ...prev };
      entries.forEach(({ product, qty }) => {
        const live = allProducts.find((x) => x.id === product.id) || product;
        if (!live.isUserListing) next[product.id] = (next[product.id] || 0) + qty;
      });
      return next;
    });
  };

  const removeFromCart = (cartKey) => {
    setCart((old) => old.filter((item) => item.cartKey !== cartKey));
  };

  const totalItems = cart.reduce((sum, x) => sum + x.qty, 0);
  const subtotal = cart.reduce((sum, x) => sum + x.price * x.qty, 0);
  const promoDiscount = appliedPromo === 'STRIDE20' ? subtotal * 0.2 : 0;
  const discountedSubtotal = Math.max(0, subtotal - promoDiscount);
  const freeShippingRemaining = Math.max(
    0,
    FREE_SHIPPING_THRESHOLD - discountedSubtotal
  );
  const shippingProgressPct = Math.min(
    100,
    (discountedSubtotal / FREE_SHIPPING_THRESHOLD) * 100
  );
  const shippingFee =
    discountedSubtotal === 0 || discountedSubtotal >= FREE_SHIPPING_THRESHOLD
      ? 0
      : SHIPPING_FEE;
  const grandTotal = discountedSubtotal + shippingFee;

  const handleApplyPromo = (e) => {
    e.preventDefault();
    const code = promoInput.trim().toUpperCase();
    if (!code) return;
    if (code === 'STRIDE20') {
      setAppliedPromo('STRIDE20');
      setPromoError('');
      setPromoInput('');
    } else {
      setPromoError('Invalid code. Try STRIDE20 for 20% off.');
    }
  };

  // Close the feedback pop-up; the next time it opens it starts with a fresh form.
  const closeFeedbackModal = () => {
    setShowFeedbackModal(false);
    setFeedbackSent(false);
    setFeedbackError('');
  };

  useEffect(() => {
    if (!showFeedbackModal) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') closeFeedbackModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // closeFeedbackModal only sets state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showFeedbackModal]);

  const handleFeedbackSubmit = async (e) => {
    e.preventDefault();
    if (!currentUser) {
      setAuthModalMode('login');
      return;
    }
    const message = feedbackText.trim().replace(/\s+/g, ' ');
    if (message.length < 5) {
      setFeedbackError('Please write at least a few words.');
      return;
    }
    setFeedbackBusy(true);
    setFeedbackError('');
    try {
      await saveSiteFeedbackToSupabase({
        name: currentUser.name || currentUser.email.split('@')[0],
        email: currentUser.email,
        rating: feedbackRating,
        message
      });
      const rows = await fetchSiteFeedbackFromSupabase().catch(() => null);
      if (rows) setFeedbackRows(rows);
      setReviewOffset(0);
      setFeedbackText('');
      setFeedbackSent(true);
    } catch (err) {
      setFeedbackError(err.message || 'Could not send your feedback.');
    } finally {
      setFeedbackBusy(false);
    }
  };

  // Feedback cards first (newest on top), then the seller testimonials.
  const allReviews = [
    ...feedbackRows.map((row, i) => ({
      id: `feedback-${row.id}`,
      theme: i % 2 === 0 ? 'dark' : 'light',
      title: `"${FEEDBACK_TITLES[row.rating] || 'WEBSITE FEEDBACK'}"`,
      body: `"${row.message}"`,
      author: `${String(row.author_name || 'MEMBER').toUpperCase()} • WEBSITE FEEDBACK (★ ${Number(
        row.rating
      ).toFixed(1)})`
    })),
    ...CUSTOMER_REVIEWS
  ];
  const visibleReviews = [
    allReviews[reviewOffset % allReviews.length],
    allReviews[(reviewOffset + 1) % allReviews.length]
  ];

  const savedCount = allProducts.filter((p) => hasFav(favorites, p.id)).length;

  const hasActiveFilters =
    category !== 'All' ||
    genderFilter !== 'All' ||
    wishlistOnly ||
    query.trim() !== '' ||
    Boolean(activeSellerSlug);

  const activeThreadsList = Object.values(chatThreads);
  const activeThread = activeThreadKey ? chatThreads[activeThreadKey] : null;
  const myEmailLower = (currentUser?.email || '').trim().toLowerCase();

  // ---- Conversation list (the "all chats" screen) ----
  const threadOtherName = (t) =>
    t.sellerEmail === myEmailLower ? t.buyerName : t.sellerName;
  const threadOtherEmail = (t) =>
    t.sellerEmail === myEmailLower ? t.buyerEmail : t.sellerEmail;
  const threadLastMessage = (t) =>
    (t.messages || [])[(t.messages || []).length - 1] || null;
  const threadUnreadCount = (t) => {
    const readAt = chatReadAt[t.threadKey] || chatReadAt.__start || '';
    return (t.messages || []).filter(
      (m) =>
        m.senderEmail !== myEmailLower &&
        m.createdAt &&
        m.createdAt > readAt
    ).length;
  };
  const sortedChatThreads = [...activeThreadsList].sort((a, b) =>
    String(threadLastMessage(b)?.createdAt || '').localeCompare(
      String(threadLastMessage(a)?.createdAt || '')
    )
  );
  const chatListThreads = sortedChatThreads.filter((t) => {
    if (chatFilter === 'unread') return threadUnreadCount(t) > 0;
    return true;
  });
  const totalUnreadChats = activeThreadsList.reduce(
    (sum, t) => sum + threadUnreadCount(t),
    0
  );
  const openChatThread = (threadKey) => {
    setWaitingSellerProduct(null);
    setActiveThreadKey(threadKey);
    setChatView('chat');
  };
  const isCurrentUserSellerInThread =
    activeThread && activeThread.sellerEmail === myEmailLower;
  const chatCounterpartName = activeThread
    ? isCurrentUserSellerInThread
      ? activeThread.buyerName
      : activeThread.sellerName
    : waitingSellerProduct
    ? 'Buyer Inquiries'
    : 'Messages';
  const chatCounterpartRoleLabel = activeThread
    ? isCurrentUserSellerInThread
      ? `Buyer (${activeThread.buyerEmail})`
      : `Seller (${activeThread.sellerEmail})`
    : waitingSellerProduct
    ? 'Your Listing'
    : 'Direct User-to-User Chat';
  const activeThreadProductObj = activeThread
    ? allProducts.find((p) => String(p.id) === activeThread.listingId) || {
        id: activeThread.listingId,
        name: activeThread.listingName,
        image: activeThread.listingImage,
        price: activeThread.listingPrice,
        brand: 'SNEAKER',
        options: ['US 9']
      }
    : waitingSellerProduct;

  // Sale banner: every shoe in the product list that is on sale (up to SALE_MAX_PCT off),
  // still in stock and has a photo. Biggest discount first.
  const saleProducts = allProducts
    .filter((p) => {
      const pct = getDiscountPct(p);
      return pct > 0 && pct <= SALE_MAX_PCT && getSaleImage(p) && stockOf(p) > 0;
    })
    .sort((a, b) => getDiscountPct(b) - getDiscountPct(a))
    .slice(0, SALE_MAX_SLIDES);
  saleCountRef.current = saleProducts.length;
  const saleIdx = saleProducts.length ? saleSlide % saleProducts.length : 0;
  const saleMain = saleProducts[saleIdx] || null;
  // The small card shows the SAME shoe as the big photo, so they always match.
  const saleNext = saleMain;
  const saleMaxPct = saleProducts.length
    ? Math.max(...saleProducts.map(getDiscountPct))
    : SALE_MAX_PCT;

  return (
    <div
      className="site"
      style={{ '--header-height': `${headerHeight}px` }}
    >
      {listingToast && (
        <div className="listing-toast-banner" role="status">
          <span>{listingToast}</span>
          <button
            type="button"
            onClick={() => setListingToast('')}
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      )}
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      {/* HEADER: Portale-style logo + glass nav, with the original action buttons kept on the right */}
      <header
        className={`pt-header ${currentUser ? 'is-authed' : ''}`}
        ref={headerRef}
        data-intro="nav"
        data-theme={navMode}
      >
        <a
          href="#top-hero"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            setActiveNav('Home');
            scrollToSection('top-hero');
          }}
        >
          SoleSyndicate<span>.</span>
        </a>

        <nav aria-label="Primary navigation" className="pt-nav">
          {[
            { label: 'Home', target: 'top-hero', cat: null },
            { label: 'Special Deals', target: 'kids-promo-section', cat: null },
            { label: 'AI Scan', target: 'sustainability-section', cat: null },
            { label: 'Collection', target: 'catalog-storefront', cat: 'All' },
            { label: 'Contact Us', target: 'footer-contact', cat: null }
          ].map((item) => {
            const shownActive =
              navMode === 'dark' && activeNav === 'Home'
                ? 'Special Deals'
                : activeNav;
            return (
              <button
                key={item.label}
                type="button"
                className={`pt-nav-item ${
                  shownActive === item.label ? 'active' : ''
                }`}
                onClick={() => {
                  setActiveNav(item.label);
                  scrollToSection(item.target, item.cat);
                }}
              >
                <span className="pt-trim">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="header-pills">
          {/* Search icon: click and the text bar slides left out of it */}
          <div className="header-search" aria-hidden={!currentUser}>
            <form
              className={`header-search-form ${
                headerSearchOpen ? 'open' : ''
              }`}
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                if (query.trim()) scrollToSection('catalog-storefront');
              }}
            >
              <input
                ref={headerSearchInputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setSellerSlugView(null);
                  setQuery(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setHeaderSearchOpen(false);
                }}
                onBlur={() => {
                  if (!query.trim()) setHeaderSearchOpen(false);
                }}
                placeholder="Search sneakers, sellers, or location..."
                aria-label="Search sneakers"
                tabIndex={headerSearchOpen ? 0 : -1}
              />
              <button
                type="button"
                className="header-search-btn"
                aria-label="Search"
                aria-expanded={headerSearchOpen}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  if (!headerSearchOpen) {
                    setHeaderSearchOpen(true);
                    setTimeout(
                      () => headerSearchInputRef.current?.focus(),
                      60
                    );
                  } else if (query.trim()) {
                    scrollToSection('catalog-storefront');
                  } else {
                    setHeaderSearchOpen(false);
                  }
                }}
              >
                <Search color="#111111" size={24} />
              </button>
            </form>
          </div>

          {/* Slides out to the left of the account button once the user logs in */}
          <div className="header-actions" aria-hidden={!currentUser}>
          <AiShoeScanner />

          <button
            type="button"
            className="sell-pill-btn"
            aria-label="Sell Sneakers"
            title="Sell Sneakers"
            onClick={openSellPortal}
          >
            <Plus color="#111111" size={24} />
          </button>

          <button
            type="button"
            className={`saved-pill-btn ${wishlistOnly ? 'active' : ''}`}
            aria-label={`Saved items (${savedCount})`}
            onClick={() => {
              setCategory('All');
              setGenderFilter('All');
              setQuery('');
              setSellerSlugView(null);
              // The heart only ever opens the wishlist. Clicking it again keeps you
              // here; use the "Saved Items Only" switch in the filters to go back.
              if (!wishlistOnly) {
                scrollBeforeWishlistRef.current = window.scrollY;
                setWishlistOnly(true);
              }
              scrollToSection('catalog-storefront');
            }}
          >
            <HeartCheck
              color={
                savedCount > 0 || wishlistOnly ? '#e11d48' : '#111111'
              }
              size={22}
            />
            {savedCount > 0 && (
              <span className="saved-pill-count">{savedCount}</span>
            )}
          </button>

          <button
            type="button"
            className="bag-pill-btn"
            aria-label={`Shopping Bag (${totalItems})`}
            onClick={() => setShowCart(true)}
          >
            <Handbag color="#000000" size={22} />
            {totalItems > 0 && (
              <span className="bag-pill-count">{totalItems}</span>
            )}
          </button>
          </div>

          {currentUser ? (
            <button
              type="button"
              className="auth-user-pill"
              onClick={() => {
                setAccountHubTab('profile');
                setShowAccountHub(true);
              }}
              aria-label={`Account: ${currentUser.name}`}
              title={`Signed in as ${currentUser.email}`}
            >
              <ProfileImage
                src={currentUser.avatar}
                alt={currentUser.name}
                className="auth-user-pill-avatar"
                fallback={
                  <span className="auth-user-pill-initials">
                    {getInitials(currentUser.name)}
                  </span>
                }
              />
              {currentUser.emailVerified && (
                <span className="auth-verified-dot" />
              )}
            </button>
          ) : (
            <button
              type="button"
              className="auth-header-btn"
              aria-label="Sign In / Register"
              title="Sign In / Register"
              onClick={() => setAuthModalMode('login')}
            >
              <CircleUserRound color="#111111" size={24} />
            </button>
          )}
        </div>
      </header>

      {/* PORTALE HERO: sunset photo + glass card, scroll through the portal into the second screen */}
      <Portale
        onTheme={setNavMode}
        onShop={() =>
          currentUser
            ? scrollToSection('catalog-storefront', 'All')
            : setAuthModalMode('login')
        }
        onSell={openSellPortal}
        onMore={() =>
          currentUser
            ? scrollToSection('bestsellers-section')
            : setAuthModalMode('login')
        }
      />

      {/* RISING CONTENT SHEET THAT SLIDES OVER THE STICKY HERO */}
      <div className="scroll-stack-sheet" id="main-content" role="main">
        <section id="bestsellers-section" className="ryst-section">
          <div className="ryst-container">
            <div className="ryst-section-header scroll-up-item" data-scroll-up>
              <h2 className="ryst-eyebrow-heading">BEST SELLERS</h2>
              <button
                type="button"
                className="ryst-text-link"
                onClick={() => scrollToSection('catalog-storefront', 'All')}
              >
                VIEW ALL →
              </button>
            </div>

            <div className="bestsellers-grid">
              {bestSellersPeso.map((item, idx) => {
                const isFav = hasFav(favorites, item.id);
                return (
                  <article
                    key={item.id}
                    className="bs-card scroll-up-item"
                    data-scroll-up
                    style={{ '--scroll-delay': `${idx * 70}ms` }}
                  >
                    <div
                      className="bs-media"
                      onClick={() => openQuickView(item)}
                    >
                      {item.badge && item.badge !== 'VERIFIED AI' && (
                        <span className="bs-tag">{item.badge}</span>
                      )}
                      {!isOwnListing(item) && (
                        <button
                          type="button"
                          className={`bs-heart-btn ${isFav ? 'active' : ''}`}
                          aria-label="Save item"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(item.id);
                          }}
                        >
                          {isFav ? (
                            <Heart solid color="#e11d48" size={17} />
                          ) : (
                            <Heart color="#18181b" size={17} />
                          )}
                        </button>
                      )}
                      <img
                        src={item.image}
                        alt={item.name}
                        loading="lazy"
                        decoding="async"
                      />
                      <button
                        type="button"
                        className="bs-quick-add"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRequestAddToBag(item, firstAvailableOption(item));
                        }}
                      >
                        + QUICK ADD
                      </button>
                    </div>

                    <div className="bs-meta">
                      <div className="bs-brand-eyebrow">{item.brand}</div>
                      <h3 onClick={() => openQuickView(item)}>{item.name}</h3>
                      <div className="bs-price-row">
                        <strong>{formatPeso(item.price)}</strong>
                        {item.originalPrice && (
                          <del>{formatPeso(item.originalPrice)}</del>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section
          id="kids-promo-section"
          className="kids-banner"
          onMouseEnter={() => setSalePaused(true)}
          onMouseLeave={() => setSalePaused(false)}
        >
          <div className="kids-banner-inner">
            <div className="kids-banner-left scroll-up-item" data-scroll-up>
              <h2>Up to {saleMaxPct}% Off Sale Shoes</h2>
              <p>Big markdowns on authentic sneakers from top brands.</p>
              <button
                type="button"
                className="ryst-pill-btn dark"
                onClick={() => scrollToSection('catalog-storefront', 'All')}
              >
                SHOP SALE
              </button>
            </div>

            <div className="kids-banner-center scroll-up-item" data-scroll-up>
              {saleMain ? (
                <div className="kids-pair-wrap" key={saleMain.id}>
                  <img
                    src={getSaleImage(saleMain)}
                    alt={saleMain.name}
                    className="kids-pair-img sale-swap"
                    onClick={() => openQuickView(saleMain)}
                  />
                </div>
              ) : (
                <img
                  src="https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?auto=format&fit=crop&w=900&q=85"
                  alt="Nike Air Force 1 Pastel Kids"
                  className="kids-pair-img"
                />
              )}
            </div>

            <div className="kids-banner-right scroll-up-item" data-scroll-up>
              {saleNext ? (
                <div
                  className="kids-mini-sale-card sale-swap"
                  key={saleNext.id}
                  onClick={() => openQuickView(saleNext)}
                >
                  <span className="sale-yellow-tag">
                    -{getDiscountPct(saleNext)}% OFF
                  </span>
                  <img src={getSaleImage(saleNext, 1)} alt={saleNext.name} />
                  <div className="kids-mini-caption">
                    <span>SALE PICK</span>
                    <span>{formatPeso(saleNext.price)}</span>
                  </div>
                </div>
              ) : (
                <div
                  className="kids-mini-sale-card"
                  onClick={() => openQuickView(bestSellersPeso[3])}
                >
                  <span className="sale-yellow-tag">UP TO 50%</span>
                  <img
                    src="https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=600&q=85"
                    alt="Crimson Runner"
                  />
                  <div className="kids-mini-caption">
                    <span>SALE PICK</span>
                    <span>{formatPeso(bestSellersPeso[3].price)}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        <div className="ryst-marquee" aria-hidden="true">
          <div className="ryst-marquee-track">
            {[0, 1].map((loop) => (
              <div key={loop} style={{ display: 'inline-flex' }}>
                <span className="ryst-marquee-item">
                  100% AUTHENTIC SNEAKERS • ALL TOP BRANDS &amp; SILHOUETTES
                  <span className="ryst-marquee-star">✦</span>
                </span>
                <span className="ryst-marquee-item">
                  REAL USER-TO-USER SELLER MESSAGING
                  <span className="ryst-marquee-star">✦</span>
                </span>
                <span className="ryst-marquee-item">
                  FREE SHIPPING ON ORDERS OVER {formatPeso(FREE_SHIPPING_THRESHOLD)}
                  <span className="ryst-marquee-star">✦</span>
                </span>
                <span className="ryst-marquee-item">
                  USE CODE STRIDE20 FOR 20% OFF
                  <span className="ryst-marquee-star">✦</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        <section className="ryst-section">
          <div className="ryst-container">
            <div className="ryst-section-header scroll-up-item" data-scroll-up>
              <h2 className="ryst-eyebrow-heading">SHOP BY COLLECTION</h2>
            </div>

            <div className="collections-grid">
              {COLLECTIONS.map((col, idx) => (
                <div
                  key={col.id}
                  className="collection-card scroll-up-item"
                  data-scroll-up
                  style={{ '--scroll-delay': `${idx * 80}ms` }}
                  onClick={() => scrollToSection('catalog-storefront', col.id)}
                >
                  <img
                    src={col.image}
                    alt={col.label}
                    loading="lazy"
                    decoding="async"
                  />
                  <button type="button" className="collection-pill-btn">
                    {col.label} →
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="sustainability-section" className="sustain-banner">
          <div className="sustain-banner-inner">
            <div className="sustain-left scroll-up-item" data-scroll-up>
              <span className="sustain-ai-badge">SOLE SYNDICATE AI FEATURE</span>
              <h2>Authenticity, One Scan Away.</h2>
              <p>
                Instantly scan your sneakers with our AI-powered shoe
                authentication system to check whether they&apos;re authentic
                or potentially counterfeit.
              </p>
              <div className="sustain-ai-feature">
                <span>AI-Powered Shoe Scanner</span>
              </div>
              <small className="sustain-ai-tagline">
                VERIFY BEFORE YOU BUY. SCAN WITH CONFIDENCE.
              </small>
            </div>

            <div className="sustain-center scroll-up-item" data-scroll-up>
              <img
                src={aiScanBanner}
                alt="Phone scanning a sneaker with an authentic check mark"
                className="sustain-shoe-img"
              />
            </div>

            <div className="sustain-right scroll-up-item" data-scroll-up>
              <p className="sustain-note">
                Snap the shoe and its size tag, and get a REAL or FAKE result
                with a confidence score in seconds.
              </p>
              <button
                type="button"
                className="sustain-read-btn"
                onClick={() => {
                  if (currentUser) {
                    window.dispatchEvent(new Event('open-ai-scanner'));
                  } else {
                    setAuthModalMode('login');
                  }
                }}
              >
                TRY THE AI SCANNER
              </button>
            </div>
          </div>
        </section>

        <section id="catalog-storefront" className="storefront">
          <div className="storefront-container">
            {activeSellerSlug && (
              <div className="seller-view-banner" role="status">
                {activeSeller ? (
                  <>
                    <div className="seller-view-who">
                      <ProfileImage
                        src={activeSeller.avatar}
                        alt={activeSeller.name}
                        className="seller-mini-avatar"
                        fallback={
                          <span className="seller-mini-initials">
                            {getInitials(activeSeller.name)}
                          </span>
                        }
                      />
                      <div className="seller-view-text">
                        <strong>Showing only {activeSeller.name}</strong>
                        <span>
                          {shown.length} {shown.length === 1 ? 'pair' : 'pairs'}
                          {activeSeller.location
                            ? ` · ${activeSeller.location}`
                            : ''}
                        </span>
                      </div>
                    </div>
                    <div className="seller-view-actions">
                      <button
                        type="button"
                        className="seller-view-btn"
                        onClick={() => openSellerProfile(activeSeller)}
                      >
                        View profile
                      </button>
                      <button
                        type="button"
                        className="seller-view-btn solid"
                        onClick={resetSellerView}
                      >
                        Show all sneakers
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="seller-view-text">
                      <strong>
                        {listingsLoaded
                          ? `No seller found for "${activeSellerSlug}"`
                          : 'Looking for this seller...'}
                      </strong>
                    </div>
                    <div className="seller-view-actions">
                      <button
                        type="button"
                        className="seller-view-btn solid"
                        onClick={resetSellerView}
                      >
                        Show all sneakers
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            <div className="catalog-topbar">
              <div>
                <h2 className="catalog-heading">
                  {wishlistOnly
                    ? 'Saved Wishlist'
                    : activeSeller
                    ? `${activeSeller.name}'s Sneakers`
                    : category === 'All'
                    ? 'All Verified Sneakers'
                    : category}
                </h2>
                <p className="catalog-count">
                  Showing {visibleProducts.length} of {allProducts.length} styles
                  {userListings.length > 0 &&
                    ` (${userListings.length} community seller ${
                      userListings.length === 1 ? 'listing' : 'listings'
                    })`}
                </p>
              </div>

              <div className="catalog-right-controls">
                <div className="sort-control">
                  <span className="sort-label">SORT BY</span>
                  <SortMenu
                    value={sortBy}
                    onChange={setSortBy}
                    options={[
                      { value: 'featured', label: 'Featured' },
                      { value: 'price-asc', label: 'Price: Low to High' },
                      { value: 'price-desc', label: 'Price: High to Low' },
                      { value: 'rating', label: 'Top Rated Sellers' },
                      { value: 'reviews', label: 'Most Seller Reviews' }
                    ]}
                  />
                </div>
              </div>
            </div>

            <div className="storefront-layout">
              <aside className="filter-sidebar">
                <div className="filter-header">
                  <h2>FILTERS</h2>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      className="reset-btn"
                      onClick={resetFilters}
                    >
                      Reset all
                    </button>
                  )}
                </div>

                <div className="filter-group">
                  <div className="wishlist-row">
                    <div>
                      <div className="wishlist-title">Saved Items Only</div>
                      <div className="wishlist-sub">
                        {savedCount} saved in wishlist
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={wishlistOnly}
                      className={`toggle-switch ${wishlistOnly ? 'on' : ''}`}
                      onClick={() => setWishlistOnly((prev) => !prev)}
                    >
                      <span className="toggle-knob" />
                    </button>
                  </div>
                </div>

                <div className="filter-group">
                  <div className="filter-label">GENDER</div>
                  <ul className="category-list" role="radiogroup" aria-label="Gender">
                    {['All', ...GENDERS].map((g) => {
                      const selected = genderFilter === g;
                      return (
                        <li key={g}>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            className={`category-option ${
                              selected ? 'selected' : ''
                            }`}
                            onClick={() => setGenderFilter(g)}
                          >
                            <span className="radio-circle">
                              {selected && <span className="radio-dot" />}
                            </span>
                            <span className="category-name">{g}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="filter-group">
                  <div className="filter-label">CATEGORY</div>
                  <ul className="category-list">
                    {CATEGORIES.map((cat) => {
                      const selected = category === cat;
                      return (
                        <li key={cat}>
                          <button
                            type="button"
                            className={`category-option ${
                              selected ? 'selected' : ''
                            }`}
                            onClick={() => setCategory(cat)}
                          >
                            <span className="radio-circle">
                              {selected && <span className="radio-dot" />}
                            </span>
                            <span className="category-name">{cat}</span>
                            <span className="category-count">
                              {categoryCounts[cat] || 0}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </aside>

              <div>
                {shown.length === 0 ? (
                  <div className="empty-state">
                    <h3>No sneakers match your current filters</h3>
                    <p>
                      Try clearing your search or resetting category filters.
                    </p>
                    <button type="button" onClick={resetFilters}>
                      Reset Filters
                    </button>
                  </div>
                ) : (
                  <>
                  <div className="products-grid">
                    {visibleProducts.map((product) => {
                      const isFav = hasFav(favorites, product.id);
                      const seller = getProductSeller(product);
                      const canRemoveListing = isListingOwner(
                        product,
                        currentUser
                      );
                      return (
                        <article key={product.id} className="product-card">
                          <div
                            className="card-media"
                            onClick={() => openQuickView(product)}
                          >
                            <div className="card-badges">
                              {product.discountTag && (
                                <span className="badge badge-discount">
                                  {product.discountTag}
                                </span>
                              )}
                            </div>

                            {!isOwnListing(product) && (
                              <button
                                type="button"
                                className={`heart-btn ${isFav ? 'active' : ''}`}
                                aria-pressed={isFav}
                                aria-label={
                                  isFav
                                    ? `Remove ${product.name} from saved`
                                    : `Save ${product.name}`
                                }
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleFavorite(product.id);
                                }}
                              >
                                {isFav ? (
                                  <Heart solid color="#e11d48" size={18} />
                                ) : (
                                  <Heart color="#18181b" size={18} />
                                )}
                              </button>
                            )}

                            <img
                              src={product.image}
                              alt={product.name}
                              loading="lazy"
                              decoding="async"
                            />

                            <button
                              type="button"
                              className="quick-view-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                openQuickView(product);
                              }}
                            >
                              <span>Quick View &amp; Specs</span>
                            </button>
                          </div>

                          <div className="product-info">
                            <div className="meta-row">
                              <span className="brand-pill">{product.brand}</span>
                              <span className="cat-tag">{product.category}</span>
                            </div>

                            <h3 onClick={() => openQuickView(product)}>
                              {product.name}
                            </h3>
                            <p className="subtitle">{product.subtitle}</p>

                            <div
                              className="card-seller-strip"
                              onClick={() => openQuickView(product)}
                            >
                              <ProfileImage
                                src={seller.avatar}
                                alt={seller.name}
                                className="seller-mini-avatar"
                                fallback={
                                  <span className="seller-mini-initials">
                                    {getInitials(seller.name)}
                                  </span>
                                }
                              />
                              <div className="seller-mini-info">
                                <button
                                  type="button"
                                  className="seller-name-link seller-mini-name"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openSellerProfile(seller);
                                  }}
                                >
                                  {seller.name}
                                </button>
                                <span className="seller-mini-loc">
                                  <LocationPin /> {seller.location}
                                </span>
                              </div>

                              {/* Sellers never see Chat/Inbox on their own listing */}
                              {!canRemoveListing && (
                                <button
                                  type="button"
                                  className="seller-chat-chip-btn"
                                  title={`Message ${seller.name}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openChatWithSeller(product);
                                  }}
                                >
                                  <Message2 color="#ffffff" size={14} />
                                  Chat
                                </button>
                              )}

                              {canRemoveListing && (
                                <button
                                  type="button"
                                  className="seller-remove-listing-btn"
                                  title="Delete your listing"
                                  aria-label={`Delete ${product.name}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (
                                      window.confirm(
                                        `Delete "${product.name}" from the marketplace? This cannot be undone.`
                                      )
                                    ) {
                                      handleDeleteUserListing(product.id);
                                    }
                                  }}
                                >
                                  ✕
                                </button>
                              )}
                            </div>

                            <div className="card-bottom">
                              <div className="rating-price-row">
                                {renderSellerRating(product)}

                                <div className="price-box">
                                  {product.originalPrice && (
                                    <span className="orig-price">
                                      {formatPeso(product.originalPrice)}
                                    </span>
                                  )}
                                  <span className="curr-price">
                                    {formatPeso(product.price)}
                                  </span>
                                </div>
                              </div>

                              {stockOf(product) > 0 && stockOf(product) <= 5 && (
                                <div className="card-stock low">
                                  Only {stockOf(product)} left
                                </div>
                              )}
                              <button
                                type="button"
                                className="add-btn"
                                disabled={
                                  isOwnListing(product) ||
                                  roomToAdd(product) <= 0
                                }
                                onClick={() => {
                                  handleRequestAddToBag(
                                    product,
                                    firstAvailableOption(product)
                                  );
                                }}
                              >
                                {isOwnListing(product)
                                  ? 'Your listing'
                                  : stockOf(product) <= 0
                                  ? 'Sold out'
                                  : roomToAdd(product) <= 0
                                  ? 'All in your bag'
                                  : '+ Add to Bag'}
                              </button>
                              {/* No Buy Now on your own listing, or when it is sold out */}
                              {!isOwnListing(product) && stockOf(product) > 0 && (
                                <button
                                  type="button"
                                  className="add-btn buy-now-btn"
                                  onClick={() => setCheckoutProduct(product)}
                                >
                                  Buy Now
                                </button>
                              )}
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  {hiddenCount > 0 && (
                    <div className="catalog-more">
                      <p className="catalog-more-count" aria-live="polite">
                        Showing {visibleProducts.length} of {shown.length}
                      </p>
                      <button
                        type="button"
                        className="catalog-more-btn"
                        onClick={() => setVisibleCount((n) => n + PRODUCTS_PAGE_SIZE)}
                      >
                        View more
                      </button>
                    </div>
                  )}
                  </>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="reviews-section">
          <div className="ryst-container reviews-layout">
            <div>
              <h2 className="ryst-eyebrow-heading">REVIEWS &amp; FEEDBACK</h2>
              <p className="reviews-sub">
                Verified buyers review the seller, not the shoe: how they
                communicate, how honest they are and how smooth the meetup or
                delivery goes. Members also share feedback about the website
                below.
              </p>
            </div>

            <div className="reviews-right">
              <button
                type="button"
                className="review-arrow-btn"
                aria-label="Previous review"
                onClick={() =>
                  setReviewOffset(
                    (prev) =>
                      (prev - 1 + allReviews.length) % allReviews.length
                  )
                }
              >
                ‹
              </button>

              <div className="reviews-cards-row">
                {visibleReviews.map((rev) => (
                  <article
                    key={rev.id}
                    className={`review-card ${rev.theme}`}
                  >
                    <div>
                      <h3>{rev.title}</h3>
                      <p>{rev.body}</p>
                    </div>
                    <div className="review-author">— {rev.author}</div>
                  </article>
                ))}
              </div>

              <button
                type="button"
                className="review-arrow-btn"
                aria-label="Next review"
                onClick={() =>
                  setReviewOffset(
                    (prev) => (prev + 1) % allReviews.length
                  )
                }
              >
                ›
              </button>
            </div>
          </div>
        </section>

        <footer id="footer-contact" className="ryst-footer">
          <div className="ryst-container">
            <div className="ryst-footer-grid">
              <div className="ryst-footer-top">
                <div>
                  <div className="ryst-footer-logo">
                    SoleSyndicate<span>.</span>
                  </div>
                  <p className="ryst-footer-tagline">
                    Curated sneakers across all major brands engineered for
                    everyday comfort, performance, and community peer-to-peer
                    drops.
                  </p>
                </div>

                <div className="footer-feedback-cta">
                  <p>Tell us what you think of SoleSyndicate.</p>
                  <button
                    type="button"
                    className="feedback-open-btn"
                    onClick={() => setShowFeedbackModal(true)}
                  >
                    Give feedback
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M5 12h14" />
                      <path d="M13 6l6 6-6 6" />
                    </svg>
                  </button>
                </div>
              </div>

            <div className="ryst-footer-links">
              <div className="footer-col footer-col-collections">
                <h4>COLLECTIONS</h4>
                <div className="footer-pills footer-links-plain footer-links-grid">
                  {COLLECTION_NAMES.map((name) => (
                    <button
                      key={name}
                      type="button"
                      className="footer-pill"
                      onClick={() => scrollToSection('catalog-storefront', name)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="footer-col">
                <h4>COMMUNITY</h4>
                <div className="footer-pills footer-links-plain">
                  <button type="button" className="footer-pill" onClick={openSellPortal}>
                    <Plus color="#ffffff" size={16} />
                    Sell Your Sneakers
                  </button>
                  <button type="button" className="footer-pill" onClick={openMessagesInbox}>
                    <Message2 solid color="#ffffff" size={16} />
                    Seller Messages
                  </button>
                  <button
                    type="button"
                    className="footer-pill"
                    onClick={() =>
                      currentUser
                        ? setShowAccountHub(true)
                        : setAuthModalMode('login')
                    }
                  >
                    <CircleUser color="#ffffff" size={16} />
                    {currentUser ? 'My Gmail Account' : 'Sign In / Register'}
                  </button>
                </div>
              </div>

              <div className="footer-col">
                <h4>CONTACT US</h4>
                <div className="footer-pills footer-links-plain">
                  <a
                    className="footer-pill"
                    href="mailto:solesyndicateadmin@gmail.com"
                  >
                    <Mail color="#ffffff" size={16} />
                    solesyndicateadmin@gmail.com
                  </a>
                </div>
              </div>
            </div>
            </div>

            <div className="ryst-footer-bottom">
              <span>© {new Date().getFullYear()} SoleSyndicate Storefront</span>
              <span>Authentic Multi-Brand Marketplace</span>
            </div>
          </div>
        </footer>
      </div>

      {/* WEBSITE FEEDBACK POP-UP */}
      {showFeedbackModal && (
        <div
          className="feedback-modal-backdrop"
          {...backdropClose(closeFeedbackModal)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="feedback-modal-title"
        >
      <div
        className="ryst-newsletter-card feedback-card feedback-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="feedback-modal-close"
          aria-label="Close feedback"
          onClick={closeFeedbackModal}
        >
          ✕
        </button>
        <h3 id="feedback-modal-title">Tell us what you think of SoleSyndicate.</h3>

        {feedbackSent ? (
          <div className="newsletter-success">
            Thank you! Your feedback is now in the reviews above.
            <button
              type="button"
              className="feedback-link"
              onClick={() => setFeedbackSent(false)}
            >
              Write another
            </button>
          </div>
        ) : !currentUser ? (
          <div>
            <p className="feedback-note">
              Sign in to share your feedback. It shows up in the
              reviews on this page.
            </p>
            <button
              type="button"
              className="feedback-submit"
              onClick={() => {
                      closeFeedbackModal();
                      setAuthModalMode('login');
                    }}
            >
              SIGN IN
            </button>
          </div>
        ) : (
          <form onSubmit={handleFeedbackSubmit}>
            <span className="newsletter-label">YOUR RATING</span>
            <div
              className="feedback-stars"
              role="radiogroup"
              aria-label="Rating"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={feedbackRating === n}
                  aria-label={`${n} star${n > 1 ? 's' : ''}`}
                  className={n <= feedbackRating ? 'on' : ''}
                  onClick={() => setFeedbackRating(n)}
                >
                  ★
                </button>
              ))}
            </div>

            <label
              htmlFor="footer-feedback"
              className="newsletter-label"
            >
              YOUR FEEDBACK
            </label>
            <textarea
              id="footer-feedback"
              className="feedback-text"
              rows={4}
                      autoFocus
              maxLength={280}
              required
              value={feedbackText}
              onChange={(e) => {
                setFeedbackText(e.target.value);
                if (feedbackError) setFeedbackError('');
              }}
              placeholder="What do you like? What should we improve?"
            />
            <div className="feedback-foot">
              <span>
                {feedbackText.length}/280 · posting as{' '}
                {currentUser.name || currentUser.email.split('@')[0]}
              </span>
              <button
                type="submit"
                className="feedback-submit"
                disabled={feedbackBusy}
              >
                {feedbackBusy ? 'SENDING…' : 'SEND'}
              </button>
            </div>
            {feedbackError && (
              <div className="feedback-error" role="alert">
                {feedbackError}
              </div>
            )}
          </form>
        )}
      </div>
        </div>
      )}

      {/* REAL USER-TO-USER CHAT DRAWER */}
      {isChatDrawerOpen && currentUser && (
        <div
          className="bag-backdrop"
          {...backdropClose(() => setIsChatDrawerOpen(false))}
          role="dialog"
          aria-modal="true"
          aria-label="Direct user-to-user messages"
        >
          <aside
            className="chat-drawer"
            onClick={(e) => e.stopPropagation()}
          >
            {chatView === 'list' ? (
              <>
                <div className="chat-header">
                  <div className="chat-seller-identity">
                    <div>
                      <h3 className="chat-list-title">Chat</h3>
                      <div className="chat-seller-sub">
                        {activeThreadsList.length}{' '}
                        {activeThreadsList.length === 1 ? 'conversation' : 'conversations'}
                        {totalUnreadChats > 0 && ` • ${totalUnreadChats} unread`}
                      </div>
                    </div>
                  </div>
                  <div className="chat-header-actions">
                    <button
                      type="button"
                      className="bag-close-btn"
                      aria-label="Close chat"
                      onClick={() => setIsChatDrawerOpen(false)}
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {activeThreadsList.length === 0 ? (
                  <div className="chat-messages-scroll">
                    <div className="bag-empty" style={{ padding: '40px 20px' }}>
                      <div className="bag-empty-icon">
                        <Message2 color="#111111" size={40} />
                      </div>
                      <h3>No Conversations Yet</h3>
                      <p>
                        Click &quot;Chat&quot; on any sneaker listing to message the
                        seller directly.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="chat-list-body">
                    <div className="chat-filter-pills" role="tablist">
                      {[
                        ['all', 'All'],
                        ['unread', 'Unread']
                      ].map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          role="tab"
                          aria-selected={chatFilter === id}
                          className={chatFilter === id ? 'active' : ''}
                          onClick={() => setChatFilter(id)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <div className="chat-conv-list">
                      {chatListThreads.length === 0 ? (
                        <div className="chat-list-empty">No conversations here yet.</div>
                      ) : (
                        chatListThreads.map((t) => {
                          const last = threadLastMessage(t);
                          const unread = threadUnreadCount(t);
                          const name = threadOtherName(t);
                          const hasBuyerOrder = threadHasBuyerOrder(t, myEmailLower);
                          return (
                            <div
                              key={t.threadKey}
                              className={`chat-conv-row ${unread > 0 ? 'unread' : ''}`}
                            >
                              <button
                                type="button"
                                className="chat-conv-main"
                                onClick={() => openChatThread(t.threadKey)}
                              >
                                <span className="chat-avatar">
                                  {getInitials(name)}
                                  <i className="chat-avatar-dot" />
                                </span>
                                <span className="chat-conv-text">
                                  <span className="chat-conv-top">
                                    <strong>{name}</strong>
                                    <small>{last?.time || ''}</small>
                                  </span>
                                  <span className="chat-conv-product">• {t.listingName}</span>
                                  <span className="chat-conv-preview">
                                    {last ? (
                                      <EmojiText
                                        text={`${last.senderEmail === myEmailLower ? 'You: ' : ''}${last.text}`}
                                      />
                                    ) : (
                                      'No messages yet'
                                    )}
                                  </span>
                                </span>
                              </button>
                              <div className="chat-conv-side">
                                {hasBuyerOrder && (
                                  <img
                                    src={shoppingBagIcon}
                                    alt="Someone bought this pair"
                                    title="Someone bought this pair"
                                    className="chat-conv-order-icon"
                                    draggable="false"
                                  />
                                )}
                                <div className="chat-conv-side-stack">
                                  {unread > 0 && (
                                    <span className="chat-unread-badge">
                                      {unread > 9 ? '9+' : unread}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    className="chat-thread-remove"
                                    aria-label={`Remove chat with ${name}`}
                                    title={`Remove chat with ${name}`}
                                    onClick={() => deleteChatThread(t.threadKey)}
                                  >
                                    ✕
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <>
            <div className="chat-header">
              <div className="chat-seller-identity">
                {activeThreadsList.length > 0 && (
                  <button
                    type="button"
                    className="chat-back-btn"
                    aria-label="Back to all chats"
                    onClick={() => setChatView('list')}
                  >
                    ‹
                  </button>
                )}
                <span className="chat-avatar chat-avatar-lg">
                  {getInitials(chatCounterpartName)}
                  <i className="chat-avatar-dot" />
                </span>

                <div>
                  <div className="chat-seller-name-row">
                    <h3>{chatCounterpartName}</h3>
                  </div>
                  <div className="chat-seller-sub">
                    {chatCounterpartRoleLabel} • Live Direct Chat
                  </div>
                </div>
              </div>

              <div className="chat-header-actions">
                <button
                  type="button"
                  className="bag-close-btn"
                  aria-label="Close chat"
                  onClick={() => setIsChatDrawerOpen(false)}
                >
                  ✕
                </button>
              </div>
            </div>

            {activeThreadProductObj && (
              <div className="chat-product-bar">
                <img
                  src={activeThreadProductObj.image}
                  alt=""
                  className="chat-product-thumb"
                  onError={(e) => {
                    e.currentTarget.style.visibility = 'hidden';
                  }}
                />
                <div className="chat-product-info">
                  <div className="chat-product-title">
                    {activeThreadProductObj.name}
                  </div>
                  <div className="chat-product-price">
                    {formatPeso(activeThreadProductObj.price)}
                  </div>
                </div>
                {!isCurrentUserSellerInThread && !waitingSellerProduct && (
                  <button
                    type="button"
                    className="chat-product-bag-btn"
                    onClick={() => {
                      handleRequestAddToBag(
                        activeThreadProductObj,
                        firstAvailableOption(activeThreadProductObj),
                        1,
                        { closeChatOnConfirm: true }
                      );
                    }}
                  >
                    + Bag
                  </button>
                )}
              </div>
            )}

            <div className="chat-messages-scroll">
              {!activeThread ? (
                <div className="bag-empty" style={{ padding: '40px 20px' }}>
                  <div className="bag-empty-icon">
                    <Message2 color="#111111" size={40} />
                  </div>
                  <h3>
                    {waitingSellerProduct
                      ? 'No Buyer Messages Yet'
                      : 'No Conversations Yet'}
                  </h3>
                  <p>
                    {waitingSellerProduct
                      ? `When a buyer clicks Chat on "${waitingSellerProduct.name}", their message will appear here in real time so you can reply.`
                      : (
                        <>
                          Click "
                          <Message2
                            color="#111111"
                            size={16}
                            style={{ verticalAlign: '-3px', margin: '0 4px' }}
                          />
                          Chat" on any sneaker listing to message the seller
                          directly.
                        </>
                      )}
                  </p>
                </div>
              ) : activeThread.messages.length === 0 ? (
                <div className="bag-empty" style={{ padding: '40px 20px' }}>
                  <div className="bag-empty-icon">✉️</div>
                  <h3>Message {chatCounterpartName}</h3>
                  <p>
                    Send a message below about{' '}
                    <strong>{activeThread.listingName}</strong>. Only{' '}
                    {chatCounterpartName} will reply when online.
                  </p>
                </div>
              ) : (
                (() => {
                  const { decisions, hidden } = resolveOrderDecisions(
                    activeThread.messages
                  );
                  return activeThread.messages.map((msg, msgIndex) => {
                  // Answers already shown inside their purchase card.
                  if (hidden.has(msgIndex)) return null;
                  const isMine = msg.senderEmail === myEmailLower;
                  const rowSide = isMine ? 'buyer' : 'seller';
                  const isPurchase = isPurchaseMessage(msg.text);
                  const purchaseOrderNo = isPurchase
                    ? extractOrderNumber(msg.text)
                    : '';
                  const orderDecision = isPurchase
                    ? decisions[msgIndex] || null
                    : null;
                  const isCancelled = orderDecision?.type === 'cancelled';
                  // A cancel from the seller is a decline.
                  const declinedBySeller =
                    isCancelled &&
                    String(orderDecision.byEmail || '').trim().toLowerCase() ===
                      String(activeThread.sellerEmail || '').trim().toLowerCase();
                  const sysKind = isPurchase ? '' : getSystemMessageKind(msg.text);
                  const sysNo = extractOrderNumber(msg.text);
                  const orderRef = sysNo ? ` ${sysNo}` : '';
                  const sysBy =
                    String(msg.text || '').match(/ by (.+?)\.\s*Order/)?.[1] ||
                    msg.senderName;

                  // Cancelled or declined: dark note + red card.
                  if (isCancelled) {
                    const who = orderDecision.by;
                    const when = orderDecision.time || msg.time;
                    return (
                      <Fragment key={msg.id}>
                        <div className={`chat-bubble-row ${rowSide}`}>
                          <div className="chat-bubble chat-pill">
                            <div className="chat-pill-line">
                              <ChatGlyph name="x-circle" />
                              <span>
                                {declinedBySeller ? 'Order declined' : 'Order cancelled'} by {who}.
                              </span>
                            </div>
                            <span className="chat-time">{when}</span>
                          </div>
                        </div>
                        <ChatOrderCard tone="red" icon="x" title="Order Canceled" time={when}>
                          <div className="chat-card-text">
                            Your order{purchaseOrderNo ? ` ${purchaseOrderNo}` : ''} has been
                            canceled by {who}.
                          </div>
                        </ChatOrderCard>
                      </Fragment>
                    );
                  }

                  // The purchase itself: yellow card, with the seller's Accept / Decline.
                  if (isPurchase) {
                    const detail = String(msg.text || '')
                      .replace(/^[^A-Za-z]+/, '')
                      .replace(/\s*Order SS-[A-Z0-9-]+\.?\s*$/, '');
                    return (
                      <ChatOrderCard
                        key={msg.id}
                        tone="yellow"
                        icon="bag"
                        title="Order Purchased"
                        time={orderDecision?.time || msg.time}
                      >
                        <div className="chat-card-text">Thank you for your purchase!</div>
                        <div className="chat-card-detail">{detail}</div>
                        {purchaseOrderNo && (
                          <div className="chat-card-order">Order {purchaseOrderNo}</div>
                        )}
                        {orderDecision && (
                          <div className={`chat-order-status ${orderDecision.type}`}>
                            ✓ Order accepted
                          </div>
                        )}
                        {!orderDecision && !isCurrentUserSellerInThread && (
                          <div className="chat-order-status pending">
                            ⏳ Waiting for {activeThread.sellerName || 'the seller'} to accept
                            or decline this order
                          </div>
                        )}
                        {!orderDecision && isCurrentUserSellerInThread && (
                          <div className="chat-order-actions">
                            <button
                              type="button"
                              className="chat-order-btn accept"
                              disabled={isSendingMessage}
                              onClick={() => respondToOrder('accept', purchaseOrderNo)}
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              className="chat-order-btn cancel"
                              disabled={isSendingMessage}
                              onClick={() => respondToOrder('cancel', purchaseOrderNo)}
                            >
                              Decline
                            </button>
                          </div>
                        )}
                      </ChatOrderCard>
                    );
                  }

                  // Delivered / not delivered: a normal bubble + a green or red card.
                  if (sysKind === 'delivered' || sysKind === 'notdelivered') {
                    const ok = sysKind === 'delivered';
                    return (
                      <Fragment key={msg.id}>
                        <div className={`chat-bubble-row ${rowSide}`}>
                          {!isMine && (
                            <span className="chat-avatar chat-avatar-sm">
                              {getInitials(msg.senderName)}
                            </span>
                          )}
                          <div className="chat-bubble">
                            {!isMine && <div className="chat-bubble-name">{msg.senderName}</div>}
                            <div className="chat-bubble-with-thumb">
                              {activeThread.listingImage && (
                                <img
                                  className="chat-bubble-thumb"
                                  src={activeThread.listingImage}
                                  alt=""
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                  }}
                                />
                              )}
                              <p>
                                Order <strong>{ok ? 'delivered' : 'not delivered'}</strong> by{' '}
                                {sysBy}.
                                {sysNo && (
                                  <>
                                    <br />
                                    Order {sysNo}.
                                  </>
                                )}
                              </p>
                            </div>
                            <span className="chat-time">{msg.time}</span>
                          </div>
                        </div>
                        <ChatOrderCard
                          tone={ok ? 'green' : 'red'}
                          icon={ok ? 'check' : 'x'}
                          title={ok ? 'Order Delivered' : 'Order Not Delivered'}
                          time={msg.time}
                        >
                          <div className="chat-card-text">
                            Your order{orderRef}{' '}
                            {ok
                              ? 'has been marked as delivered.'
                              : 'was marked as not delivered.'}
                          </div>
                        </ChatOrderCard>
                      </Fragment>
                    );
                  }

                  // Received / not received: dark note with an icon.
                  if (sysKind === 'received' || sysKind === 'notreceived') {
                    return (
                      <div key={msg.id} className={`chat-bubble-row ${rowSide}`}>
                        <div className="chat-bubble chat-pill">
                          <div className="chat-pill-line">
                            <ChatGlyph name={sysKind === 'received' ? 'box' : 'warn'} />
                            <span>{String(msg.text || '').replace(/^[^A-Za-z]+/, '')}</span>
                          </div>
                          <span className="chat-time">{msg.time}</span>
                        </div>
                      </div>
                    );
                  }

                  // Everyday message.
                  return (
                    <div key={msg.id} className={`chat-bubble-row ${rowSide}`}>
                      {!isMine && (
                        <span className="chat-avatar chat-avatar-sm">
                          {getInitials(msg.senderName)}
                        </span>
                      )}
                      <div className="chat-bubble">
                        {!isMine && <div className="chat-bubble-name">{msg.senderName}</div>}
                        <p>
                          <EmojiText text={msg.text} />
                        </p>
                        <span className="chat-time">{msg.time}</span>
                      </div>
                    </div>
                  );
                  });
                })()
              )}
              <div ref={chatMessagesEndRef} />
            </div>

            {activeThread && !isCurrentUserSellerInThread && (
              <div className="chat-quick-prompts">
                {QUICK_CHAT_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="chat-prompt-chip"
                    onClick={() => sendChatMessage(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {activeThread &&
              needsChatAuth &&
              currentUser?.authProvider === 'google' &&
              !chatUsePassword && (
                <div className="chat-auth-form">
                  <p>
                    One quick step to turn on messaging: confirm your Google
                    account <strong>{currentUser?.email}</strong>. No password
                    needed.
                  </p>
                  <div className="chat-auth-google">
                    <GoogleSignInButton
                      onCredential={handleEnableMessagingWithGoogle}
                      onError={(message) => setChatAuthError(message)}
                    />
                  </div>
                  {chatAuthBusy && <p>Turning on messaging…</p>}
                  {googleSupabaseIssue && !chatAuthError && (
                    <div className="chat-send-error" role="alert">
                      <span>Supabase said: {googleSupabaseIssue}</span>
                    </div>
                  )}
                  {chatAuthError && (
                    <div className="chat-send-error" role="alert">
                      <span>{chatAuthError}</span>
                    </div>
                  )}
                  <button
                    type="button"
                    className="chat-auth-link"
                    onClick={() => {
                      setChatUsePassword(true);
                      setChatAuthError('');
                    }}
                  >
                    Use a password instead
                  </button>
                </div>
              )}

            {activeThread &&
              needsChatAuth &&
              (currentUser?.authProvider !== 'google' || chatUsePassword) && (
              <form className="chat-auth-form" onSubmit={handleEnableMessaging}>
                <p>
                  To send messages, confirm your password for{' '}
                  <strong>{currentUser?.email}</strong>.
                  {currentUser?.authProvider === 'google' &&
                    ' Signed in with Google and have no password yet? Choose a new one and we will set it up.'}
                </p>
                <div className="chat-auth-row">
                  <input
                    type="password"
                    value={chatAuthPassword}
                    onChange={(e) => setChatAuthPassword(e.target.value)}
                    placeholder="Password"
                    autoComplete="current-password"
                    aria-label="Password"
                  />
                  <button
                    type="submit"
                    disabled={!chatAuthPassword || chatAuthBusy}
                  >
                    {chatAuthBusy ? '...' : 'Enable messaging'}
                  </button>
                </div>
                {chatAuthError && (
                  <div className="chat-send-error" role="alert">
                    <span>{chatAuthError}</span>
                  </div>
                )}
              </form>
            )}

            {activeThread && chatSendError && (
              <div className="chat-send-error" role="alert">
                <span>{chatSendError}</span>
                <button
                  type="button"
                  onClick={() => setChatSendError('')}
                  aria-label="Dismiss error"
                >
                  ✕
                </button>
              </div>
            )}

            {activeThread && (
              <form
                className="chat-input-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  sendChatMessage(chatInput);
                }}
              >
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => {
                    setChatInput(e.target.value);
                    if (chatSendError) setChatSendError('');
                  }}
                  placeholder={`Write a message to ${chatCounterpartName}...`}
                  aria-label="Type your message"
                />
                <button
                  type="submit"
                  className="chat-send-btn"
                  aria-label="Send message"
                  disabled={!chatInput.trim() || isSendingMessage}
                >
                  {isSendingMessage ? (
                    '...'
                  ) : (
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M21 3L10 14M21 3l-6.5 18-3.5-7.5L3.5 10 21 3z" />
                    </svg>
                  )}
                </button>
              </form>
            )}
              </>
            )}
          </aside>
        </div>
      )}

      {/* SELL / LIST SNEAKERS MODAL */}
      {showSellModal && currentUser && (
        <div
          className="qv-backdrop"
          onMouseDown={(e) => {
            sellBackdropPressRef.current = e.target === e.currentTarget;
          }}
          onClick={(e) => {
            // Dragging or selecting text and letting go outside the form must not close it.
            const startedOnBackdrop = sellBackdropPressRef.current;
            sellBackdropPressRef.current = false;
            if (e.target === e.currentTarget && startedOnBackdrop) {
              closeSellModal();
            }
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="sell-modal-title"
        >
          <div className="sell-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="qv-close"
              aria-label="Close listing form"
              onClick={() => closeSellModal()}
            >
              ✕
            </button>

            <div className="sell-modal-header">
              <span className="sell-modal-eyebrow">SOLESYNDICATE SELLER</span>
              <h2 id="sell-modal-title">
                {editingListing ? 'Edit Your Listing' : 'List Your Shoes'}
              </h2>
            </div>

            <form className="sell-form" onSubmit={handlePublishListing}>
              <div className="sell-section-card">
                <div className="sell-section-title">
                  <span>SNEAKER LISTING DETAILS</span>
                </div>

                <div className="sell-row-2">
                  <div className="sell-field">
                    <label htmlFor="shoe-brand">BRAND *</label>
                    <input
                      id="shoe-brand"
                      type="text"
                      required
                      maxLength={40}
                      autoComplete="off"
                      value={shoeBrand}
                      onChange={(e) => setShoeBrand(e.target.value)}
                      placeholder="e.g. Nike, Adidas, New Balance"
                    />
                  </div>

                  <div className="sell-field">
                    <label htmlFor="shoe-category">COLLECTION *</label>
                    <select
                      id="shoe-category"
                      value={shoeCategory}
                      onChange={(e) => setShoeCategory(e.target.value)}
                    >
                      {COLLECTION_NAMES.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="sell-row-2">
                  <div className="sell-field">
                    <label>GENDER *</label>
                    <div className="sell-size-pills" role="radiogroup" aria-label="Gender">
                      {['Male', 'Female'].map((g) => (
                        <button
                          key={g}
                          type="button"
                          role="radio"
                          aria-checked={shoeGender === g}
                          className={`sell-size-pill ${
                            shoeGender === g ? 'active' : ''
                          }`}
                          onClick={() => setShoeGender(g)}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>

                </div>

                <div className="sell-field">
                  <label htmlFor="shoe-model">SNEAKER MODEL NAME *</label>
                  <input
                    id="shoe-model"
                    type="text"
                    required
                    value={shoeName}
                    onChange={(e) => setShoeName(e.target.value)}
                    placeholder="e.g. Nike Dunk Low Retro Panda"
                  />
                </div>

                <div className="sell-row-2">
                  <div className="sell-field">
                    <label htmlFor="shoe-price">ASKING PRICE (PHP) *</label>
                    <input
                      id="shoe-price"
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={shoePrice}
                      onChange={(e) => setShoePrice(e.target.value)}
                      placeholder="8500"
                    />
                  </div>

                  <div className="sell-field">
                    <label htmlFor="shoe-sale-pct">
                      SALE DISCOUNT % (OPTIONAL)
                    </label>
                    <input
                      id="shoe-sale-pct"
                      type="number"
                      min="1"
                      max="90"
                      step="1"
                      value={shoeDiscountPct}
                      onChange={(e) => setShoeDiscountPct(e.target.value)}
                      placeholder="e.g. 20"
                    />
                  </div>
                </div>

                {(() => {
                  const base = Number(shoePrice);
                  const pct = Number(shoeDiscountPct);
                  if (!base || base <= 0 || !shoeDiscountPct || pct < 1 || pct > 90) {
                    return null;
                  }
                  const total = Math.max(1, Math.round(base * (1 - pct / 100)));
                  return (
                    <div className="sell-sale-preview">
                      <span className="sell-sale-tag">SALE -{Math.round(pct)}%</span>
                      <span>
                        Buyers pay <strong>{formatPeso(total)}</strong>{' '}
                        <s>{formatPeso(base)}</s> · you save{' '}
                        {formatPeso(base - total)}
                      </span>
                    </div>
                  );
                })()}

                <div className="sell-field">
                  <label htmlFor="shoe-condition">CONDITION / TAGLINE</label>
                  <input
                    id="shoe-condition"
                    type="text"
                    value={shoeCondition}
                    onChange={(e) => setShoeCondition(e.target.value)}
                    placeholder="Brand New Deadstock • Original Box"
                  />
                </div>

                <div className="sell-field">
                  <label htmlFor="shoe-size-input">AVAILABLE SIZES & STOCK *</label>
                  <div className="sell-size-chat">
                    {shoeSizes.length > 0 && (
                      <div className="sell-size-bubbles">
                        {shoeSizes.map((entry) => (
                          <span key={entry.label} className="sell-size-bubble">
                            {entry.label}
                            <em>{entry.stock} in stock</em>
                            <button
                              type="button"
                              aria-label={`Remove ${entry.label}`}
                              onClick={() => removeShoeSize(entry.label)}
                            >
                              ✕
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="sell-size-chatbar">
                      <input
                        id="shoe-size-input"
                        type="text"
                        autoComplete="off"
                        maxLength={MAX_SIZE_LABEL_LENGTH}
                        value={sizeDraft}
                        onChange={(e) => {
                          setSizeDraft(e.target.value);
                          if (sizeError) setSizeError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addTypedSize();
                          }
                        }}
                        placeholder="Size, e.g. US 8"
                      />
                      <span className="sell-size-count">
                        {sizeDraft.length}/{MAX_SIZE_LABEL_LENGTH}
                      </span>
                      <input
                        className="sell-size-stock"
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max={MAX_LISTING_STOCK}
                        step="1"
                        aria-label="Stock for this size"
                        value={sizeStockDraft}
                        onChange={(e) => {
                          setSizeStockDraft(e.target.value);
                          if (sizeError) setSizeError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addTypedSize();
                          }
                        }}
                        placeholder="Stock"
                      />
                      <button
                        type="button"
                        className="sell-size-send"
                        aria-label="Save this size"
                        onClick={addTypedSize}
                      >
                        ➤
                      </button>
                    </div>
                    <small className={sizeError ? 'sell-size-hint error' : 'sell-size-hint'}>
                      {sizeError ||
                        'Type a size (up to 20 letters) and how many pairs you have, then press Enter. Example: US 8 with 2 stock. Add as many sizes as you need.'}
                    </small>
                  </div>
                </div>

                <div className="sell-field">
                  <label>
                    SNEAKER PHOTOS ({shoePhotos.length}/{MAX_LISTING_PHOTOS})
                  </label>
                  <div className="sell-photo-row">
                    <label
                      className={`sell-upload-pill ${
                        shoePhotos.length >= MAX_LISTING_PHOTOS
                          ? 'disabled'
                          : ''
                      }`}
                    >
                      <img src={cameraIcon} alt="" width="16" height="16" />
                      Upload Shoe Photo
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        disabled={shoePhotos.length >= MAX_LISTING_PHOTOS}
                        onChange={handleShoePhotoUpload}
                        hidden
                      />
                    </label>
                    <span className="sell-photo-limit">
                      {shoePhotos.length >= MAX_LISTING_PHOTOS
                        ? 'Limit reached'
                        : `Up to ${MAX_LISTING_PHOTOS} photos`}
                    </span>
                  </div>

                  <ScanProgressBar active={isScanningPhoto} />

                  {!isScanningPhoto && photoAiScan && (
                    <div
                      style={{
                        marginTop: '10px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: photoAiScan.verifiedAiBadge ? '#ecfdf5' : '#fef2f2',
                        border: `1px solid ${
                          photoAiScan.verifiedAiBadge ? '#a7f3d0' : '#fecaca'
                        }`,
                        color: photoAiScan.verifiedAiBadge ? '#065f46' : '#991b1b',
                        fontSize: '12px',
                        lineHeight: 1.45,
                      }}
                    >
                      <div style={{ fontWeight: 800, marginBottom: '2px' }}>
                        {photoAiScan.verifiedAiBadge
                          ? '✓ REAL PHOTOS — READY TO PUBLISH'
                          : photoAiScan.scanFailed
                          ? '✕ COULD NOT VERIFY PHOTO — CANNOT PUBLISH'
                          : '✕ AI-GENERATED PHOTO — NOT ALLOWED'}
                      </div>
                      <div>{photoAiScan.reason || photoAiScan.geminiResult?.reason}</div>
                    </div>
                  )}

                  {shoePhotos.length > 0 && (
                    <div className="sell-photo-grid">
                      {shoePhotos.map((ph, idx) => (
                        <div key={ph.id} className="sell-photo-thumb">
                          <img src={ph.preview} alt={`Sneaker photo ${idx + 1}`} />
                          {idx === 0 && (
                            <span className="sell-photo-main">MAIN</span>
                          )}
                          <button
                            type="button"
                            aria-label={`Remove photo ${idx + 1}`}
                            onClick={() => removeShoePhoto(ph.id)}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="sell-field">
                  <label htmlFor="shoe-desc">DESCRIPTION</label>
                  <textarea
                    id="shoe-desc"
                    rows={2}
                    value={shoeDescription}
                    onChange={(e) => setShoeDescription(e.target.value)}
                    placeholder="Colorway details, box condition, or sizing fit notes..."
                  />
                </div>
              </div>

              {needsSellAuth && (
                <div className="chat-auth-form sell-auth-box">
                  {currentUser?.authProvider === 'google' ? (
                    <>
                      <p>
                        One quick step before publishing: confirm your Google
                        account <strong>{currentUser?.email}</strong>. No
                        password needed, and your listing publishes right after.
                      </p>
                      <div className="chat-auth-google">
                        <GoogleSignInButton
                          onCredential={handleSellGoogleAuth}
                          onError={(message) => setSellAuthError(message)}
                        />
                      </div>
                      {sellAuthBusy && <p>Confirming and publishing…</p>}
                    </>
                  ) : (
                    <p>
                      Your secure login has expired. Sign out, sign in again,
                      then publish.
                    </p>
                  )}
                  {(sellAuthError || googleSupabaseIssue) && (
                    <div className="chat-send-error" role="alert">
                      <span>{sellAuthError || `Supabase said: ${googleSupabaseIssue}`}</span>
                    </div>
                  )}
                </div>
              )}

              {sellFormError && (
                <div className="sell-form-error">{sellFormError}</div>
              )}

              <div className="sell-modal-footer">
                <button
                  type="button"
                  className="sell-cancel-btn"
                  disabled={isPublishing}
                  onClick={() => closeSellModal()}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="sell-submit-btn"
                  disabled={
                    isPublishing || isScanningPhoto || Boolean(photoPublishBlock)
                  }
                  title={photoPublishBlock || undefined}
                >
                  {isScanningPhoto
                    ? 'Scanning Photo...'
                    : isPublishing
                    ? editingListing
                      ? 'Saving Changes...'
                      : 'Publishing...'
                    : editingListing
                    ? 'Save Changes'
                    : 'Publish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QUICK VIEW & SPECS MODAL */}
      {quickViewProduct && (
        <div
          className="qv-backdrop"
          {...backdropClose(closeQuickView)}
          role="dialog"
          aria-modal="true"
        >
          <div className="qv-modal" onClick={(e) => e.stopPropagation()}>
            <div className="qv-media">
              <div className="qv-badges">
                {quickViewProduct.discountTag && (
                  <span className="badge badge-discount">
                    {quickViewProduct.discountTag}
                  </span>
                )}
              </div>
              {(() => {
                const gallery =
                  Array.isArray(quickViewProduct.images) &&
                  quickViewProduct.images.length > 0
                    ? quickViewProduct.images.slice(0, MAX_LISTING_PHOTOS)
                    : [quickViewProduct.image];
                const total = gallery.length;
                const activeIdx = Math.min(qvImageIndex, total - 1);
                const goTo = (i) => setQvImageIndex((i + total) % total);
                return (
                  <>
                    {/* Drag (mouse or finger) to look left and right across the photo,
                        and keep dragging to move on to the next photo */}
                    <div
                      ref={qvScrollRef}
                      className={`qv-scroller ${qvDragging ? 'dragging' : ''}`}
                      onScroll={(e) => {
                        if (Date.now() < qvIgnoreScrollUntilRef.current) return;
                        setQvImageIndex(qvActiveIndex(e.currentTarget));
                      }}
                      onPointerDown={(e) => {
                        // Fingers scroll natively; the mouse needs this to drag.
                        if (e.pointerType !== 'mouse' || e.button !== 0) return;
                        qvMouseDragRef.current = {
                          x: e.clientX,
                          left: e.currentTarget.scrollLeft
                        };
                        setQvDragging(true);
                        e.currentTarget.setPointerCapture?.(e.pointerId);
                      }}
                      onPointerMove={(e) => {
                        const drag = qvMouseDragRef.current;
                        if (!drag) return;
                        e.currentTarget.scrollLeft = drag.left - (e.clientX - drag.x);
                      }}
                      onPointerUp={() => {
                        qvMouseDragRef.current = null;
                        setQvDragging(false);
                      }}
                      onPointerCancel={() => {
                        qvMouseDragRef.current = null;
                        setQvDragging(false);
                      }}
                    >
                      {gallery.map((src, i) => (
                        <img
                          key={`${i}-${src}`}
                          className="qv-photo"
                          src={src}
                          alt={`${quickViewProduct.name}, photo ${i + 1} of ${total}`}
                          draggable="false"
                        />
                      ))}
                    </div>
                    {total > 1 && (
                      <>
                        <button
                          type="button"
                          className="qv-nav qv-nav-prev"
                          aria-label="Previous photo"
                          onClick={() => goTo(activeIdx - 1)}
                        >
                          ‹
                        </button>
                        <button
                          type="button"
                          className="qv-nav qv-nav-next"
                          aria-label="Next photo"
                          onClick={() => goTo(activeIdx + 1)}
                        >
                          ›
                        </button>
                        <div
                          className="qv-dots"
                          role="tablist"
                          aria-label={`${total} photos`}
                        >
                          {gallery.map((src, i) => (
                            <button
                              key={`${src}-${i}`}
                              type="button"
                              role="tab"
                              aria-selected={i === activeIdx}
                              className={i === activeIdx ? 'active' : ''}
                              aria-label={`Photo ${i + 1} of ${total}`}
                              onClick={() => goTo(i)}
                            />
                          ))}
                        </div>
                      </>
                    )}
                  </>
                );
              })()}
            </div>

            <div className="qv-body">
              <button
                type="button"
                className="qv-close"
                aria-label="Close modal"
                onClick={closeQuickView}
              >
                ✕
              </button>

              <div className="qv-meta">
                <span className="qv-brand">{quickViewProduct.brand}</span>
                <span className="qv-dot">•</span>
                <span className="qv-cat">{quickViewProduct.category}</span>
              </div>

              <h2 className="qv-title">{quickViewProduct.name}</h2>
              <p className="qv-subtitle">{quickViewProduct.subtitle}</p>

              {(() => {
                const qvSeller = getProductSeller(quickViewProduct);
                const qvPhotoAuth = getPhotoAuthenticity(quickViewProduct);
                const canDeleteQv = isListingOwner(
                  quickViewProduct,
                  currentUser
                );
                return (
                  <div className="qv-seller-card">
                    <ProfileImage
                      src={qvSeller.avatar}
                      alt={qvSeller.name}
                      className="qv-seller-avatar"
                      fallback={
                        <div className="qv-seller-initials">
                          {getInitials(qvSeller.name)}
                        </div>
                      }
                    />

                    <div className="qv-seller-details">
                      <div className="qv-seller-top">
                        <button
                          type="button"
                          className="seller-name-link"
                          onClick={() => openSellerProfile(qvSeller)}
                        >
                          <strong>{qvSeller.name}</strong>
                        </button>
                        {qvPhotoAuth ? null : (
                          <span className="qv-verified-seller-pill">
                            VERIFIED SELLER
                          </span>
                        )}
                      </div>
                      <div className="qv-seller-location">
                        <LocationPin /> {qvSeller.location}
                        {qvSeller.listedAt && ` • Listed ${qvSeller.listedAt}`}
                      </div>
                      {qvSeller.bio && (
                        <p className="qv-seller-bio">{qvSeller.bio}</p>
                      )}
                      <button
                        type="button"
                        className="qv-view-profile-link"
                        onClick={() => openSellerProfile(qvSeller)}
                      >
                        View profile →
                      </button>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                        flexShrink: 0
                      }}
                    >
                      {/* The seller does not get a Chat/Inbox button on their own listing */}
                      {!canDeleteQv && (
                        <button
                          type="button"
                          className="qv-chat-seller-btn"
                          onClick={() => openChatWithSeller(quickViewProduct)}
                        >
                          <Message2 color="#ffffff" size={14} />
                          Chat
                        </button>
                      )}

                      {canDeleteQv && (
                        <button
                          type="button"
                          className="qv-edit-listing-btn"
                          onClick={() => openEditListing(quickViewProduct)}
                        >
                          Edit
                        </button>
                      )}

                      {canDeleteQv && (
                        <button
                          type="button"
                          className="qv-delete-listing-btn"
                          onClick={() => {
                            if (
                              window.confirm(
                                `Delete "${quickViewProduct.name}" from the marketplace? This cannot be undone.`
                              )
                            ) {
                              handleDeleteUserListing(quickViewProduct.id);
                            }
                          }}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="qv-rating-price">
                {renderSellerRating(quickViewProduct)}

                <div className="price-box">
                  {quickViewProduct.originalPrice && (
                    <span className="orig-price">
                      {formatPeso(quickViewProduct.originalPrice)}
                    </span>
                  )}
                  <span className="qv-price">{formatPeso(quickViewProduct.price)}</span>
                </div>
              </div>

              <p className="qv-description">
                {quickViewProduct.description}
              </p>

              {quickViewProduct.specs && (
                <div className="qv-specs">
                  <div className="qv-section-label">KEY SPECIFICATIONS</div>
                  <ul>
                    {quickViewProduct.specs
                      .filter(
                        (spec) =>
                          !PHOTO_AUTH_LINE.test(spec) &&
                          !HIDDEN_SPEC_LINE.test(spec)
                      )
                      .map((spec, idx) => (
                      <li key={idx}>
                        <span className="check-icon">✓</span>
                        <span>{spec}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {quickViewProduct.options && (
                <div className="qv-options">
                  <div className="qv-options-head">
                    <span className="qv-section-label">
                      {getOptionTypeName(quickViewProduct.optionLabel)}
                    </span>
                    <span className="qv-selected-val">{selectedOption}</span>
                  </div>

                  <div className="qv-option-pills">
                    {quickViewProduct.options.map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        className={`qv-pill ${
                          selectedOption === opt ? 'active' : ''
                        } ${stockOf(quickViewProduct, opt) <= 0 ? 'sold-out' : ''}`}
                        disabled={stockOf(quickViewProduct, opt) <= 0}
                        title={
                          stockOf(quickViewProduct, opt) <= 0
                            ? `${opt} is sold out`
                            : undefined
                        }
                        onClick={() => {
                          setSelectedOption(opt);
                          setModalQty(1);
                        }}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {(() => {
                const stock = stockOf(quickViewProduct, selectedOption);
                return (
                  <div
                    className={`qv-stock ${
                      stock <= 0 ? 'out' : stock <= 3 ? 'low' : 'ok'
                    }`}
                  >
                    {stock <= 0
                      ? 'Sold out'
                      : stock <= 3
                      ? `Only ${stock} left in stock`
                      : `${stock} in stock`}
                  </div>
                );
              })()}

              <div className="qv-actions">
                <div className="qty-control">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                  >
                    −
                  </button>
                  <span>{modalQty}</span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    disabled={modalQty >= roomToAdd(quickViewProduct, selectedOption)}
                    onClick={() =>
                      setModalQty((q) =>
                        Math.min(
                          q + 1,
                          Math.max(1, roomToAdd(quickViewProduct, selectedOption))
                        )
                      )
                    }
                  >
                    +
                  </button>
                </div>

                <button
                  type="button"
                  className="qv-add-btn"
                  disabled={
                    isOwnListing(quickViewProduct) ||
                    roomToAdd(quickViewProduct, selectedOption) <= 0
                  }
                  onClick={() => {
                    handleRequestAddToBag(
                      quickViewProduct,
                      selectedOption,
                      modalQty,
                      { closeQuickViewOnConfirm: true }
                    );
                  }}
                >
                  {isOwnListing(quickViewProduct)
                    ? 'This is your listing'
                    : stockOf(quickViewProduct, selectedOption) <= 0
                    ? 'Sold out'
                    : roomToAdd(quickViewProduct) <= 0
                    ? 'All available are in your bag'
                    : `Add to Bag — ${formatPeso(quickViewProduct.price * modalQty)}`}
                </button>

                {!isOwnListing(quickViewProduct) && (
                  <button
                    type="button"
                    className={`qv-heart-btn ${
                      hasFav(favorites, quickViewProduct.id) ? 'active' : ''
                    }`}
                    aria-label="Save item"
                    onClick={() => toggleFavorite(quickViewProduct.id)}
                  >
                    {hasFav(favorites, quickViewProduct.id) ? (
                      <Heart solid color="#e11d48" size={20} />
                    ) : (
                      <Heart color="#18181b" size={20} />
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUSTAINABILITY IMPACT MODAL */}
      {showSustainabilityModal && (
        <div
          className="qv-backdrop"
          {...backdropClose(() => setShowSustainabilityModal(false))}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="sustain-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="qv-close"
              aria-label="Close modal"
              onClick={() => setShowSustainabilityModal(false)}
            >
              ✕
            </button>
            <span className="sustain-modal-tag">2026 IMPACT REPORT</span>
            <h2>Circular Footwear Commitment</h2>
            <p>
              We partner directly with verified suppliers and circular footwear
              programs across all major sneaker brands.
            </p>
            <ul>
              <li>✓ 100% post-consumer recycled shipping cartons</li>
              <li>✓ Minimum 40% recycled polyester uppers on featured lines</li>
              <li>
                ✓ Peer-to-peer resale extends the lifecycle of authentic
                sneakers
              </li>
            </ul>
            <button
              type="button"
              className="ryst-pill-btn dark"
              onClick={() => setShowSustainabilityModal(false)}
            >
              GOT IT
            </button>
          </div>
        </div>
      )}

      {/* SHOPPING BAG SLIDE-OVER DRAWER */}
      {showCart && (
        <div
          className="bag-backdrop"
          {...backdropClose(() => setShowCart(false))}
          role="dialog"
          aria-modal="true"
        >
          <aside
            className="bag-drawer"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bag-header">
              <div className="bag-title-group">
                <h2>Shopping Bag</h2>
                <span className="bag-items-pill">{totalItems} items</span>
              </div>
              <button
                type="button"
                className="bag-close-btn"
                aria-label="Close bag"
                onClick={() => setShowCart(false)}
              >
                ✕
              </button>
            </div>

            <div className="bag-shipping-bar">
              <div className="bag-shipping-top">
                {freeShippingRemaining === 0 ? (
                  <span>🎉 You unlocked FREE Express Shipping!</span>
                ) : (
                  <span>
                    Add <strong>₱{formatMoney(freeShippingRemaining)}</strong>{' '}
                    more for FREE shipping
                  </span>
                )}
                <span>{Math.round(shippingProgressPct)}%</span>
              </div>
              <div className="bag-progress-track">
                <div
                  className="bag-progress-fill"
                  style={{ width: `${shippingProgressPct}%` }}
                />
              </div>
            </div>

            <div className="bag-items-scroll">
              {cart.length === 0 ? (
                <div className="bag-empty">
                  <div className="bag-empty-icon">
                    <img src={runningShoesIcon} alt="" />
                  </div>
                  <h3>Your bag is empty</h3>
                  <p>
                    Explore verified sneakers across all brands to add your
                    first pair.
                  </p>
                  <button
                    type="button"
                    className="bag-continue-btn"
                    onClick={() => setShowCart(false)}
                  >
                    Continue Shopping
                  </button>
                </div>
              ) : (
                cart.map((item) => (
                  <div key={item.cartKey} className="bag-item-card">
                    <img
                      src={item.image}
                      alt={item.name}
                      className="bag-item-thumb"
                    />
                    <div className="bag-item-details">
                      <div className="bag-item-top">
                        <span className="bag-item-brand">{item.brand}</span>
                        <button
                          type="button"
                          className="bag-item-remove"
                          onClick={() => removeFromCart(item.cartKey)}
                        >
                          Remove
                        </button>
                      </div>

                      <h4 className="bag-item-name">{item.name}</h4>

                      {item.seller && (
                        <span className="bag-item-seller">
                          Seller: {item.seller.name} ({item.seller.location})
                        </span>
                      )}

                      {item.selectedOption && (
                        <span className="bag-item-variant">
                          {item.selectedOption}
                        </span>
                      )}

                      <div className="bag-item-bottom">
                        <div className="bag-qty-stepper">
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.cartKey, -1)}
                          >
                            −
                          </button>
                          <span>{item.qty}</span>
                          <button
                            type="button"
                            disabled={roomToAdd(item, item.selectedOption) <= 0}
                            title={
                              roomToAdd(item, item.selectedOption) <= 0
                                ? `Only ${stockOf(item, item.selectedOption)} in stock`
                                : undefined
                            }
                            onClick={() => updateCartQty(item.cartKey, 1)}
                          >
                            +
                          </button>
                        </div>

                        <strong>₱{formatMoney(item.price * item.qty)}</strong>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="bag-footer">
                <form className="bag-promo-form" onSubmit={handleApplyPromo}>
                  <input
                    type="text"
                    className="bag-promo-input"
                    value={promoInput}
                    onChange={(e) => setPromoInput(e.target.value)}
                    placeholder="Promo code (try STRIDE20)"
                  />
                  <button type="submit" className="bag-promo-apply">
                    Apply
                  </button>
                </form>

                {promoError && (
                  <div className="bag-promo-error">{promoError}</div>
                )}

                {appliedPromo && (
                  <div className="bag-promo-applied">
                    <span>Code {appliedPromo} applied (20% off)</span>
                    <button
                      type="button"
                      onClick={() => setAppliedPromo('')}
                    >
                      ✕
                    </button>
                  </div>
                )}

                <div className="bag-summary-rows">
                  <div className="bag-summary-row">
                    <span>Subtotal</span>
                    <span>₱{formatMoney(subtotal)}</span>
                  </div>

                  {promoDiscount > 0 && (
                    <div className="bag-summary-row discount">
                      <span>Discount (20%)</span>
                      <span>−₱{formatMoney(promoDiscount)}</span>
                    </div>
                  )}

                  <div className="bag-summary-row">
                    <span>Shipping</span>
                    <span className={shippingFee === 0 ? 'free-ship' : ''}>
                      {shippingFee === 0
                        ? 'FREE'
                        : `₱${formatMoney(shippingFee)}`}
                    </span>
                  </div>
                </div>

                <div className="bag-total-row">
                  <span>Estimated Total</span>
                  <span>₱{formatMoney(grandTotal)}</span>
                </div>

                <button
                  type="button"
                  className="bag-checkout-btn"
                  onClick={() => {
                    // Own listings can't be bought (e.g. added before signing in).
                    const ownItems = cart.filter((item) => isOwnListing(item));
                    if (ownItems.length > 0) {
                      setCart((old) => old.filter((item) => !isOwnListing(item)));
                      setListingToast(
                        `${OWN_LISTING_MSG} Removed "${ownItems[0].name}" from your bag.`
                      );
                      setTimeout(() => setListingToast(''), 5000);
                      return;
                    }
                    if (!currentUser) {
                      setShowCart(false);
                      setAuthModalMode('login');
                      return;
                    }
                    // Go to the checkout sheet with everything in the bag.
                    setShowCart(false);
                    setCartCheckoutItems(cart);
                  }}
                >
                  <span>Proceed to Checkout</span>
                  <span>→</span>
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* GMAIL / GOOGLE API LOGIN & REGISTRATION MODAL */}
      {authModalMode && (
        <AuthModal
          key={authModalMode}
          initialMode={authModalMode}
          registeredUsers={registeredUsers}
          onClose={() => {
            setAuthModalMode(null);
            setPendingOpenSell(false);
            setPendingChatProduct(null);
          }}
          onCompleteAuth={handleCompleteAuth}
          onNotify={(message) => {
            setListingToast(message);
            setTimeout(() => setListingToast(''), 5500);
          }}
          onSupabaseIssue={setGoogleSupabaseIssue}
        />
      )}

      {/* PUBLIC SELLER PROFILE: products, reviews, about */}
      {sellerProfile && (
        <SellerProfileModal
          seller={sellerProfile}
          initialTab={sellerProfileTab}
          currentUser={currentUser}
          reviewsMap={sellerReviewsMap}
          onSubmitReview={handleSubmitReview}
          onDeleteReview={handleDeleteReview}
          onRequireLogin={() => {
            setSellerProfile(null);
            setAuthModalMode('login');
          }}
          products={allProducts.filter(
            (item) => getProductSeller(item).name === sellerProfile.name
          )}
          isOwnProfile={Boolean(
            currentUser &&
              allProducts.some(
                (item) =>
                  getProductSeller(item).name === sellerProfile.name &&
                  isListingOwner(item, currentUser)
              )
          )}
          onClose={() => setSellerProfile(null)}
          onOpenProduct={(item) => {
            setSellerProfile(null);
            openQuickView(item);
          }}
          onChat={(item) => {
            setSellerProfile(null);
            openChatWithSeller(item);
          }}
        />
      )}

      {/* LOGGED-IN GMAIL MEMBER ACCOUNT HUB */}
      {showAccountHub && currentUser && (
        <AccountHubModal
          user={currentUser}
          userListings={userListings.filter((item) =>
            isListingOwner(item, currentUser)
          )}
          initialTab={accountHubTab}
          orders={orders}
          ordersPanel={
            <OrdersHubModal
              embedded
              views={accountOrderViews(currentUser.role)}
              userId={currentUser.id || ''}
              orderDecisions={buildOrderDecisions(chatThreads)}
              chatOrders={buildSellerChatOrders(chatThreads, currentUser.email)}
              onChatOrderDelivery={postOrderDelivery}
              deliveryStates={buildOrderDeliveryStates(chatThreads)}
              deliveryTimes={buildOrderDeliveryTimes(chatThreads)}
              onOrderReceipt={postOrderReceipt}
              onOrderCancelled={returnStockForCancelledOrder}
              onClose={() => setShowAccountHub(false)}
            />
          }
          favoritesCount={favorites.length}
          sellerReviewsMap={sellerReviewsMap}
          allBuyerReviews={allBuyerReviews}
          onClose={() => setShowAccountHub(false)}
          onUpdateProfile={handleUpdateUserProfile}
          onDeleteListing={handleDeleteUserListing}
          onEditListing={openEditListing}
          onOpenSellModal={openSellPortal}
          onSignOut={handleSignOut}
        />
      )}

      {/* OPTIONAL POST-PURCHASE SELLER REVIEW */}
      {purchaseReviewTargets.length > 0 && currentUser && (
        <PurchaseReviewModal
          targets={purchaseReviewTargets}
          onSubmitReview={handleSubmitReview}
          onClose={() => setPurchaseReviewTargets([])}
        />
      )}

      {(checkoutProduct || cartCheckoutItems) && (
        <CheckoutSheet
          product={cartCheckoutItems ? cartCheckoutItems[0] : checkoutProduct}
          cartItems={cartCheckoutItems}
          sizes={
            cartCheckoutItems ? [] : checkoutProduct.options || []
          }
          getStock={(prod, option) => stockOf(prod, option)}
          renderAddressPicker={(value, onChange) => (
            <AddressPicker
              value={value}
              onChange={onChange}
              placeholder="Region, Province, City, Barangay"
            />
          )}
          formatAddress={(a) => formatFullAddress(a, { withPostal: true })}
          onOrderPlaced={async (orders, info) => {
            if (!cartCheckoutItems) {
              const { option, qty } = info;
              // Offer the optional seller review once the buyer leaves the sheet.
              if (currentUser) {
                setCartReviewItems((prev) => [
                  ...prev,
                  { ...checkoutProduct, selectedOption: option, qty }
                ]);
                // Tell the seller in chat so they can accept or cancel.
                postPurchaseMessages(
                  [{ ...checkoutProduct, selectedOption: option, qty }],
                  currentUser,
                  [orders]
                );
              }
              return commitStockForOrder([
                { ...checkoutProduct, selectedOption: option, qty }
              ]);
            }
            // Bag checkout: use up stock, record the order, tell the sellers.
            const placedItems = info.items;
            await commitStockForOrder(placedItems);
            const placedKeys = new Set(placedItems.map((it) => it.cartKey));
            const remaining = cart.filter((it) => !placedKeys.has(it.cartKey));
            setCart(remaining);
            // Partly ordered: drop the ordered items from the sheet so they
            // are not ordered twice when the buyer tries again.
            if (info.partial) {
              setCartCheckoutItems((prev) =>
                prev ? prev.filter((it) => !placedKeys.has(it.cartKey)) : prev
              );
            }
            if (remaining.length === 0) setAppliedPromo('');
            if (currentUser) {
              const total = (orders || []).reduce(
                (sum, o) => sum + Number(o.grand_total || 0),
                0
              );
              setOrders((prev) => [
                {
                  id: Math.floor(100000 + Math.random() * 900000),
                  userEmail: currentUser.email,
                  date: new Date().toLocaleDateString('en-US', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric'
                  }),
                  total: formatMoney(total),
                  items: placedItems
                },
                ...prev
              ]);
              postPurchaseMessages(placedItems, currentUser, orders || []);
              setCartReviewItems((prev) => [...prev, ...placedItems]);
            }
          }}
          profile={
            currentUser
              ? {
                  id: currentUser.id || '',
                  name: currentUser.name || '',
                  phone: currentUser.phone || '',
                  addressObj: currentUser.address || null,
                  address:
                    formatFullAddress(currentUser.address, {
                      withPostal: true
                    }) ||
                    currentUser.location ||
                    ''
                }
              : null
          }
          onRemoveItem={(cartKey) => {
            removeFromCart(cartKey);
            const next = (cartCheckoutItems || []).filter(
              (it) => it.cartKey !== cartKey
            );
            if (next.length === 0) closeCheckoutSheet();
            else setCartCheckoutItems(next);
          }}
          onClose={closeCheckoutSheet}
          onOrderComplete={() => {
            closeCheckoutSheet();
            if (!currentUser) return;
            // Straight to My Orders, which now lives in the Profile.
            setAccountHubTab('orders');
            setShowAccountHub(true);
          }}
        />
      )}

      {pendingBagItem && (
        <div
          className="bag-confirm-overlay"
          {...backdropClose(() => setPendingBagItem(null))}
        >
          <div
            className="bag-confirm-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="bag-confirm-title"
          >
            <button
              type="button"
              className="bag-confirm-close"
              aria-label="Close"
              onClick={() => setPendingBagItem(null)}
            >
              ✕
            </button>
            <h3 id="bag-confirm-title">Confirm Add to Bag</h3>
            <p className="bag-confirm-sub">Add this sneaker to your shopping bag?</p>

            <div className="bag-confirm-item">
              <div className="bag-confirm-media">
                {pendingBagItem.image && (
                  <img
                    src={pendingBagItem.image}
                    alt={pendingBagItem.name || pendingBagItem.title || 'Sneaker'}
                    className="bag-confirm-img"
                  />
                )}
              </div>
              <div className="bag-confirm-details">
                <strong className="bag-confirm-name">
                  {pendingBagItem.name || pendingBagItem.title || 'Sneaker'}
                </strong>
                {(pendingBagItem.subtitle || pendingBagItem.brand) && (
                  <span className="bag-confirm-variant">
                    {pendingBagItem.subtitle || pendingBagItem.brand}
                  </span>
                )}
                <div className="bag-confirm-buy">
                  <div className="bag-confirm-size">
                    <span className="bag-confirm-size-label">
                      {getOptionTypeName(pendingBagItem.optionLabel)}
                    </span>
                    {Array.isArray(pendingBagItem.options) &&
                    pendingBagItem.options.length > 0 ? (
                      <div
                        className="bag-size-options"
                        role="radiogroup"
                        aria-label={getOptionTypeName(pendingBagItem.optionLabel)}
                      >
                        {pendingBagItem.options.map((opt) => {
                          const soldOut = stockOf(pendingBagItem, opt) <= 0;
                          return (
                            <label
                              key={opt}
                              className="bag-size-option"
                              title={soldOut ? `${opt} is sold out` : undefined}
                            >
                              <input
                                type="radio"
                                name="bag-size"
                                value={opt}
                                disabled={soldOut}
                                checked={pendingBagItem.selectedSize === opt}
                                onChange={() =>
                                  setPendingBagItem((cur) =>
                                    cur ? { ...cur, selectedSize: opt } : cur
                                  )
                                }
                              />
                              <span>{opt}</span>
                            </label>
                          );
                        })}
                      </div>
                    ) : (
                      <span className="bag-confirm-size-fixed">
                        {pendingBagItem.selectedSize}
                      </span>
                    )}
                  </div>
                  <div className="bag-confirm-priceblock">
                    <span className="bag-confirm-price">
                      {formatBagPrice(pendingBagItem.price)}
                    </span>
                    {pendingBagItem.pendingQuantity > 1 && (
                      <span className="bag-confirm-qty">
                        Qty: {pendingBagItem.pendingQuantity}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="bag-confirm-footer">
              <div className="bag-confirm-total">
                <span>Total</span>
                <strong>
                  {formatBagPrice(
                    Number(pendingBagItem.price || 0) *
                      Math.max(1, Number(pendingBagItem.pendingQuantity) || 1)
                  )}
                </strong>
              </div>
              <div className="bag-confirm-actions">
                <button
                  type="button"
                  className="bag-btn-cancel"
                  onClick={() => setPendingBagItem(null)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="bag-btn-confirm"
                  onClick={handleConfirmAddToBag}
                >
                  Confirm Add to Bag
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {bagToast && (
        <div className="bag-confirm-toast" role="status">
          {bagToast}
        </div>
      )}

      {currentUser &&
        !checkoutProduct &&
        !quickViewProduct &&
        !showCart &&
        !pendingBagItem &&
        !showAccountHub &&
        !isChatDrawerOpen && (
        <button
          type="button"
          className="floating-circle-btn"
          aria-label={
            totalUnreadChats > 0 ? `Chat (${totalUnreadChats} unread)` : 'Chat'
          }
          title="Chat"
          onClick={openMessagesInbox}
        >
          <Message2 solid color="#111111" size={26} />
          {totalUnreadChats > 0 && (
            <span className="inbox-pill-count">
              {totalUnreadChats > 9 ? '9+' : totalUnreadChats}
            </span>
          )}
        </button>
      )}
    </div>
  );
}