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
  matching: MatchingConfig;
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
  /** What makes two listings the same product. Kinds without it are never compared. */
  identity?: IdentityConfig;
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
  /** Reads the canonical value where a list of names can't, such as a bottle size. Returns null when there is none. */
  read?: (text: string) => string | null;
  /** The kinds whose deal list offers this attribute as a filter. */
  filterFor?: string[];
  /** Cigars keep these in their own deals columns, from before other categories existed. */
  column?: "vitola" | "wrapper";
}

/** Brand and product line always count; these are the category's own parts. */
export interface IdentityConfig {
  /** Raise it when a change here should give this category's saved deals new keys. */
  version: number;
  attributes: IdentityAttribute[];
  /** Words that describe the packaging or the sale, not the product. */
  noise: string[];
  /** Tokens to leave out, such as cigar dimensions. */
  ignore?: RegExp;
  /** The product can be named after its brand alone ("Joop! by Joop!"). Otherwise such a deal is for the brand, not one product. */
  eponymous?: boolean;
  /** Other spellings of a brand, lower case: { "christian dior": "dior" }. */
  brandAliases?: Record<string, string>;
}

export interface IdentityAttribute {
  key: string;
  /**
   * Left out: a deal that doesn't state it gets no key. Given: the deal still gets one, and these
   * values count as not stated ("New" for the condition of a club, since new ones rarely say so).
   */
  assumed?: string[];
}

export interface MatchingConfig {
  /** Attributes that set two deals apart even on the same shop page with similar titles (two bottle sizes). */
  separateBy: string[];
  /** Whether one coupon code at one price is one offer whatever the titles say. Not where a code covers many products at the same price. */
  sameCodeIsSameDeal: boolean;
  /**
   * Words nearly every title in the category has ("eau de parfum spray"), which say nothing about
   * whether two titles are the same product. When set, two deals known to be different products are
   * also never merged, however alike their titles.
   */
  commonWords?: string[];
}

export interface UnitConfig {
  /** One unit, as in "price per cigar". */
  noun: string;
  /** Written after a unit price: " each", "/ml". */
  suffix: string;
  /**
   * How many units the price buys: the pack size; always one item (a club or a set of irons is priced
   * as a whole); or a measured attribute times the pack size (2 bottles of 50 ml are 100 ml).
   */
  quantity: "pack" | "item" | { attribute: string };
  /** Pack words with a fixed count, most specific first: "2 dozen" is 24 even when the model says 2. */
  packWords?: [RegExp, number][];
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
  /** Offers without a price that aren't a discount on anything sold (a trade-in bonus). */
  notADeal?: RegExp[];
  /** Goods that shops in this category also sell but the category leaves out, matched on the title... */
  otherGoods?: RegExp;
  /** ...unless something here says the offer is about the category too. */
  ownGoods?: RegExp;
}
