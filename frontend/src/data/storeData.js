// Store catalog, hero slides, collections, and seller reputation data.
// Keep product content here so App.jsx can focus on application behavior.

export const HERO_SHOE_SLIDES = [
  {
    id: 'nike-crimson',
    brandTag: 'NIKE',
    colorName: 'Crimson Red',
    cardTitle: 'Nike Air Max Crimson',
    swatch: '#dc2626',
    accent: '#dc2626',
    bannerBg:
      'radial-gradient(circle at 52% 48%, #fecaca 0%, #f87171 38%, #dc2626 100%)',
    cardGradient:
      'linear-gradient(165deg, #ff7a7a 0%, #ef4444 58%, #dc2626 100%)',
    cardFooterBg: '#b91c1c',
    isLightHero: false,
    headline: 'Step-up Your Stride',
    subcopy: 'Nike Air Max 1 • Crimson Red Edition',
    heroShoeImage:
      'https://images.unsplash.com/photo-1600185365926-3a2ce3cdb9eb?auto=format&fit=crop&w=900&q=90',
    featuredShoe: {
      id: 101,
      brand: 'NIKE',
      name: 'NIKE AIR MAX 1 CRIMSON',
      subtitle: 'Visible Air Cushioning Runner',
      description:
        'Iconic visible heel Air unit paired with breathable white mesh and vibrant crimson-orange suede overlays.',
      specs: [
        'Breathable engineered mesh & suede upper',
        'Visible Max Air heel cushioning unit',
        'Waffle-pattern rubber traction outsole',
        'Padded low-cut collar for daily comfort'
      ],
      price: 140,
      originalPrice: 160,
      optionLabel: 'SELECT SIZE',
      options: ['US 8', 'US 9', 'US 10', 'US 11'],
      category: 'Performance Series',
      image:
        'https://images.unsplash.com/photo-1600185365926-3a2ce3cdb9eb?auto=format&fit=crop&w=800&q=85',
      seller: {
        name: 'Marcus Vance',
        location: 'Manila, Metro Manila',
        bio: 'Verified Air Max collector • Same-day courier or local meetup',
        rating: 4.9,
        reviewsCount: 342
      }
    }
  },
  {
    id: 'nike-cobalt',
    brandTag: 'NIKE',
    colorName: 'Cobalt Blue',
    cardTitle: 'Nike Air Max Cobalt',
    swatch: '#2563eb',
    accent: '#2563eb',
    bannerBg:
      'radial-gradient(circle at 52% 48%, #bfdbfe 0%, #60a5fa 38%, #1d4ed8 100%)',
    cardGradient:
      'linear-gradient(165deg, #56ccf2 0%, #2f80ed 60%, #1d4ed8 100%)',
    cardFooterBg: '#1e40af',
    isLightHero: false,
    headline: 'Step-up Your Stride',
    subcopy: 'Nike Air Max 90 • Cobalt Blue Edition',
    heroShoeImage:
      'https://images.unsplash.com/photo-1515955656352-a1fa3ffcd111?auto=format&fit=crop&w=900&q=90',
    featuredShoe: {
      id: 102,
      brand: 'NIKE',
      name: 'NIKE AIR MAX COBALT',
      subtitle: 'All-Day Street Cushion Trainer',
      description:
        'Monochrome cobalt blue upper with sculpted foam midsole and responsive Air window for effortless urban strides.',
      specs: [
        'Layered synthetic & breathable textile upper',
        'Dual-density foam + Air heel unit',
        'Flex grooves for natural foot motion',
        'Reinforced high-wear rubber outsole'
      ],
      price: 135,
      originalPrice: 160,
      optionLabel: 'SELECT SIZE',
      options: ['US 8', 'US 9', 'US 10', 'US 11'],
      category: 'Performance Series',
      image:
        'https://images.unsplash.com/photo-1515955656352-a1fa3ffcd111?auto=format&fit=crop&w=800&q=85',
      seller: {
        name: 'Marcus Vance',
        location: 'Manila, Metro Manila',
        bio: 'Verified Air Max collector • Same-day courier or local meetup',
        rating: 4.9,
        reviewsCount: 342
      }
    }
  },
  {
    id: 'adidas-solar',
    brandTag: 'ADIDAS',
    colorName: 'Solar Yellow',
    cardTitle: 'Adidas Gazelle Solar',
    swatch: '#eab308',
    accent: '#b45309',
    bannerBg:
      'radial-gradient(circle at 52% 48%, #fef9c3 0%, #fde047 42%, #eab308 100%)',
    cardGradient:
      'linear-gradient(165deg, #fef08a 0%, #facc15 60%, #eab308 100%)',
    cardFooterBg: '#a16207',
    isLightHero: true,
    headline: 'Step-up Your Stride',
    subcopy: 'Adidas Originals • Solar Yellow Edition',
    heroShoeImage:
      'https://images.unsplash.com/photo-1525966222134-fcfa99b8ae77?auto=format&fit=crop&w=900&q=90',
    featuredShoe: {
      id: 103,
      brand: 'ADIDAS',
      name: 'ADIDAS ORIGINALS SOLAR LOW',
      subtitle: 'Heritage Terrace Skate & Street Shoe',
      description:
        'Sunburst yellow suede and canvas construction finished with vulcanized rubber foxing and cloud-soft OrthoLite insole.',
      specs: [
        'Premium solar-dyed suede & canvas upper',
        'OrthoLite cushioned performance sockliner',
        'High-grip vulcanized gum rubber outsole',
        'Classic serrated 3-Stripes detailing'
      ],
      price: 120,
      originalPrice: 145,
      optionLabel: 'SELECT SIZE',
      options: ['US 8', 'US 9', 'US 10', 'US 11'],
      category: 'Limited Edition',
      image:
        'https://images.unsplash.com/photo-1525966222134-fcfa99b8ae77?auto=format&fit=crop&w=800&q=85',
      seller: {
        name: 'Devon Brooks',
        location: 'Davao City, Davao Region',
        bio: 'Classic court & terrace sneaker curator • Fast response',
        rating: 4.8,
        reviewsCount: 264
      }
    }
  },
  {
    id: 'adidas-obsidian',
    brandTag: 'ADIDAS',
    colorName: 'Obsidian Black',
    cardTitle: 'Adidas Ultraboost',
    swatch: '#18181b',
    accent: '#18181b',
    bannerBg:
      'radial-gradient(circle at 52% 48%, #d4d4d8 0%, #52525b 42%, #09090b 100%)',
    cardGradient:
      'linear-gradient(165deg, #9ca3af 0%, #52525b 58%, #27272a 100%)',
    cardFooterBg: '#09090b',
    isLightHero: false,
    headline: 'Step-up Your Stride',
    subcopy: 'Adidas Ultraboost Light • Obsidian Black',
    heroShoeImage:
      'https://images.unsplash.com/photo-1491553895911-0055eca6402d?auto=format&fit=crop&w=900&q=90',
    featuredShoe: {
      id: 104,
      brand: 'ADIDAS',
      name: 'ADIDAS ULTRABOOST OBSIDIAN',
      subtitle: 'High-Energy Return Road Runner',
      description:
        'Sock-like Primeknit upper paired with responsive Boost midsole capsules and Continental rubber wet/dry grip.',
      specs: [
        'Adaptive Primeknit+ forged upper',
        'Lightweight BOOST energy-return midsole',
        'Linear Energy Push torsion system',
        'Continental Rubber all-weather outsole'
      ],
      price: 165,
      originalPrice: 190,
      optionLabel: 'SELECT SIZE',
      options: ['US 8', 'US 9', 'US 10', 'US 11'],
      category: 'Performance Series',
      image:
        'https://images.unsplash.com/photo-1491553895911-0055eca6402d?auto=format&fit=crop&w=800&q=85',
      seller: {
        name: 'Devon Brooks',
        location: 'Davao City, Davao Region',
        bio: 'Classic court & terrace sneaker curator • Fast response',
        rating: 4.8,
        reviewsCount: 264
      }
    }
  },
  {
    id: 'oncloud-emerald',
    brandTag: 'ON CLOUD',
    colorName: 'Emerald Green',
    cardTitle: 'On Cloudmonster',
    swatch: '#16a34a',
    accent: '#15803d',
    bannerBg:
      'radial-gradient(circle at 52% 48%, #dcfce7 0%, #4ade80 38%, #15803d 100%)',
    cardGradient:
      'linear-gradient(165deg, #a3e635 0%, #22c55e 58%, #15803d 100%)',
    cardFooterBg: '#14532d',
    isLightHero: false,
    headline: 'Step-up Your Stride',
    subcopy: 'On Cloudmonster • Emerald Volt Edition',
    heroShoeImage:
      'https://images.unsplash.com/photo-1606107557195-0e29a4b5b4aa?auto=format&fit=crop&w=900&q=90',
    featuredShoe: {
      id: 105,
      brand: 'ON CLOUD',
      name: 'ON CLOUDMONSTER EMERALD',
      subtitle: 'Max-Cushioned CloudTec Road Runner',
      description:
        'Swiss-engineered oversized CloudTec pods and explosive Speedboard propulsion for effortless long-distance bounce.',
      specs: [
        'Max-cushioned Helion superfoam CloudTec',
        'Snappy polypropylene Speedboard',
        'Recycled breathable engineered mesh',
        '6mm heel-to-toe rocker geometry'
      ],
      price: 170,
      originalPrice: 195,
      optionLabel: 'SELECT SIZE',
      options: ['US 8', 'US 9', 'US 10', 'US 11'],
      category: 'Performance Series',
      image:
        'https://images.unsplash.com/photo-1606107557195-0e29a4b5b4aa?auto=format&fit=crop&w=800&q=85',
      seller: {
        name: 'Elena Rostova',
        location: 'Cebu City, Central Visayas',
        bio: 'Running & lifestyle footwear specialist • Original box included',
        rating: 4.9,
        reviewsCount: 289
      }
    }
  },
  {
    id: 'oncloud-pink',
    brandTag: 'ON CLOUD',
    colorName: 'Rose Pink',
    cardTitle: 'On Cloudnova Pink',
    swatch: '#ec4899',
    accent: '#db2777',
    bannerBg:
      'radial-gradient(circle at 52% 48%, #fce7f3 0%, #f472b6 40%, #be185d 100%)',
    cardGradient:
      'linear-gradient(165deg, #f9a8d4 0%, #ec4899 58%, #be185d 100%)',
    cardFooterBg: '#831843',
    isLightHero: false,
    headline: 'Step-up Your Stride',
    subcopy: 'On Cloudnova Form • Rose Pink Edition',
    heroShoeImage:
      'https://images.unsplash.com/photo-1551107696-a4b0c5a0d9a2?auto=format&fit=crop&w=900&q=90',
    featuredShoe: {
      id: 106,
      brand: 'ON CLOUD',
      name: 'ON CLOUDNOVA ROSE PINK',
      subtitle: 'Lightweight CloudTec All-Day Sneaker',
      description:
        'Blush rose knit upper meets zero-gravity CloudTec cushioning and a supportive heel clip for all-day city movement.',
      specs: [
        'Ultra-lightweight recycled polyester mesh',
        'Zero-Gravity foam CloudTec pods',
        'Custom Speedboard for smooth roll-through',
        'Plush microfiber tongue & heel collar'
      ],
      price: 155,
      originalPrice: 180,
      optionLabel: 'SELECT SIZE',
      options: ['US 6', 'US 7', 'US 8', 'US 9', 'US 10'],
      category: 'Limited Edition',
      image:
        'https://images.unsplash.com/photo-1551107696-a4b0c5a0d9a2?auto=format&fit=crop&w=800&q=85',
      seller: {
        name: 'Elena Rostova',
        location: 'Cebu City, Central Visayas',
        bio: 'Running & lifestyle footwear specialist • Original box included',
        rating: 4.9,
        reviewsCount: 289
      }
    }
  }
];

export function shuffleSlides(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export const BEST_SELLERS = [
  {
    id: 1,
    brand: 'NIKE',
    name: 'NIKE AIR MAX 1 CRIMSON',
    subtitle: 'Visible Air unit & breathable white mesh',
    description:
      'Iconic visible heel Air cushioning paired with crisp white mesh and vibrant crimson-orange suede overlays.',
    specs: [
      'Breathable engineered mesh & suede upper',
      'Visible Max Air heel cushioning unit',
      'Waffle-pattern rubber traction outsole',
      'Padded low-cut collar'
    ],
    optionLabel: 'SELECT SIZE',
    options: ['US 7', 'US 8', 'US 9', 'US 10', 'US 11'],
    price: 140,
    badge: 'BEST SELLER',
    category: 'Performance Series',
    image:
      'https://images.unsplash.com/photo-1600185365926-3a2ce3cdb9eb?auto=format&fit=crop&w=800&q=85',
    seller: {
      name: 'Marcus Vance',
      location: 'Manila, Metro Manila',
      bio: 'Verified Air Max collector • Same-day courier or local meetup',
      rating: 4.9,
      reviewsCount: 342
    }
  },
  {
    id: 2,
    brand: 'ON CLOUD',
    name: 'ON CLOUDNOVA ROSE PINK',
    subtitle: 'Zero-gravity CloudTec cushioning in Rose Pink',
    description:
      'Swiss-engineered CloudTec pods meet a soft rose-pink recycled mesh upper for featherlight all-day comfort.',
    specs: [
      'Zero-Gravity foam CloudTec outsole',
      '40% recycled breathable mesh upper',
      'Integrated Speedboard energy return',
      'Weight: 232g'
    ],
    optionLabel: 'SELECT SIZE',
    options: ['US 6', 'US 7', 'US 8', 'US 9', 'US 10'],
    price: 155,
    originalPrice: 180,
    discountTag: 'SALE',
    badge: 'SALE',
    category: 'Limited Edition',
    image:
      'https://images.unsplash.com/photo-1551107696-a4b0c5a0d9a2?auto=format&fit=crop&w=800&q=85',
    seller: {
      name: 'Elena Rostova',
      location: 'Cebu City, Central Visayas',
      bio: 'Running & lifestyle footwear specialist • Original box included',
      rating: 4.9,
      reviewsCount: 289
    }
  },
  {
    id: 3,
    brand: 'ADIDAS',
    name: 'ADIDAS FORUM LOW TRIPLE WHITE',
    subtitle: 'Crisp full-grain leather court classic',
    description:
      'Clean monochrome white leather silhouette with perforated toe box, cushioned EVA midsole, and heritage court grip.',
    specs: [
      'Supple coated leather upper',
      'Breathable perforated forefoot',
      'Cushioned EVA drop-in midsole',
      'Non-marking rubber cup-sole'
    ],
    optionLabel: 'SELECT SIZE',
    options: ['US 7', 'US 8', 'US 9', 'US 10', 'US 11'],
    price: 115,
    badge: 'BEST SELLER',
    category: 'Limited Edition',
    image:
      'https://images.unsplash.com/photo-1608231387042-66d1773070a5?auto=format&fit=crop&w=800&q=85',
    seller: {
      name: 'Devon Brooks',
      location: 'Davao City, Davao Region',
      bio: 'Classic court & terrace sneaker curator • Fast response',
      rating: 4.8,
      reviewsCount: 264
    }
  },
  {
    id: 4,
    brand: 'NIKE',
    name: 'NIKE AIR FORCE 1 PASTEL KIDS',
    subtitle: 'Soft pastel colorblock leather for youth',
    description:
      'Layered pastel pink, sky blue, and buttercream leather panels over classic Nike Air cushioning for active kids.',
    specs: [
      'Durable stitched leather overlays',
      'Encapsulated Nike Air heel cushioning',
      'Padded ankle collar & tongue',
      'Pivot-circle rubber traction sole'
    ],
    optionLabel: 'SELECT YOUTH SIZE',
    options: ['US 1Y', 'US 2Y', 'US 3Y', 'US 4Y', 'US 5Y'],
    price: 76,
    originalPrice: 95,
    discountTag: 'SALE',
    badge: 'SALE',
    category: 'Kids Collection',
    image:
      'https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?auto=format&fit=crop&w=800&q=85',
    seller: {
      name: 'Claire Lin',
      location: 'Makati, Metro Manila',
      bio: 'Youth & family sneaker boutique • 100% deadstock pairs',
      rating: 4.9,
      reviewsCount: 198
    }
  }
];

export const EXTRA_CATALOG_PRODUCTS = [
  {
    id: 5,
    brand: 'ON CLOUD',
    name: 'ON CLOUDMONSTER EMERALD',
    subtitle: 'Max-cushioned Helion superfoam runner',
    description:
      'Our biggest CloudTec pods ever combine with an explosive Speedboard for monster bounce on daily road runs.',
    specs: [
      'Oversized Helion superfoam CloudTec',
      'Snappy polypropylene Speedboard',
      'Recycled engineered mesh upper',
      '6mm heel-to-toe drop'
    ],
    optionLabel: 'SELECT SIZE',
    options: ['US 8', 'US 9', 'US 10', 'US 11'],
    price: 170,
    originalPrice: 195,
    discountTag: '-13% OFF',
    badge: 'SALE',
    category: 'Performance Series',
    image:
      'https://images.unsplash.com/photo-1606107557195-0e29a4b5b4aa?auto=format&fit=crop&w=800&q=85',
    seller: {
      name: 'Elena Rostova',
      location: 'Cebu City, Central Visayas',
      bio: 'Running & lifestyle footwear specialist • Original box included',
      rating: 4.9,
      reviewsCount: 289
    }
  },
  {
    id: 6,
    brand: 'ADIDAS',
    name: 'ADIDAS ULTRABOOST OBSIDIAN',
    subtitle: 'Primeknit+ upper with responsive BOOST',
    description:
      'Engineered with hundreds of fused BOOST capsules and a sock-like Primeknit+ upper for endless energy return.',
    specs: [
      'Adaptive Primeknit+ textile upper',
      'High-rebound BOOST midsole',
      'Linear Energy Push midfoot system',
      'Continental Rubber wet/dry outsole'
    ],
    optionLabel: 'SELECT SIZE',
    options: ['US 8', 'US 9', 'US 10', 'US 11', 'US 12'],
    price: 165,
    badge: 'TOP RATED',
    category: 'Performance Series',
    image:
      'https://images.unsplash.com/photo-1491553895911-0055eca6402d?auto=format&fit=crop&w=800&q=85',
    seller: {
      name: 'Devon Brooks',
      location: 'Davao City, Davao Region',
      bio: 'Classic court & terrace sneaker curator • Fast response',
      rating: 4.8,
      reviewsCount: 264
    }
  },
  {
    id: 7,
    brand: 'NIKE',
    name: 'NIKE REVOLUTION KIDS CRIMSON',
    subtitle: '20% off lightweight everyday youth runner',
    description:
      'Plush foam midsole, breathable crimson mesh, and flexible outsole grooves built for all-day school and play.',
    specs: [
      'Lightweight breathable crimson knit',
      'Soft foam underfoot cushioning',
      'Reinforced toe tip for durability',
      'Flexible traction outsole'
    ],
    optionLabel: 'SELECT YOUTH SIZE',
    options: ['US 1Y', 'US 2Y', 'US 3Y', 'US 4Y'],
    price: 64,
    originalPrice: 80,
    discountTag: '-20% OFF',
    badge: 'KIDS FAVORITE',
    category: 'Kids Collection',
    image:
      'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=800&q=85',
    seller: {
      name: 'Claire Lin',
      location: 'Makati, Metro Manila',
      bio: 'Youth & family sneaker boutique • 100% deadstock pairs',
      rating: 4.9,
      reviewsCount: 198
    }
  },
  {
    id: 8,
    brand: 'ADIDAS',
    name: 'ADIDAS TERREX TRAIL RUNNER',
    subtitle: 'Recycled ripstop & Continental lugged grip',
    description:
      'Built for gravel paths and city parks with abrasion-resistant recycled overlays and responsive Lightstrike EVA.',
    specs: [
      '50% recycled ripstop & suede upper',
      'Lightstrike cushioned trail midsole',
      'High-traction lugged rubber outsole',
      'Gusseted tongue blocks trail grit'
    ],
    optionLabel: 'SELECT SIZE',
    options: ['US 8', 'US 9', 'US 10', 'US 11'],
    price: 145,
    badge: 'ECO EDITION',
    category: 'Performance Series',
    image:
      'https://images.unsplash.com/photo-1587563871167-1ee9c731aefb?auto=format&fit=crop&w=800&q=85',
    seller: {
      name: 'Marcus Vance',
      location: 'Manila, Metro Manila',
      bio: 'Verified Air Max & trail collector • Same-day dispatch',
      rating: 4.9,
      reviewsCount: 342
    }
  },
  {
    id: 9,
    brand: 'ON CLOUD',
    name: 'ON CLOUD 5 KIDS SKY',
    subtitle: 'Speed-lacing slip-on comfort for youth',
    description:
      'Signature On speed-lacing system lets kids slip in and go in seconds with cushioned CloudTec landings.',
    specs: [
      'Zero-tie elastic speed-lacing system',
      'Lightweight CloudTec foam pods',
      'Breathable antimicrobial mesh',
      'Reflective safety accents'
    ],
    optionLabel: 'SELECT YOUTH SIZE',
    options: ['US 1Y', 'US 2Y', 'US 3Y', 'US 4Y'],
    price: 88,
    originalPrice: 110,
    discountTag: '-20% OFF',
    badge: 'KIDS FAVORITE',
    category: 'Kids Collection',
    image:
      'https://images.unsplash.com/photo-1539185441755-769473a23570?auto=format&fit=crop&w=800&q=85',
    seller: {
      name: 'Claire Lin',
      location: 'Makati, Metro Manila',
      bio: 'Youth & family sneaker boutique • 100% deadstock pairs',
      rating: 4.9,
      reviewsCount: 198
    }
  }
];

export const DEFAULT_PRODUCTS = [...BEST_SELLERS, ...EXTRA_CATALOG_PRODUCTS];

// =========================================================
// SELLER / USER REVIEWS DIRECTORY (REPLACES PRODUCT REVIEWS)
// =========================================================
export const INITIAL_SELLER_REVIEWS = {
  'Marcus Vance': [
    {
      id: 'mv-1',
      sellerName: 'Marcus Vance',
      reviewerName: 'Paolo Reyes',
      shoeTitle: 'NIKE AIR MAX 1 CRIMSON',
      rating: 5,
      comment:
        'Legit pair, passed AI legit check and came with original box. Fast meetup in Manila!',
      createdAt: '2 days ago'
    },
    {
      id: 'mv-2',
      sellerName: 'Marcus Vance',
      reviewerName: 'Katrina Lim',
      shoeTitle: 'ADIDAS TERREX TRAIL RUNNER',
      rating: 5,
      comment:
        'Very accommodating seller, sent extra tag and insole photos right away.',
      createdAt: '1 week ago'
    }
  ],
  'Elena Rostova': [
    {
      id: 'er-1',
      sellerName: 'Elena Rostova',
      reviewerName: 'Jules Mendoza',
      shoeTitle: 'ON CLOUDNOVA ROSE PINK',
      rating: 5,
      comment:
        'Super smooth transaction from Cebu. Double-boxed shipping and 100% authentic.',
      createdAt: '3 days ago'
    },
    {
      id: 'er-2',
      sellerName: 'Elena Rostova',
      reviewerName: 'Rina Cruz',
      shoeTitle: 'ON CLOUDMONSTER EMERALD',
      rating: 5,
      comment:
        'Responsive and honest about sizing. Will definitely buy from Elena again!',
      createdAt: '2 weeks ago'
    }
  ],
  'Devon Brooks': [
    {
      id: 'db-1',
      sellerName: 'Devon Brooks',
      reviewerName: 'Carlo Dizon',
      shoeTitle: 'ADIDAS FORUM LOW TRIPLE WHITE',
      rating: 5,
      comment:
        'Easy Davao meetup, crisp deadstock pair as described.',
      createdAt: '4 days ago'
    },
    {
      id: 'db-2',
      sellerName: 'Devon Brooks',
      reviewerName: 'Sam Villanueva',
      shoeTitle: 'ADIDAS ULTRABOOST OBSIDIAN',
      rating: 4,
      comment:
        'Great condition and fair price. Replies fast in chat.',
      createdAt: '3 weeks ago'
    }
  ],
  'Claire Lin': [
    {
      id: 'cl-1',
      sellerName: 'Claire Lin',
      reviewerName: 'Andrea Tan',
      shoeTitle: 'NIKE REVOLUTION KIDS CRIMSON',
      rating: 5,
      comment:
        'Bought for my son—brand new with tags and quick Makati delivery!',
      createdAt: '1 day ago'
    },
    {
      id: 'cl-2',
      sellerName: 'Claire Lin',
      reviewerName: 'Miguel Soriano',
      shoeTitle: 'NIKE AIR FORCE 1 PASTEL KIDS',
      rating: 5,
      comment:
        'Trusted seller! Barcode and stitching checked out 100% real.',
      createdAt: '5 days ago'
    }
  ],
  'SoleSyndicate Partner Hub': [
    {
      id: 'sp-1',
      sellerName: 'SoleSyndicate Partner Hub',
      reviewerName: 'Verified Buyer',
      shoeTitle: 'Partner Storefront Drop',
      rating: 5,
      comment:
        'Official partner warehouse dispatch with buyer protection.',
      createdAt: '1 week ago'
    }
  ]
};

export function getSellerRatingSummary(sellerObj, sellerReviewsMap = INITIAL_SELLER_REVIEWS) {
  const sellerName = sellerObj?.name || 'Verified Seller';
  const userReviews = sellerReviewsMap[sellerName] || [];
  const baseRating = Number(sellerObj?.rating || 0);
  const baseCount = Number(sellerObj?.reviewsCount || 0);

  if (baseCount > 0) {
    const extraSum = userReviews.reduce((sum, r) => sum + Number(r.rating || 0), 0);
    const totalCount = baseCount + userReviews.length;
    const weightedAvg = (baseRating * baseCount + extraSum) / totalCount;
    return {
      rating: weightedAvg.toFixed(1),
      count: totalCount,
      reviews: userReviews
    };
  }

  if (userReviews.length === 0) {
    return { rating: 'New', count: 0, reviews: [] };
  }

  const sum = userReviews.reduce((acc, r) => acc + Number(r.rating || 0), 0);
  return {
    rating: (sum / userReviews.length).toFixed(1),
    count: userReviews.length,
    reviews: userReviews
  };
}

export const COLLECTIONS = [
  {
    id: 'Performance Series',
    label: 'PERFORMANCE SERIES',
    image:
      'https://images.unsplash.com/photo-1600185365926-3a2ce3cdb9eb?auto=format&fit=crop&w=900&q=85'
  },
  {
    id: 'Limited Edition',
    label: 'LIMITED EDITION',
    image:
      'https://images.unsplash.com/photo-1551107696-a4b0c5a0d9a2?auto=format&fit=crop&w=900&q=85'
  },
  {
    id: 'Kids Collection',
    label: 'KIDS COLLECTION',
    image:
      'https://images.unsplash.com/photo-1595950653106-6c9ebd614d3a?auto=format&fit=crop&w=900&q=85'
  }
];

export const SELLER_TESTIMONIALS = [
  {
    id: 1,
    theme: 'dark',
    title: '"TRUSTED SELLERS & FAST MEETUPS"',
    body: '"Bought my Air Max 1 Crimson from Marcus Vance—checked his seller reviews first, met up in Manila, and the pair passed AI legit check cleanly."',
    author: 'PAOLO REYES • REVIEWED MARCUS VANCE (★ 5.0)'
  },
  {
    id: 2,
    theme: 'light',
    title: '"VERIFIED COMMUNITY REPUTATION"',
    body: '"Elena Rostova packed my On Cloudnova double-boxed from Cebu. Seeing real buyer reviews on every seller profile makes buying stress-free."',
    author: 'JULES MENDOZA • REVIEWED ELENA ROSTOVA (★ 5.0)'
  },
  {
    id: 3,
    theme: 'dark',
    title: '"SMOOTH CHAT & HONEST LISTINGS"',
    body: '"Messaged Devon Brooks directly on the listing, checked his 260+ seller reviews, and picked up my Ultraboosts the same afternoon."',
    author: 'CARLO DIZON • REVIEWED DEVON BROOKS (★ 4.8)'
  },
  {
    id: 4,
    theme: 'light',
    title: '"GREAT FOR FAMILY SNEAKER DROPS"',
    body: '"Claire Lin has awesome ratings from other parents. Ordered kids pairs in Makati and everything arrived deadstock with tags."',
    author: 'ANDREA TAN • REVIEWED CLAIRE LIN (★ 4.9)'
  }
];

export const CUSTOMER_REVIEWS = SELLER_TESTIMONIALS;

export const CATEGORIES = [
  'All',
  'Performance Series',
  'Limited Edition',
  'Kids Collection'
];

export const AVAILABLE_SHOE_SIZES = [
  'US 6',
  'US 7',
  'US 8',
  'US 9',
  'US 10',
  'US 11',
  'US 12'
];

export const QUICK_CHAT_PROMPTS = [
  'Is this still available?',
  'Can we do a local meetup?',
  'Is the price negotiable?',
  'Does it include the original box?'
];

export const DEFAULT_SHOE_PREVIEW =
  'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=800&q=85';

// =========================================================
// FREE LIVE SHOE STORE API CONNECTOR (DUMMYJSON + FALLBACK)
// =========================================================
export async function fetchFreeShoeCatalog() {
  const endpoints = [
    'https://dummyjson.com/products/category/mens-shoes',
    'https://dummyjson.com/products/category/womens-shoes'
  ];

  try {
    const responses = await Promise.all(
      endpoints.map((url) =>
        fetch(url).then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
      )
    );

    const rawItems = responses.flatMap((data) => data.products || []);

    return rawItems.map((item) => {
      const discountPct = Math.round(item.discountPercentage || 0);
      const roundedPrice = Math.max(45, Math.round(item.price));
      const originalPrice =
        discountPct >= 5
          ? Math.round(roundedPrice / (1 - discountPct / 100))
          : undefined;

      return {
        id: `api_shoe_${item.id}`,
        brand: (item.brand || 'SNEAKER').toUpperCase(),
        name: item.title.toUpperCase(),
        subtitle:
          item.tags?.map((t) => t.toUpperCase()).join(' • ') ||
          'Verified Partner Storefront Pair',
        description: item.description,
        specs: [
          `Available Stock: ${item.stock} pairs ready to ship`,
          item.warrantyInformation || '100% Authenticity & Buyer Protection',
          item.shippingInformation || 'Ships in 1–2 business days'
        ],
        optionLabel: 'SELECT SIZE',
        options:
          item.category === 'womens-shoes'
            ? ['US 6', 'US 7', 'US 8', 'US 9', 'US 10']
            : ['US 8', 'US 9', 'US 10', 'US 11', 'US 12'],
        price: roundedPrice,
        originalPrice,
        discountTag: discountPct >= 5 ? `-${discountPct}% OFF` : undefined,
        badge: item.rating >= 4.5 ? 'PARTNER DROP' : 'IN STOCK',
        category:
          item.category === 'womens-shoes'
            ? 'Limited Edition'
            : 'Performance Series',
        image: item.thumbnail || item.images?.[0] || DEFAULT_SHOE_PREVIEW,
        seller: {
          name: 'SoleSyndicate Partner Hub',
          location: 'Verified Global Warehouse',
          bio: 'Official partner catalog feed • Instant dispatch',
          rating: Number((item.rating || 4.8).toFixed(1)),
          reviewsCount: item.reviews?.length || 64
        }
      };
    });
  } catch (err) {
    console.warn('Free shoe API unavailable, using local catalog only:', err);
    return [];
  }
}