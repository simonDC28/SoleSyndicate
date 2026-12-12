import { DEFAULT_SHOE_PREVIEW } from '../data/storeData';

const RAPIDAPI_KEY = (import.meta.env.VITE_RAPIDAPI_KEY || '').trim();
const RAPIDAPI_HOST =
  (import.meta.env.VITE_RAPIDAPI_HOST || '').trim() ||
  'the-sneaker-database.p.rapidapi.com';
const APIFY_TOKEN = (import.meta.env.VITE_APIFY_TOKEN || '').trim();

// 1. THE SNEAKER DATABASE (RapidAPI) — Fetches ALL brands/shoes if brand is omitted
export async function fetchSneakerDatabaseDrops(brand = '', limit = 40) {
  if (!RAPIDAPI_KEY) return [];

  try {
    const brandParam = brand ? `&brand=${encodeURIComponent(brand)}` : '';
    const url = `https://${RAPIDAPI_HOST}/sneakers?limit=${limit}${brandParam}`;
    const res = await fetch(url, {
      headers: {
        'X-RapidAPI-Key': RAPIDAPI_KEY,
        'X-RapidAPI-Host': RAPIDAPI_HOST
      }
    });
    if (!res.ok) throw new Error(`SneakerDB HTTP ${res.status}`);
    const data = await res.json();

    return (data.results || [])
      .filter((item) => item.image?.original || item.image?.small)
      .map((item) => ({
        id: `sdb_${item.id}`,
        brand: (item.brand || brand || 'SNEAKER').toUpperCase(),
        name: (item.name || item.title || 'AUTHENTIC SNEAKER').toUpperCase(),
        subtitle: `${item.colorway || 'Official Release'} • SKU: ${
          item.sku || 'N/A'
        }`,
        description:
          item.story ||
          `Authentic ${item.brand || ''} ${item.silhouette || ''} release (${
            item.releaseYear || '2026'
          }).`,
        specs: [
          `Style Code / SKU: ${item.sku || 'Verified'}`,
          `Colorway: ${item.colorway || 'Standard'}`,
          `Release Date: ${item.releaseDate || 'Archive Release'}`,
          '100% Authentic Verified Catalog Entry'
        ],
        optionLabel: 'SELECT SIZE',
        options: ['US 7', 'US 8', 'US 8.5', 'US 9', 'US 9.5', 'US 10', 'US 11', 'US 12'],
        price: Number(item.retailPrice) || 150,
        badge: 'AUTHENTIC DROP',
        rating: 4.9,
        reviews: 128,
        category:
          Number(item.retailPrice) >= 170
            ? 'Limited Edition'
            : 'Performance Series',
        image:
          item.image?.original ||
          item.image?.small ||
          item.image?.thumbnail ||
          DEFAULT_SHOE_PREVIEW,
        seller: {
          name: 'SoleSyndicate Archive',
          location: 'Verified Global Vault',
          bio: 'Official Sneaker Database catalog feed'
        }
      }));
  } catch (err) {
    console.warn('The Sneaker Database skipped:', err.message);
    return [];
  }
}

// SoleSyndicate sells sneakers, so partner items that are not sneakers (heels, pumps,
// slippers, sandals, boots, cleats...) are left out of the store.
const NON_SNEAKER_RE =
  /\b(cleats?|heels?|pumps?|slippers?|sandals?|flip[- ]?flops?|boots?|stilettos?|wedges?|loafers?|women'?s)\b/i;
const isSneakerItem = (text) => !NON_SNEAKER_RE.test(String(text || ''));

// 2. DUMMYJSON — Fetches men's shoes and a keyword search for "shoe" (the women's heels
// category is skipped on purpose; see NON_SNEAKER_RE above)
export async function fetchDummyJsonShoes() {
  const urls = [
    'https://dummyjson.com/products/category/mens-shoes?limit=0',
    'https://dummyjson.com/products/search?q=shoe&limit=0'
  ];

  try {
    const pages = await Promise.all(
      urls.map((u) => fetch(u).then((r) => (r.ok ? r.json() : { products: [] })))
    );

    // Deduplicate products across all 3 endpoints
    const seen = new Set();
    const products = pages
      .flatMap((p) => p.products || [])
      .filter((item) => {
        if (seen.has(item.id)) return false;
        seen.add(item.id);
        return true;
      })
      // no women's category, heels, slippers, cleats...
      .filter(
        (item) =>
          item.category !== 'womens-shoes' &&
          isSneakerItem(`${item.title} ${(item.tags || []).join(' ')}`)
      );

    return products.map((item) => {
      const discount = Math.round(item.discountPercentage || 0);
      const price = Math.max(55, Math.round(item.price));
      const originalPrice =
        discount >= 5 ? Math.round(price / (1 - discount / 100)) : undefined;

      return {
        id: `djson_${item.id}`,
        brand: (item.brand || 'SNEAKER').toUpperCase(),
        name: item.title.toUpperCase(),
        subtitle: item.tags?.join(' • ').toUpperCase() || 'Daily Footwear',
        description: item.description,
        specs: [
          `Storefront Rating: ${item.rating} / 5`,
          `Available Stock: ${item.stock} pairs`,
          item.shippingInformation || 'Fast Express Dispatch',
          item.warrantyInformation || 'Buyer Protection Included'
        ],
        optionLabel: 'SELECT SIZE',
        options:
          item.category === 'womens-shoes'
            ? ['US 6', 'US 7', 'US 8', 'US 9', 'US 10']
            : ['US 8', 'US 9', 'US 10', 'US 11', 'US 12'],
        price,
        originalPrice,
        discountTag: discount >= 5 ? `-${discount}% OFF` : undefined,
        badge: 'IN STOCK',
        rating: Number((item.rating || 4.8).toFixed(1)),
        reviews: item.reviews?.length || 42,
        category:
          item.category === 'womens-shoes'
            ? 'Limited Edition'
            : 'Performance Series',
        image: item.thumbnail || item.images?.[0] || DEFAULT_SHOE_PREVIEW,
        seller: {
          name: 'Partner Retail Hub',
          location: 'Manila Dispatch Center',
          bio: 'Verified retail partner inventory'
        }
      };
    });
  } catch (err) {
    console.warn('DummyJSON skipped:', err.message);
    return [];
  }
}

// 3. PLATZI FAKE STORE API — Fetches ALL Shoes (categoryId=4)
export async function fetchPlatziShoes(limit = 50) {
  try {
    const res = await fetch(
      `https://api.escuelajs.co/api/v1/products/?categoryId=4&offset=0&limit=${limit}`
    );
    if (!res.ok) throw new Error(`Platzi HTTP ${res.status}`);
    const items = await res.json();

    return (Array.isArray(items) ? items : [])
      .filter((item) => item.images?.[0]?.startsWith('http'))
      .map((item) => {
        const cleanImg = item.images[0].replace(/["[\]]/g, '');
        return {
          id: `platzi_${item.id}`,
          brand: 'STREETWEAR',
          name: item.title.toUpperCase(),
          subtitle: 'Multi-Angle Gallery Edition',
          description: item.description,
          specs: [
            'Curated lifestyle & terrace silhouette',
            'Cushioned everyday midsole',
            'Verified partner fulfillment'
          ],
          optionLabel: 'SELECT SIZE',
          options: ['US 7', 'US 8', 'US 9', 'US 10', 'US 11'],
          price: Math.max(60, Math.min(240, Number(item.price) || 110)),
          badge: 'NEW ARRIVAL',
          rating: 4.7,
          reviews: 35,
          category: 'Limited Edition',
          image: cleanImg || DEFAULT_SHOE_PREVIEW,
          seller: {
            name: 'Platzi Footwear Studio',
            location: 'Cebu Logistics Hub',
            bio: 'Direct studio footwear partner'
          }
        };
      });
  } catch (err) {
    console.warn('Platzi API skipped:', err.message);
    return [];
  }
}

// 4. STOCKX / GOAT RESALE ESTIMATOR (Apify Free Credits)
export async function fetchResaleMarketEstimate(sneakerQuery) {
  if (!APIFY_TOKEN || !sneakerQuery?.trim()) return null;

  try {
    const res = await fetch(
      `https://api.apify.com/v2/acts/pintostudio~stockx-product-scraper/run-sync-get-dataset-items?token=${APIFY_TOKEN}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          searchQuery: sneakerQuery.trim(),
          maxItems: 1
        })
      }
    );
    if (!res.ok) return null;
    const results = await res.json();
    const top = results?.[0];
    if (!top) return null;

    return {
      title: top.title || sneakerQuery,
      sku: top.styleId || '',
      lowestAsk: top.market?.lowestAsk || top.price || null,
      highestBid: top.market?.highestBid || null,
      lastSale: top.market?.lastSale || null,
      image: top.media?.imageUrl || ''
    };
  } catch {
    return null;
  }
}

// MASTER LOADER: Pulls ALL shoes across every connected source
// Products we never show in the store (matched on "BRAND NAME", any capitals).
// To hide another one, add a line with part of its name.
const HIDDEN_PRODUCTS = [/sports sneakers off white\s*&\s*red/i];

export function isHiddenProduct(item) {
  const text = `${item?.brand || ''} ${item?.name || ''}`;
  return HIDDEN_PRODUCTS.some((re) => re.test(text));
}

export async function loadAllExternalSneakers() {
  const [allDbDrops, dummyShoes, platziShoes] = await Promise.all([
    fetchSneakerDatabaseDrops('', 40),
    fetchDummyJsonShoes(),
    fetchPlatziShoes(50)
  ]);

  // Safety net for every source: keep sneakers only.
  return [...allDbDrops, ...dummyShoes, ...platziShoes].filter(
    (item) =>
      isSneakerItem(`${item.name} ${item.subtitle || ''}`) &&
      !isHiddenProduct(item)
  );
}