import type { CategoryConfig, UnitConfig } from "./types";

/** Sizes bottles are really sold in. "3.4 oz" is 100.55 ml by arithmetic but 100 ml on the box. */
const BOTTLES = [1, 1.5, 2, 3, 5, 7.5, 8, 10, 15, 20, 25, 30, 35, 40, 50, 60, 75, 80, 90, 100, 120, 125, 150, 200, 250, 300];
const ML_PER_OZ = 29.5735;

/** "3.4 oz" and "100ml" -> "100 ml". A size printed in ml is taken as it is; ounces go to the nearest real bottle. */
export function bottleSize(text: string): string | null {
  const ml = /(\d+(?:\.\d+)?)\s*(?:ml\b|millilit)/i.exec(text);
  if (ml) return Number(ml[1]) > 0 ? `${Number(ml[1])} ml` : null;
  const oz = /(\d*\.?\d+)\s*(?:fl\.?\s*)?(?:oz\b|ounces?\b)/i.exec(text);
  const exact = oz ? Number(oz[1]) * ML_PER_OZ : 0;
  if (!(exact > 0)) return null;
  const nearest = BOTTLES.reduce((a, b) => (Math.abs(b - exact) < Math.abs(a - exact) ? b : a));
  return `${Math.abs(nearest - exact) <= exact * 0.06 ? nearest : Math.round(exact)} ml`;
}

const perMl: UnitConfig = {
  noun: "ml",
  suffix: "/ml",
  quantity: { attribute: "size" },
  singleWords: /\b(each|single|bottle|spray|tester|vial|decant|sample|per)\b|\d\s*(?:ml|(?:fl\.?\s*)?oz)\b/i,
  perUnitWords: /\bper\s*ml\b|\/\s?ml\b/i,
  mixedSaleWords: /\b(sets|minis|collections|brands|fragrances|perfumes|colognes|scents)\b/i,
};

export const fragrance: CategoryConfig = {
  id: "fragrance",
  labels: { singular: "fragrance", plural: "fragrances", name: "Fragrance" },
  kinds: [
    {
      id: "fragrance",
      description: "one bottle of perfume or cologne of 15 ml (0.5 oz) or more, or a pack of the same bottle",
      identity: {
        version: 2,
        eponymous: true,
        // A tester is cheaper for a reason (no box, sometimes no cap), so it never competes with a boxed bottle.
        attributes: [{ key: "concentration" }, { key: "size" }, { key: "presentation", assumed: [] }],
        // "men" and "women" stay: Eternity for Men and Eternity for Women are different products.
        noise: ["eau", "de", "parfum", "perfume", "toilette", "cologne", "edp", "edt", "edc", "extrait", "spray", "bottle", "tester", "unboxed", "refill", "fragrance", "new", "for", "by", "the", "ml", "oz"],
        // A size repeated in the name. Whole numbers stay, because they are names too ("No 5", "212").
        ignore: /^(\d+\.\d+|\d+(\.\d+)?(ml|oz))$/,
        brandAliases: {
          "christian dior": "dior",
          ysl: "yves saint laurent",
          "d g": "dolce gabbana",
          "dolce and gabbana": "dolce gabbana",
          ck: "calvin klein",
          jpg: "jean paul gaultier",
          "giorgio armani": "armani",
          "paco rabanne": "rabanne",
          "hugo boss": "boss",
          mfk: "maison francis kurkdjian",
        },
      },
    },
    { id: "sample", description: "samples, decants and travel sprays under 15 ml" },
    { id: "set", description: "gift sets, discovery sets and mixed minis", unit: null },
    { id: "accessory", description: "body lotion, shower gel, deodorant, candles, atomizers and makeup", unit: null },
  ],
  attributes: [
    {
      key: "concentration",
      label: "Concentration",
      modelHint: "As printed: 'Eau de Parfum', 'EDT', 'Parfum', 'Extrait'. Omit if not stated.",
      rule: "concentration: only if the email prints it (Eau de Parfum, EDT, Parfum, Extrait, ...); never fill it in from your own knowledge.",
      maxLength: 40,
      filterFor: ["fragrance", "sample"],
      groups: [
        ["Extrait", /\bextrait\b/],
        ["EDP", /\bedp\b|\beau\s+de\s+parfum\b/],
        ["EDT", /\bedt\b|\beau\s+de\s+toilette\b/],
        ["EDC", /\bedc\b|\beau\s+de\s+cologne\b/],
        ["Parfum", /\bparfum\b/],
      ],
    },
    {
      key: "size",
      label: "Size",
      modelHint: "Size of one bottle exactly as printed, e.g. '3.4 oz' or '100 ml'. Don't convert it. Omit if not stated.",
      rule: "size: the size of one bottle exactly as printed (3.4 oz, 100 ml); don't convert it, and leave it out when the email doesn't give one.",
      maxLength: 40,
      read: bottleSize,
    },
    {
      key: "gender",
      label: "For",
      modelHint: "Only if printed: 'men', 'women' or 'unisex'.",
      rule: "gender: only if printed (for men, for women, unisex).",
      maxLength: 20,
      filterFor: ["fragrance", "sample", "set"],
      groups: [
        ["Unisex", /\bunisex\b|\bmen\s+(?:s\s+)?(?:and|or)\s+women\b|\bwomen\s+(?:s\s+)?(?:and|or)\s+men\b/],
        ["Women", /\b(?:women|womens|woman|femme|ladies)\b|\bfor\s+her\b/],
        ["Men", /\b(?:men|mens|man|homme)\b|\bfor\s+him\b/],
      ],
      weakGroups: [["Women", /\b(?:her|female)\b/], ["Men", /\b(?:him|male)\b/]],
    },
    {
      key: "presentation",
      label: "Packaging",
      modelHint: "Only if the email says the bottle isn't the normal boxed one: 'tester', 'unboxed', 'refill'.",
      rule: "presentation: only when the bottle isn't the normal boxed one (tester, unboxed, refill). These are normal deals.",
      maxLength: 40,
      filterFor: ["fragrance"],
      groups: [
        ["Tester", /\btesters?\b/],
        ["Unboxed", /\bunboxed\b|\b(?:no|without)\s+(?:a\s+)?box\b|\bdamaged\s+box\b/],
        ["Refill", /\brefill\b/],
      ],
    },
  ],
  unit: perMl,
  prompt: {
    tool: "a fragrance price-tracking tool",
    percentExamples: ["Versace fragrances 40% off", "gift sets up to 75% off"],
    pricingRule:
      "sale_price is the total charged for what pack_label describes: one bottle of the printed size, or all of them for a multi-pack. pack_size is the number of bottles (1 for a single bottle), never the size in ml or oz.",
    quantityRule:
      'Quantity deals such as "Buy 2+ at $49.99 each": sale_price is the price of one bottle, pack_size is 1, and the minimum quantity goes in conditions. If one product is listed in several sizes with a price each, record each size as its own offer.',
    sameOfferExample: '"Versace Eros up to 60% off" and "Versace Eros EDT 3.4 oz $54.99"',
    subscriptionNoun: "fragrance subscriptions",
    subscriptionExamples: ["a new designer scent every month for $16.95", "scent of the month club"],
    oneOffExample: "Scent of the Month: Versace Eros $49.99",
    extraRules: [
      "Record only fragrance, body care and beauty offers, and store-wide sales that include them. These shops also sell watches, jewelry, handbags, sunglasses, clothing and pens: skip every offer that is only for those, including a sale that only names watch or fashion brands.",
      "A product that is only pictured in a sale's banner has no discount of its own: record the sale, not the product.",
      "line: the fragrance's own name (Sauvage, Libre Intense, No 5), without the brand, concentration or size.",
      'Coupon prices: when the email prints both a price and a lower price "with code", sale_price is the lower one and the code goes in promo_code.',
    ],
    examples: { title: "Dior Sauvage Eau de Parfum 3.4 oz", brand: "Dior", line: "Sauvage", packLabel: "'3.4 oz bottle', 'tester', 'set of 2', '5 ml decant'" },
    packSizeHint: "Number of bottles the sale_price covers. Never the size in ml or oz.",
  },
  filters: {
    subscriptionWords: [/\b(?:fragrance|perfume|cologne|scent)\s+(?:club|subscription)\b/i],
    // Watch brands that sell no fragrance count too: "Panerai Super Sale" doesn't say "watch".
    otherGoods: /\b(?:watch(?:es)?|jewelry|(?:hand)?bags?|clutch|wallets?|card\s+case|sunglasses|eyeglasses|scar(?:f|ves)|pens?|shoes|sneakers|clothing|apparel|fashion|rolex|omega|breitling|tissot|citizen(?!\s+queen)|invicta|tudor|longines|blancpain|piaget|franck\s+muller|jaeger|panerai|hublot|zenith|iwc|breguet|hamilton|mido|maurice\s+lacroix|tag\s+heuer|seiko|ray[\s-]?ban)\b/i,
    ownGoods: /\b(?:fragrances?|perfumes?|parfums?|colognes?|scents?|toilette|ed[ptc]|extrait|body|beauty|makeup|skincare|(?:gift|travel|discovery|mini)\s+sets?|coffret)\b|\d\s*(?:ml|(?:fl\.?\s*)?oz)\b/i,
  },
  matching: {
    separateBy: ["size", "concentration", "presentation"],
    sameCodeIsSameDeal: false,
    commonWords: ["eau", "de", "parfum", "perfume", "toilette", "cologne", "edp", "edt", "edc", "spray", "fragrance", "oz", "ml", "fl", "men", "women", "by"],
  },
  limits: { maxPriceUsd: 1500, maxPackSize: 20 },
};
