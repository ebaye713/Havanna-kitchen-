import type {
  Category,
  DeliveryZone,
  FaqItem,
  GalleryItem,
  MenuItem,
  Offer,
  OperatingHour,
  Review,
  SiteSettings,
} from '../types';

// Exact paths generated in this session's single batch
export const IMAGES = {
  hero: '/src/assets/images/hero_nigerian_feast_1798662795676.jpg',
  jollof: '/src/assets/images/dish_jollof_chicken_1798662795376.jpg',
  afang: '/src/assets/images/dish_afang_swallow_1798662795307.jpg',
  suya: '/src/assets/images/dish_grilled_suya_1798662796546.jpg',
  pepperSoup: '/src/assets/images/dish_pepper_soup_1798662796660.jpg',
  interior: '/src/assets/images/restaurant_interior_warm_1798662797497.jpg',
} as const;

export const SITE_SETTINGS: SiteSettings = {
  businessName: "Havanna's KITCHEN",
  tagline: 'Warm Cross River hospitality, cooked fresh to order.',
  city: 'Ikom',
  state: 'Cross River State',
  country: 'Nigeria',
  addressPlaceholder: '[Placeholder: Street address & landmark in Ikom — edit in Admin]',
  phonePlaceholder: '[Placeholder: +234 XXX XXX XXXX — edit in Admin]',
  whatsappPlaceholder: '[Placeholder: WhatsApp order line — edit in Admin]',
  emailPlaceholder: '[Placeholder: hello@havannaskitchen.example — edit in Admin]',
  mapNotePlaceholder: '[Placeholder: Verified Google Maps pin to be added in Admin]',
  developerBrand: 'Ebastech',
  isPlaceholder: true,
};

export const OPERATING_HOURS: OperatingHour[] = [
  { dayOfWeek: 0, dayLabel: 'Sunday', openTime: '12:00 PM', closeTime: '9:00 PM', isClosed: false, isPlaceholder: true },
  { dayOfWeek: 1, dayLabel: 'Monday', openTime: '10:00 AM', closeTime: '9:00 PM', isClosed: false, isPlaceholder: true },
  { dayOfWeek: 2, dayLabel: 'Tuesday', openTime: '10:00 AM', closeTime: '9:00 PM', isClosed: false, isPlaceholder: true },
  { dayOfWeek: 3, dayLabel: 'Wednesday', openTime: '10:00 AM', closeTime: '9:00 PM', isClosed: false, isPlaceholder: true },
  { dayOfWeek: 4, dayLabel: 'Thursday', openTime: '10:00 AM', closeTime: '9:30 PM', isClosed: false, isPlaceholder: true },
  { dayOfWeek: 5, dayLabel: 'Friday', openTime: '10:00 AM', closeTime: '10:00 PM', isClosed: false, isPlaceholder: true },
  { dayOfWeek: 6, dayLabel: 'Saturday', openTime: '10:00 AM', closeTime: '10:00 PM', isClosed: false, isPlaceholder: true },
];

export const CATEGORIES: Category[] = [
  {
    id: 'cat-soups',
    slug: 'soups-swallows',
    name: 'Soups & Swallows',
    shortNote: 'Cross River classics',
    imageUrl: IMAGES.afang,
  },
  {
    id: 'cat-rice',
    slug: 'rice-dishes',
    name: 'Rice Dishes',
    shortNote: 'Smoky & aromatic',
    imageUrl: IMAGES.jollof,
  },
  {
    id: 'cat-grills',
    slug: 'grills-suya',
    name: 'Grills & Suya',
    shortNote: 'Flame-kissed cuts',
    imageUrl: IMAGES.suya,
  },
  {
    id: 'cat-pepper-soups',
    slug: 'pepper-soups',
    name: 'Pepper Soups',
    shortNote: 'Slow-simmered broths',
    imageUrl: IMAGES.pepperSoup,
  },
  {
    id: 'cat-small-chops',
    slug: 'small-chops',
    name: 'Small Chops',
    shortNote: 'Shareable starters',
  },
  {
    id: 'cat-drinks',
    slug: 'drinks',
    name: 'Drinks',
    shortNote: 'Chilled house blends',
  },
];

export const MENU_ITEMS: MenuItem[] = [
  {
    id: 'item-jollof-chicken',
    categorySlug: 'rice-dishes',
    categoryName: 'Rice Dishes',
    slug: 'smoky-jollof-grilled-chicken',
    name: 'Smoky Jollof & Char-Grilled Chicken',
    shortDescription: 'Firewood-style jollof rice, herb-marinated chicken quarter, and sweet fried plantain.',
    fullDescription:
      'Long-grain rice slow-cooked in a roasted tomato, bell pepper, and scotch bonnet reduction for that unmistakable smoky finish. Paired with a flame-seared chicken quarter and golden dodo slices.',
    priceKobo: 580000,
    imageUrl: IMAGES.jollof,
    imageFallbackLabel: 'Jollof Rice',
    isPopular: true,
    isFeatured: true,
    isAvailable: true,
    spiceLevel: 'Medium',
    prepTimeMin: 20,
    isSample: true,
    modifierGroups: [
      {
        id: 'mod-jollof-size',
        name: 'Portion Size',
        required: true,
        multiple: false,
        options: [
          { id: 'opt-std', label: 'Regular Plate', priceDeltaKobo: 0 },
          { id: 'opt-lrg', label: 'Large Plate', priceDeltaKobo: 200000 },
        ],
      },
      {
        id: 'mod-jollof-extras',
        name: 'Add Extras',
        required: false,
        multiple: true,
        options: [
          { id: 'opt-dodo', label: 'Extra Fried Plantain', priceDeltaKobo: 120000 },
          { id: 'opt-coleslaw', label: 'Creamy Coleslaw', priceDeltaKobo: 90000 },
          { id: 'opt-sauce', label: 'Side Pepper Sauce', priceDeltaKobo: 60000 },
        ],
      },
    ],
  },
  {
    id: 'item-afang-pounded',
    categorySlug: 'soups-swallows',
    categoryName: 'Soups & Swallows',
    slug: 'cross-river-afang-soup',
    name: 'Cross River Afang Soup & Swallow',
    shortDescription: 'Rich leafy afang & waterleaf soup with slow-braised beef, stockfish, and your choice of swallow.',
    fullDescription:
      'A celebrated Cross River staple prepared with freshly shredded afang leaves, tender waterleaf, palm oil, seasoned beef, stockfish, and traditional spices. Served piping hot with your preferred swallow.',
    priceKobo: 650000,
    imageUrl: IMAGES.afang,
    imageFallbackLabel: 'Afang Soup',
    isPopular: true,
    isFeatured: true,
    isAvailable: true,
    spiceLevel: 'Mild',
    prepTimeMin: 25,
    isSample: true,
    modifierGroups: [
      {
        id: 'mod-afang-swallow',
        name: 'Choose Your Swallow',
        required: true,
        multiple: false,
        options: [
          { id: 'opt-pyam', label: 'Pounded Yam', priceDeltaKobo: 0 },
          { id: 'opt-garri', label: 'Yellow Garri (Eba)', priceDeltaKobo: 0 },
          { id: 'opt-fufu', label: 'Smooth Fufu', priceDeltaKobo: 0 },
          { id: 'opt-semo', label: 'Semovita', priceDeltaKobo: 0 },
        ],
      },
      {
        id: 'mod-afang-protein',
        name: 'Extra Protein',
        required: false,
        multiple: true,
        options: [
          { id: 'opt-beef', label: 'Extra Braised Beef', priceDeltaKobo: 180000 },
          { id: 'opt-fish', label: 'Smoked Catfish Piece', priceDeltaKobo: 220000 },
        ],
      },
    ],
  },
  {
    id: 'item-beef-suya',
    categorySlug: 'grills-suya',
    categoryName: 'Grills & Suya',
    slug: 'spiced-beef-suya-platter',
    name: 'Spiced Beef Suya Platter',
    shortDescription: 'Tender beef strips rubbed in roasted peanut yaji, grilled over open flame with red onions.',
    fullDescription:
      'Thinly sliced prime beef marinated overnight in our house yaji spice blend, char-grilled to order, and served on warm timber with crisp red onion rings, ripe tomato wedges, and extra ground pepper spice.',
    priceKobo: 480000,
    imageUrl: IMAGES.suya,
    imageFallbackLabel: 'Beef Suya',
    isPopular: true,
    isFeatured: true,
    isAvailable: true,
    spiceLevel: 'Hot',
    prepTimeMin: 18,
    isSample: true,
    modifierGroups: [
      {
        id: 'mod-suya-spice',
        name: 'Spice Preference',
        required: true,
        multiple: false,
        options: [
          { id: 'opt-mild', label: 'Light Yaji (Mild)', priceDeltaKobo: 0 },
          { id: 'opt-med', label: 'House Standard (Medium)', priceDeltaKobo: 0 },
          { id: 'opt-hot', label: 'Extra Pepper (Hot)', priceDeltaKobo: 0 },
        ],
      },
      {
        id: 'mod-suya-side',
        name: 'Add Side',
        required: false,
        multiple: true,
        options: [
          { id: 'opt-yamfries', label: 'Crispy Yam Chips', priceDeltaKobo: 150000 },
          { id: 'opt-plantain-suya', label: 'Roasted Plantain', priceDeltaKobo: 120000 },
        ],
      },
    ],
  },
  {
    id: 'item-goat-peppersoup',
    categorySlug: 'pepper-soups',
    categoryName: 'Pepper Soups',
    slug: 'goat-meat-pepper-soup',
    name: 'Aromatic Goat Meat Pepper Soup',
    shortDescription: 'Slow-simmered golden broth with bone-in goat meat, scent leaf, and warm native spices.',
    fullDescription:
      'Comforting and deeply fragrant, simmered with hand-ground calabash nutmeg, uziza, fresh scent leaves, and tender goat meat cuts. Ideal on cool evenings or as a vibrant starter.',
    priceKobo: 520000,
    imageUrl: IMAGES.pepperSoup,
    imageFallbackLabel: 'Pepper Soup',
    isPopular: true,
    isFeatured: false,
    isAvailable: true,
    spiceLevel: 'Hot',
    prepTimeMin: 22,
    isSample: true,
    modifierGroups: [
      {
        id: 'mod-ps-pairing',
        name: 'Pair With',
        required: false,
        multiple: true,
        options: [
          { id: 'opt-boiled-yam', label: 'Boiled Yam Cubes', priceDeltaKobo: 100000 },
          { id: 'opt-agidi', label: 'Wrapped Agidi', priceDeltaKobo: 80000 },
        ],
      },
    ],
  },
  {
    id: 'item-edikang-ikong',
    categorySlug: 'soups-swallows',
    categoryName: 'Soups & Swallows',
    slug: 'edikang-ikong-soup',
    name: 'Edikang Ikong & Swallow',
    shortDescription: 'Vibrant fluted pumpkin and waterleaf soup layered with assorted meats and dried fish.',
    fullDescription:
      'A hearty vegetable classic celebrating southern Nigerian kitchens, loaded with ugwu leaves, waterleaf, crayfish, and rich proteins. Served with your choice of freshly prepared swallow.',
    priceKobo: 680000,
    imageFallbackLabel: 'Edikang Ikong',
    isPopular: false,
    isFeatured: true,
    isAvailable: true,
    spiceLevel: 'Mild',
    prepTimeMin: 25,
    isSample: true,
    modifierGroups: [
      {
        id: 'mod-edik-swallow',
        name: 'Choose Your Swallow',
        required: true,
        multiple: false,
        options: [
          { id: 'opt-e-pyam', label: 'Pounded Yam', priceDeltaKobo: 0 },
          { id: 'opt-e-eba', label: 'Garri (Eba)', priceDeltaKobo: 0 },
          { id: 'opt-e-fufu', label: 'Fufu', priceDeltaKobo: 0 },
        ],
      },
    ],
  },
  {
    id: 'item-fried-rice-turkey',
    categorySlug: 'rice-dishes',
    categoryName: 'Rice Dishes',
    slug: 'herb-fried-rice-peppered-turkey',
    name: 'Herb Fried Rice & Peppered Turkey',
    shortDescription: 'Golden stir-fried rice tossed with crisp sweetcorn, carrots, green beans, and spiced turkey.',
    fullDescription:
      'Aromatic rice tossed lightly over high heat with garden vegetables and diced liver, accompanied by a generous cut of glazed peppered turkey and sweet fried plantain.',
    priceKobo: 640000,
    imageFallbackLabel: 'Fried Rice',
    isPopular: true,
    isFeatured: false,
    isAvailable: true,
    spiceLevel: 'Medium',
    prepTimeMin: 20,
    isSample: true,
    modifierGroups: [
      {
        id: 'mod-fr-extra',
        name: 'Add Extras',
        required: false,
        multiple: true,
        options: [
          { id: 'opt-fr-dodo', label: 'Extra Fried Plantain', priceDeltaKobo: 120000 },
          { id: 'opt-fr-salad', label: 'Garden Coleslaw', priceDeltaKobo: 90000 },
        ],
      },
    ],
  },
  {
    id: 'item-small-chops-box',
    categorySlug: 'small-chops',
    categoryName: 'Small Chops',
    slug: 'house-small-chops-box',
    name: 'House Small Chops Platter',
    shortDescription: 'Warm puff-puff, crispy samosas, spring rolls, and peppered gizzard skewers for sharing.',
    fullDescription:
      'A generous sharing tray crafted for small gatherings and pre-dinner bites. Freshly fried upon order and served with a tangy house dipping sauce.',
    priceKobo: 450000,
    imageFallbackLabel: 'Small Chops',
    isPopular: false,
    isFeatured: false,
    isAvailable: true,
    spiceLevel: 'Mild',
    prepTimeMin: 15,
    isSample: true,
    modifierGroups: [
      {
        id: 'mod-sc-size',
        name: 'Box Size',
        required: true,
        multiple: false,
        options: [
          { id: 'opt-sc-2', label: 'For Two', priceDeltaKobo: 0 },
          { id: 'opt-sc-4', label: 'Sharing Box (4–5 guests)', priceDeltaKobo: 550000 },
        ],
      },
    ],
  },
  {
    id: 'item-zobo-ginger',
    categorySlug: 'drinks',
    categoryName: 'Drinks',
    slug: 'chilled-spiced-zobo',
    name: 'Chilled Spiced Hibiscus (Zobo)',
    shortDescription: 'Slow-brewed hibiscus infusion brightened with fresh pineapple peel, ginger, and clove.',
    fullDescription:
      'Naturally brewed in-house daily and served ice cold with zero artificial colors. Refreshingly tart and subtly sweetened to balance spiced grills and rich soups.',
    priceKobo: 150000,
    imageFallbackLabel: 'Spiced Zobo',
    isPopular: true,
    isFeatured: false,
    isAvailable: true,
    spiceLevel: 'None',
    prepTimeMin: 5,
    dietaryNote: 'Non-alcoholic',
    isSample: true,
    modifierGroups: [
      {
        id: 'mod-zobo-size',
        name: 'Bottle Size',
        required: true,
        multiple: false,
        options: [
          { id: 'opt-500ml', label: '500ml Bottle', priceDeltaKobo: 0 },
          { id: 'opt-1l', label: '1 Litre Carafe', priceDeltaKobo: 130000 },
        ],
      },
    ],
  },
];

export const CURRENT_OFFER: Offer = {
  id: 'offer-sample-1',
  title: 'Midweek Table & Takeout Pairing',
  summary:
    'Enjoy 10% off qualifying rice and grill orders above ₦12,000. Replace this sample promotion and discount rules from the Admin Dashboard.',
  code: 'SAMPLE10',
  validLabel: 'Sample Offer · Tue–Thu',
  terms: 'Placeholder promo — server-side validation and expiry enforcement are added in Phase 3.',
  isSample: true,
};

export const SAMPLE_REVIEWS: Review[] = [
  {
    id: 'rev-1',
    authorName: 'Sample Guest A.',
    contextLabel: 'Dine-in · Placeholder Entry',
    rating: 5,
    comment:
      'The Afang soup tasted freshly pounded and balanced, and our table was ready right on time. Replace this sample note with verified diner feedback.',
    isSample: true,
  },
  {
    id: 'rev-2',
    authorName: 'Sample Guest B.',
    contextLabel: 'Delivery · Placeholder Entry',
    rating: 5,
    comment:
      'Arrived warm and neatly packed with generous plantain portions. Replace with real customer review entries in Admin.',
    isSample: true,
  },
  {
    id: 'rev-3',
    authorName: 'Sample Guest C.',
    contextLabel: 'Family Dinner · Placeholder Entry',
    rating: 4,
    comment:
      'Calm atmosphere, attentive staff, and crisp smoky jollof. Sample placeholder review for layout demonstration.',
    isSample: true,
  },
];

export const GALLERY_ITEMS: GalleryItem[] = [
  {
    id: 'gal-1',
    title: 'Evening Table Spread',
    caption: 'Sample gallery image — replace with official photography of your signature table service.',
    imageUrl: IMAGES.hero,
    fallbackTag: 'Dining Table',
    isSample: true,
  },
  {
    id: 'gal-2',
    title: 'Main Dining Room',
    caption: 'Sample interior atmosphere — warm charcoal tones and amber pendant lighting.',
    imageUrl: IMAGES.interior,
    fallbackTag: 'Interior',
    isSample: true,
  },
  {
    id: 'gal-3',
    title: 'Smoky Jollof Plate',
    caption: 'Sample dish presentation — char-grilled chicken and golden plantain.',
    imageUrl: IMAGES.jollof,
    fallbackTag: 'Rice Dishes',
    isSample: true,
  },
  {
    id: 'gal-4',
    title: 'Cross River Afang',
    caption: 'Sample soup service — paired with smooth pounded yam.',
    imageUrl: IMAGES.afang,
    fallbackTag: 'Traditional Soups',
    isSample: true,
  },
  {
    id: 'gal-5',
    title: 'Flame-Grilled Suya',
    caption: 'Sample grill platter dusted with roasted yaji spice.',
    imageUrl: IMAGES.suya,
    fallbackTag: 'Grills',
    isSample: true,
  },
  {
    id: 'gal-6',
    title: 'Evening Pepper Soup',
    caption: 'Sample steaming broth garnished with fresh scent leaf.',
    imageUrl: IMAGES.pepperSoup,
    fallbackTag: 'Pepper Soups',
    isSample: true,
  },
];

export const DELIVERY_ZONES: DeliveryZone[] = [
  { id: 'zone-1', name: '[Placeholder Zone A — e.g., Central Ikom]', feeKobo: 150000, etaMin: 35, isPlaceholder: true },
  { id: 'zone-2', name: '[Placeholder Zone B — edit in Admin]', feeKobo: 200000, etaMin: 45, isPlaceholder: true },
  { id: 'zone-3', name: '[Placeholder Zone C — edit in Admin]', feeKobo: 250000, etaMin: 55, isPlaceholder: true },
];

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'faq-1',
    question: 'Do I need an account to place an order?',
    answer:
      'No. Guest checkout is supported for both delivery and pickup. Creating an account in Phase 2 lets you save addresses, reorder favourites, and earn loyalty points.',
  },
  {
    id: 'faq-2',
    question: 'Which areas of Ikom do you deliver to?',
    answer:
      'Delivery zones, minimum orders, and fees are managed directly in the Admin Dashboard. Current zones displayed during Phase 1 are placeholders until confirmed.',
  },
  {
    id: 'faq-3',
    question: 'How are online payments verified?',
    answer:
      'Beginning in Phase 3, all online payments run through Paystack and are verified strictly on the server via both the verification API and signed webhooks.',
  },
  {
    id: 'faq-4',
    question: 'How do table reservations avoid double-booking?',
    answer:
      'Starting in Phase 4, reservations use a database-level capacity check inside a transaction so no time slot can exceed its configured guest limit.',
  },
  {
    id: 'faq-5',
    question: 'Are the menu prices and dishes shown right now final?',
    answer:
      'No. Every dish, price, promo offer, and review visible in Phase 1 is clearly marked as a sample placeholder until the restaurant team enters live items.',
  },
];

export const RESERVATION_TIME_SLOTS = [
  '12:00 PM',
  '1:30 PM',
  '3:00 PM',
  '5:00 PM',
  '6:30 PM',
  '7:30 PM',
  '8:30 PM',
];
