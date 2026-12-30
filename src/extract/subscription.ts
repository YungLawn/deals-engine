import { DEFAULT_CATEGORY, unitFor } from "../categories";
import type { AttributeValues } from "../deals/attributes";
import type { CategoryConfig } from "../categories/types";

/**
 * Subscriptions are not deals: a cigar club that ships "4 cigars per month", a monthly box you sign up
 * for, a membership or auto-ship plan. They are left out when an email is read, and removed once from
 * deals saved before this rule existed. A one-off product sold this month ("Sammy's Sampler of the
 * Month: December Selection") is still a deal, and so is a product that merely has "Club" in its name
 * ("Davidoff Club Cigarillos"). Each category adds the clubs it knows ("cigar club").
 */
const CLUB = /\b(?:tasting|monthly|month)\s+club\b/i;
const RECURRING = /\b(?:per|a|each|every)\s+month\b|\/\s?mo(?:nth)?\b|\bmonthly\s+(?:subscriptions?|plans?|memberships?|shipments?|deliver(?:y|ies)|box(?:es)?)\b/i;
const PLAN = /\bsubscri(?:be|ption)s?\b|\bmemberships?\b|\bauto-?ship|\bauto-?renew/i;

export function isSubscription(title: string, conditions?: string | null, category: CategoryConfig = DEFAULT_CATEGORY): boolean {
  const text = `${title} ${conditions ?? ""}`;
  return category.filters.subscriptionWords.some((re) => re.test(text)) || CLUB.test(text) || RECURRING.test(text) || PLAN.test(text);
}

/**
 * Sign-up and standing offers are not deals for the people using the app: welcome and first-order
 * codes sent to the deals inbox when it subscribed (often single-use, tied to that inbox), subscriber
 * and birthday offers, and permanent programs such as a military and first-responder discount. They
 * never really end, so they also can't be given an end date. A title that says so is enough; the
 * conditions only count for an offer with no product price, so a cigar on sale whose fine print
 * mentions new customers stays a deal.
 */
const SIGNUP =
  /\b(?:welcome\s+(?:offer|code|discount|gift|deal|coupon)s?|first\s+(?:order|purchase)|first[- ]time\s+(?:customer|buyer|order|shopper)s?|new\s+(?:customer|subscriber|member)s?|subscriber\s+(?:offer|discount|deal|exclusive)s?|for\s+signing\s+up|sign[- ]?up\s+(?:offer|discount|bonus|code)s?|military\s+(?:and|&|\/)\s+first\s+responders?|military\s+discount|first\s+responders?\s+discount|birthday\s+(?:offer|discount|gift|code)s?)\b/i;

export function isSignupOffer(title: string, conditions?: string | null, hasPrice = false, code?: string | null): boolean {
  if (SIGNUP.test(title)) return true;
  if ([code, title, conditions].some((t) => t && hasPersonalCode(t))) return true;
  return !hasPrice && !!conditions && SIGNUP.test(conditions);
}

/**
 * A one-time code made for the inbox that signed up ("M2SM-VSB4-IM5W", "LTWSEPU-A5HW-MHFD-KM7W-3CT2"):
 * three or more dash-separated groups, at least two of them mixing letters and digits. Shared codes
 * ("SHIP5", "WELCOME10", "CYBER-MON-DAY", "BF-2026") don't look like that.
 */
export function hasPersonalCode(text: string): boolean {
  for (const m of text.matchAll(/\b[A-Za-z0-9]{3,}(?:-[A-Za-z0-9]{3,}){2,}\b/g)) {
    const groups = m[0].split("-");
    if (groups.filter((g) => /[A-Za-z]/.test(g) && /\d/.test(g)).length >= 2) return true;
  }
  return false;
}

/**
 * An offer on something the category doesn't cover, at a shop that also sells it (watches at a perfume
 * shop). Only when the title names such goods and nothing in the deal points to the category itself.
 */
export function isOtherGoods(d: { title: string; conditions?: string | null; details?: (string | null | undefined)[] }, category: CategoryConfig): boolean {
  const { otherGoods, ownGoods } = category.filters;
  if (!otherGoods?.test(d.title)) return false;
  return !ownGoods?.test([d.title, d.conditions, ...(d.details ?? [])].filter(Boolean).join(" "));
}

/** "Starting at $11.99", "as low as", "from $": the price is the cheapest item of a wider sale. */
export const FROM_PRICE = /\b(?:starting\s+(?:at|under|from)|as\s+low\s+as|prices?\s+start(?:ing)?|from\s+\$)/i;

/**
 * Whether a pack size can be trusted to turn the price into a price per unit (per cigar, per ball). Not
 * for coupons, shipping offers and kinds without a unit; not when the "pack" is a box, bundle, mazo or
 * assortment of unknown size (counted as 1); and not for an unbranded "starting at" price, which is the
 * cheapest item of a wider sale rather than one product.
 */
export function perUnitPriceReliable(
  d: { title: string; kind: string; packLabel?: string | null; packSize?: number | null; conditions?: string | null; brand?: string | null },
  category: CategoryConfig = DEFAULT_CATEGORY,
): boolean {
  const unit = unitFor(category, d.kind);
  if (!unit) return false;
  if (/\bshipping\b/i.test(d.title) && !category.kinds.some((k) => k.id === d.kind)) return false;
  const text = `${d.title} ${d.conditions ?? ""} ${d.packLabel ?? ""}`;
  const single = !!d.packLabel && unit.singleWords.test(d.packLabel);
  // An item is priced as a whole, whatever its label says ("4-PW").
  if (d.packSize === 1 && d.packLabel && !single && unit.quantity !== "item") return false;
  // "Starting at $2.79 per stick" is still a price per stick (the cheapest one); "starting at $14.99 on
  // select packs, bundles and boxes" is not, even when it was labelled "each".
  if (!d.brand && FROM_PRICE.test(text) && !unit.perUnitWords.test(text) && (!single || unit.mixedSaleWords.test(text))) return false;
  return true;
}

const COUNTS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6 };

/**
 * The pack size, reading words with a fixed count from the label ("2 dozen" is 24 balls even when the
 * model answers 2). The title is only used when there is no label.
 */
export function packCount(category: CategoryConfig, kind: string, title: string, packLabel: string | undefined, given: number | undefined): number | undefined {
  const text = packLabel ?? title;
  for (const [re, count] of unitFor(category, kind)?.packWords ?? []) {
    const m = re.exec(text);
    if (!m) continue;
    const times = m[1] ? (COUNTS[m[1].toLowerCase()] ?? Number(m[1])) : 1;
    const total = times * count;
    return total >= 1 && total <= category.limits.maxPackSize ? total : given;
  }
  return given;
}

/** How many units the price buys, or undefined when the deal doesn't say (a fragrance with no size). */
export function unitQuantity(category: CategoryConfig, kind: string, packSize: number | undefined, attributes: AttributeValues): number | undefined {
  const unit = unitFor(category, kind);
  if (!unit) return undefined;
  if (unit.quantity === "pack") return packSize;
  if (unit.quantity === "item") return packSize ?? 1;
  const measured = Number.parseFloat(attributes[unit.quantity.attribute] ?? "");
  return measured > 0 ? measured * (packSize ?? 1) : undefined;
}
