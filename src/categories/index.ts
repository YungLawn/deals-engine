import { cigars } from "./cigars";
import type { CategoryConfig, UnitConfig } from "./types";

export type { CategoryConfig } from "./types";

/** Every category the app knows. Adding one means writing its settings file and listing it here. */
export const CATEGORIES: readonly CategoryConfig[] = [cigars];

/** The category of anything saved before categories existed. */
export const DEFAULT_CATEGORY = cigars;

/** Kinds every category has: a store-wide discount, and anything that fits nowhere else. */
export const SHARED_KINDS = ["promo", "other"] as const;

export const kindIds = (c: CategoryConfig): string[] => [...c.kinds.map((k) => k.id), ...SHARED_KINDS];

/** The unit a kind is priced by, or null when a price per unit means nothing for it. */
export function unitFor(c: CategoryConfig, kind: string): UnitConfig | null {
  if (kind === "promo") return null;
  const own = c.kinds.find((k) => k.id === kind)?.unit;
  return own === undefined ? c.unit : own;
}
