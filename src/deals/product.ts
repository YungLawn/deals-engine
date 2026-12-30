import type { DatabaseSync } from "node:sqlite";
import { CATEGORIES, categoryById, DEFAULT_CATEGORY, identityFor } from "../categories";
import type { CategoryConfig, IdentityAttribute } from "../categories/types";
import { stem, tokenize } from "../lib/text";
import { loadAttributes, type AttributeValues } from "./attributes";

/** The parts of a deal that say which product it is. */
export interface ProductFields {
  kind: string;
  brand: string | null;
  line: string | null;
  /** Cigars only: their attributes have columns of their own. */
  vitola?: string | null;
  vitola_group?: string | null;
  /** Canonical values of the other attributes. */
  attributes?: AttributeValues;
}

/** An attribute as it counts towards identity: null when not stated, or when it only states what is assumed anyway. */
function identityValue(c: CategoryConfig, part: IdentityAttribute, d: ProductFields): string | null {
  const value = c.attributes.find((a) => a.key === part.key)?.column === "vitola" ? (d.vitola_group ?? d.vitola) : d.attributes?.[part.key];
  return value && !part.assumed?.includes(value) ? value : null;
}

/** "Christian Dior" -> "dior", so the brand and any repeat of it in the product line read the same everywhere. */
function withAliases(text: string | null, aliases: Record<string, string> = {}): string {
  let t = tokenize(text ?? "").join(" ");
  for (const [from, to] of Object.entries(aliases)) t = ` ${t} `.replaceAll(` ${from} `, ` ${to} `).trim();
  return t;
}

/** Changing how keys are built (not what a category puts in them) means raising this, to re-key every deal. */
const KEY_FORMAT = 3;

/**
 * What makes two deals the same product for comparing prices: same category, brand and line, plus the
 * attributes the category's settings name (a cigar's vitola; a fragrance's concentration and size).
 * Deliberately strict: a wrong match would show a misleading "best price", while a missed match only
 * means the product isn't compared. Deals that leave a required part out (mixed packs, "Rocky Patel
 * cigars") get no key and are never compared.
 */
export function productKeyFor(d: ProductFields, category: CategoryConfig = DEFAULT_CATEGORY): string | null {
  const identity = identityFor(category, d.kind);
  if (!identity) return null;
  const noise = new Set(identity.noise);
  const words = (text: string | null) => [...new Set(tokenize(text ?? "").map(stem).filter((t) => t && !noise.has(t) && !identity.ignore?.test(t)))].sort();
  const brand = words(withAliases(d.brand, identity.brandAliases));
  // The brand is often repeated inside the line ("Oliva" / "Oliva Serie V"); count it once.
  const line = words(withAliases(d.line, identity.brandAliases)).filter((t) => !brand.includes(t));
  if (line.length === 0 && identity.eponymous && d.line) line.push(...brand);
  if (brand.length === 0 || line.length === 0) return null;
  const parts = [category.id, brand.join(" "), line.join(" ")];
  for (const part of identity.attributes) {
    const value = identityValue(category, part, d);
    // Canonical values are clean already; a cigar's vitola can be the email's own words.
    const text = category.attributes.find((a) => a.key === part.key)?.column ? words(value).join(" ") : (value ?? "").toLowerCase();
    if (!text && !part.assumed) return null;
    parts.push(text);
  }
  return parts.join("|");
}

/** What is known about which product a deal is for. */
export interface Identified {
  product_key: string | null;
  attributes?: AttributeValues;
}

/**
 * Whether two deals are certainly for different products, however alike their titles: two sizes of one
 * fragrance share a page and most of a title. What sets deals apart is a category setting.
 */
export function differentProducts(category: CategoryConfig, a: Identified, b: Identified): boolean {
  const { separateBy, commonWords } = category.matching;
  if (commonWords && a.product_key && b.product_key && a.product_key !== b.product_key) return true;
  return separateBy.some((key) => {
    const [x, y] = [a.attributes?.[key], b.attributes?.[key]];
    return !!x && !!y && x !== y;
  });
}

/** "Oliva Serie V Robusto": brand, line and the attributes that identify it, each said once. */
export function productName(d: ProductFields & { title: string }, category: CategoryConfig = DEFAULT_CATEGORY): string {
  const line = d.line && d.brand && d.line.toLowerCase().startsWith(d.brand.toLowerCase()) ? d.line.slice(d.brand.length).trim() : d.line;
  // A kind that is never compared (a sampler) is still named the way the category names products.
  const identity = identityFor(category, d.kind) ?? category.kinds.find((k) => k.identity)?.identity;
  return [d.brand, line, ...(identity?.attributes ?? []).map((p) => identityValue(category, p, d))].filter(Boolean).join(" ") || d.title;
}

/** Price per unit (cigar, ml, ball) in cents, from the stated unit price or the price and how many units it buys. */
export function unitCents(d: { unit_price_cents: number | null; sale_price_cents: number | null; unit_qty: number | null }): number | null {
  if (d.unit_price_cents !== null && d.unit_price_cents > 0) return d.unit_price_cents;
  if (d.sale_price_cents !== null && d.unit_qty !== null && d.unit_qty > 0) return Math.round(d.sale_price_cents / d.unit_qty);
  return null;
}

/** The same calculation in SQL, for filtering and sorting. */
export const UNIT_SQL =
  "COALESCE(CASE WHEN unit_price_cents > 0 THEN unit_price_cents END, CASE WHEN unit_qty > 0 AND sale_price_cents IS NOT NULL THEN CAST(ROUND(sale_price_cents / unit_qty) AS INTEGER) END)";

/** Words for a watch that follows this product: brand, line and identifying attributes, or the title when those are missing. */
export function watchQueryFor(d: ProductFields & { title: string }, category: CategoryConfig = DEFAULT_CATEGORY): string {
  // A name can repeat a word (the line often repeats the brand); keep the first occurrence only.
  return [...new Set(tokenize(productName(d, category)))].slice(0, 8).join(" ");
}

/** Computes keys for a category's deals once per version of its identity settings (and for any deal still missing one). */
export function backfillProductKeys(db: DatabaseSync): void {
  const stored = (db.prepare("SELECT value FROM state WHERE key = 'product_key_version'").get() as { value: string } | undefined)?.value.split(",") ?? [];
  const versions = CATEGORIES.map((c) => `${c.id}:${KEY_FORMAT}.${c.kinds.map((k) => k.identity?.version ?? 0).join(".")}`);
  const stale = CATEGORIES.filter((_, i) => !stored.includes(versions[i])).map((c) => c.id);
  const rows = (db.prepare("SELECT id, category, kind, brand, line, vitola, vitola_group, product_key FROM deals").all() as unknown as (ProductFields & { id: number; category: string; product_key: string | null })[])
    .filter((r) => stale.includes(r.category) || (r.product_key === null && identityFor(categoryById(r.category), r.kind)));
  if (rows.length === 0 && stale.length === 0) return;
  const attributes = loadAttributes(db, rows.map((r) => r.id));
  const set = db.prepare("UPDATE deals SET product_key = ? WHERE id = ?");
  db.exec("BEGIN IMMEDIATE");
  try {
    for (const r of rows) {
      const key = productKeyFor({ ...r, attributes: attributes.get(r.id) }, categoryById(r.category));
      if (key !== r.product_key) set.run(key, r.id);
    }
    db.prepare("INSERT INTO state (key, value) VALUES ('product_key_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(versions.join(","));
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}
