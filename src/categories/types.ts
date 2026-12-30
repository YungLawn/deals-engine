/**
 * Everything the shared pipeline needs to know about one product category. A category is data, not
 * code: the pipeline never asks which category it is handling, it reads these settings.
 */
export interface CategoryConfig {
  /** Stored with senders and deals, so it must never change once used. */
  id: string;
  labels: LabelConfig;
  /** Product kinds. "promo" and "other" exist in every category and are added by shared code. */
  kinds: KindConfig[];
  attributes: AttributeConfig[];
  /** The unit behind "price per unit". A kind can have its own, or none. */
  unit: UnitConfig;
  prompt: PromptConfig;
  filters: FilterConfig;
  limits: { maxPriceUsd: number; maxPackSize: number };
}

export interface LabelConfig {
  /** "cigar" / "cigars": one product, and several. */
  singular: string;
  plural: string;
  /** The category's own name, as shown in menus. */
  name: string;
}

export interface KindConfig {
  id: string;
  /** Completes: "<id>" for ... */
  description: string;
  /** Null when a price per unit means nothing for this kind (a humidor). Left out: the category's unit. */
  unit?: UnitConfig | null;
}

export interface AttributeConfig {
  /** Field name in the model's answer. Must not clash with a shared field such as "title". */
  key: string;
  label: string;
  /** The field's description in the tool schema. */
  modelHint: string;
  /** The field's rule in the prompt. */
  rule: string;
  maxLength: number;
  /**
   * Canonical values, most specific first ("double robusto" before "robusto"). Matched against the
   * field and then the title; only names that are actually printed count, nothing is guessed.
   */
  groups?: [string, RegExp][];
  /** Values that also appear in ordinary text ("natural"), so they only count from the field itself. */
  weakGroups?: [string, RegExp][];
}

export interface UnitConfig {
  /** Pack labels that say the price is for one unit ("each"). */
  singleWords: RegExp;
  /** Text that says a "starting at" price is still a price per unit ("per stick"). */
  perUnitWords: RegExp;
  /** Words that mark a sale across different packs, whose lowest price isn't one product's. */
  mixedSaleWords: RegExp;
}

export interface PromptConfig {
  /** Completes: You extract product deals from retailer marketing emails for ... */
  tool: string;
  /** Offers with only a percentage, quoted. */
  percentExamples: string[];
  /** What the price covers, and what to do when only a price per unit is given. */
  pricingRule: string;
  /** How to read "buy N at $X each". */
  quantityRule: string;
  /** Two mentions of one offer that must be recorded once. */
  sameOfferExample: string;
  /** What subscriptions are called here, e.g. "cigar clubs". */
  subscriptionNoun: string;
  subscriptionExamples: string[];
  /** A one-off product that sounds like a subscription but isn't. */
  oneOffExample: string;
  /** Rules only this category needs. */
  extraRules: string[];
  examples: { title: string; brand: string; line: string; packLabel: string };
  /** What pack_size counts, e.g. "Number of cigars the sale_price covers." */
  packSizeHint: string;
}

export interface FilterConfig {
  /** Names of clubs and subscriptions the shared patterns don't know. */
  subscriptionWords: RegExp[];
}
