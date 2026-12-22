// Products in the demo shop. The shop page renders them and the web analytics
// generator visits their URLs, so heatmaps line up with a page that exists.

export interface ShopProduct {
  id: string;
  name: string;
  price: number;
  emoji: string;
  category: string;
  blurb: string;
}

export const SHOP_PRODUCTS: ShopProduct[] = [
  { id: "plushie", name: "Hedgehog plushie", price: 24.99, emoji: "🦔", category: "plushies", blurb: "Soft, round, and only slightly spiky." },
  { id: "mug", name: "Prickly mug", price: 14.5, emoji: "☕", category: "drinkware", blurb: "Holds 350 ml of whatever keeps you going." },
  { id: "hoodie", name: "Burrow hoodie", price: 59, emoji: "🧥", category: "apparel", blurb: "Warm enough for hibernation." },
  { id: "stickers", name: "Sticker pack", price: 6, emoji: "🏷️", category: "stationery", blurb: "Twelve hedgehogs for one laptop lid." },
  { id: "tote", name: "Forager tote", price: 18, emoji: "👜", category: "accessories", blurb: "Fits a week of apples." },
  { id: "beanie", name: "Spiky beanie", price: 21, emoji: "🧢", category: "apparel", blurb: "Quills on the outside, fleece on the inside." },
];

export function findProduct(id: string): ShopProduct | undefined {
  return SHOP_PRODUCTS.find((p) => p.id === id);
}
