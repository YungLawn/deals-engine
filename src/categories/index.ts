import { cigars } from "./cigars";
import { fragrance } from "./fragrance";
import { golf } from "./golf";
import type { CategoryConfig, IdentityConfig, UnitConfig } from "./types";

export type { CategoryConfig } from "./types";

/** Every category the app knows. Adding one means writing its settings file and listing it here. */
export const CATEGORIES: readonly CategoryConfig[] = [cigars, fragrance, golf];

/** The category of anything saved before categories existed. */
export const DEFAULT_CATEGORY = cigars;

/** The settings for a stored category id. An id that is no longer listed reads as the default, so old deals still show. */
export const categoryById = (id: string | null | undefined): CategoryConfig => CATEGORIES.find((c) => c.id === id) ?? DEFAULT_CATEGORY;

/** Cigars are not offered: the app has no age check. Their settings stay because shared code and tests still start from them. */
const OFFERED = CATEGORIES.filter((c) => c !== cigars);

/**
 * The categories offered when approving a sender and browsing deals: those named in CATEGORIES
 * ("fragrance,golf"), or all that are offered. Lets one deployment cover a single category.
 */
export function enabledCategories(env: Record<string, string | undefined> = process.env): CategoryConfig[] {
  const wanted = (env.CATEGORIES ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const chosen = OFFERED.filter((c) => wanted.includes(c.id));
  return chosen.length ? chosen : [...OFFERED];
}

/** Kinds every category has: a store-wide discount, and anything that fits nowhere else. */
export const SHARED_KINDS = ["promo", "other"] as const;

export const kindIds = (c: CategoryConfig): string[] => [...c.kinds.map((k) => k.id), ...SHARED_KINDS];

/** The unit a kind is priced by, or null when a price per unit means nothing for it. */
export function unitFor(c: CategoryConfig, kind: string): UnitConfig | null {
  if (kind === "promo") return null;
  const own = c.kinds.find((k) => k.id === kind)?.unit;
  return own === undefined ? c.unit : own;
}

/** What makes two deals of this kind the same product, or null when the kind is never compared. */
export const identityFor = (c: CategoryConfig, kind: string): IdentityConfig | null => c.kinds.find((k) => k.id === kind)?.identity ?? null;

/** What follows a deal's price per unit: " each", "/ml", "/ball". */
export const unitSuffix = (d: { category: string; kind: string }): string => (unitFor(categoryById(d.category), d.kind) ?? categoryById(d.category).unit).suffix;
