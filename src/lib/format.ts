export function formatPrice(cents: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

/** "40% off", or "up to 40% off" when the email says so: most of such a sale is discounted by less. */
export function formatDiscount(d: { discount_pct: number | null; sale_price_cents: number | null; title: string; conditions: string | null }): string {
  // With a price, the percentage is that product's own.
  const upTo = d.sale_price_cents === null && new RegExp(`\\bup\\s+to\\s+(?:an?\\s+)?(?:extra\\s+|additional\\s+)?${d.discount_pct}\\s*%`, "i").test(`${d.title} ${d.conditions ?? ""}`);
  return `${upTo ? "up to " : ""}${d.discount_pct}% off`;
}
