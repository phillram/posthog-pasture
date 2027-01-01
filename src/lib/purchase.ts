import { pick, pickWeighted } from "./random";
import { SHOP_PRODUCTS, type ShopProduct } from "./shopCatalog";

/** For looking at a product or putting it in the cart. */
export function productProps({ id, category, price }: ShopProduct): Record<string, unknown> {
  return { sku: id, category, price };
}

/** For a `pasture_purchase`, as the demo shop sends it. PostHog's revenue analytics reads `$revenue`. */
export function purchaseProps(product: ShopProduct, quantity = 1): Record<string, unknown> {
  const price = Math.round(product.price * quantity * 100) / 100;
  return { item: product.id, items: quantity, price, currency: "USD", $revenue: price };
}

export function randomPurchaseProps(): Record<string, unknown> {
  return purchaseProps(pick(SHOP_PRODUCTS), pickWeighted([[1, 80], [2, 14], [3, 6]]));
}
