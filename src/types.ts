export type AppView =
  | 'home'
  | 'menu'
  | 'reservations-book'
  | 'reservations-status'
  | 'about'
  | 'gallery'
  | 'reviews'
  | 'faq'
  | 'contact'
  | 'account-orders'
  | 'account-favourites'
  | 'account-rewards'
  | 'account-addresses'
  | 'account-auth';

export interface SiteSettings {
  businessName: string;
  tagline: string;
  city: string;
  state: string;
  country: string;
  addressPlaceholder: string;
  phonePlaceholder: string;
  whatsappPlaceholder: string;
  emailPlaceholder: string;
  mapNotePlaceholder: string;
  developerBrand: string;
  isPlaceholder: boolean;
}

export interface OperatingHour {
  dayOfWeek: number; // 0 = Sunday ... 6 = Saturday
  dayLabel: string;
  openTime: string;
  closeTime: string;
  isClosed: boolean;
  isPlaceholder: boolean;
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  shortNote: string;
  imageUrl?: string;
}

export interface MealModifierOption {
  id: string;
  label: string;
  priceDeltaKobo: number;
}

export interface MealModifierGroup {
  id: string;
  name: string;
  required: boolean;
  multiple: boolean;
  options: MealModifierOption[];
}

export interface MenuItem {
  id: string;
  categorySlug: string;
  categoryName: string;
  slug: string;
  name: string;
  shortDescription: string;
  fullDescription: string;
  priceKobo: number;
  imageUrl?: string;
  imageFallbackLabel: string;
  isPopular: boolean;
  isFeatured: boolean;
  isAvailable: boolean;
  spiceLevel: 'Mild' | 'Medium' | 'Hot' | 'None';
  prepTimeMin: number;
  dietaryNote?: string;
  isSample: boolean;
  modifierGroups: MealModifierGroup[];
}

export interface Offer {
  id: string;
  title: string;
  summary: string;
  code: string;
  validLabel: string;
  terms: string;
  isSample: boolean;
}

export interface Review {
  id: string;
  authorName: string;
  contextLabel: string;
  rating: number;
  comment: string;
  isSample: boolean;
}

export interface GalleryItem {
  id: string;
  title: string;
  caption: string;
  imageUrl?: string;
  fallbackTag: string;
  isSample: boolean;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface DeliveryZone {
  id: string;
  name: string;
  feeKobo: number;
  etaMin: number;
  isPlaceholder: boolean;
}

export interface CartModifierSelection {
  groupId: string;
  groupName: string;
  optionId: string;
  label: string;
  priceDeltaKobo: number;
}

export interface CartItem {
  cartKey: string;
  menuItemId: string;
  slug?: string;
  name: string;
  imageUrl?: string;
  unitPriceKobo: number;
  modifiers: CartModifierSelection[];
  modifiersTotalKobo: number;
  quantity: number;
  specialInstructions: string;
}
