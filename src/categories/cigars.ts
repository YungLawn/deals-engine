import type { CategoryConfig, UnitConfig } from "./types";

const stick: UnitConfig = {
  noun: "cigar",
  suffix: " each",
  quantity: "pack",
  singleWords: /\b(each|single|stick|cigar|per)\b/i,
  perUnitWords: /\bper\s+(stick|cigar)\b|\/\s?stick\b/i,
  mixedSaleWords: /\b(packs|bundles|boxes|samplers|assortments)\b/i,
};

/** The first category, carried over from Smoke Signal. Snapshot tests hold its prompt and tool schema to the original text. */
export const cigars: CategoryConfig = {
  id: "cigars",
  labels: { singular: "cigar", plural: "cigars", name: "Cigars" },
  kinds: [
    {
      id: "cigar",
      description: "cigars sold singly, in packs or in boxes",
      identity: {
        version: 1,
        attributes: [{ key: "vitola" }],
        noise: ["cigar", "cigars", "the", "pack", "packs", "box", "boxes", "bundle", "bundles", "sampler", "deal", "special", "each", "single", "singles", "of"],
        // "5x50" style sizes; lines can legitimately contain other numbers ("1964", "Serie V 2020").
        ignore: /^\d+(\.\d+)?x\d+$/,
      },
    },
    { id: "sampler", description: "assortments and samplers" },
    { id: "accessory", description: "humidors, cutters, lighters, apparel and similar", unit: null },
  ],
  attributes: [
    {
      key: "vitola",
      label: "Vitola",
      modelHint: "Size name or dimensions, e.g. 'Double Robusto' or '5x54'. Omit if unclear.",
      rule: "vitola: the size name as printed in the product name (Robusto, Toro, Churchill, 6x60, ...).",
      maxLength: 60,
      column: "vitola",
      filterFor: ["cigar"],
      groups: [
        ["Double Robusto", /\bdouble\s+robusto\b/],
        ["Short Robusto", /\bshort\s+robusto\b/],
        ["Robusto", /\brobusto\b/],
        ["Gordo", /\b(toro\s+)?gordo\b|\bgran\s+gordo\b/],
        ["Toro", /\btoro\b/],
        ["Double Corona", /\bdouble\s+corona\b/],
        ["Corona Gorda", /\bcorona\s+gorda\b/],
        ["Petit Corona", /\bpet(it|ite)\s+corona\b/],
        ["Corona", /\bcorona\b/],
        ["Churchill", /\bchurchill\b/],
        ["Lancero", /\blancero\b/],
        ["Torpedo", /\btorpedo\b/],
        ["Belicoso", /\bbelicoso\b/],
        ["Perfecto", /\bperfecto\b/],
        ["Panatela", /\bpanatela\b/],
        ["Lonsdale", /\blonsdale\b/],
        ["Rothschild", /\brothschild\b/],
        ["Gigante", /\bgigante\b/],
        ["Cigarillo", /\bcigarillos?\b/],
      ],
    },
    {
      key: "wrapper",
      label: "Wrapper",
      modelHint: "Wrapper type only if printed, e.g. 'Maduro', 'Connecticut', 'Habano'. Never guess from the brand. Omit if not stated.",
      rule: "wrapper: only if the email prints it (Maduro, Connecticut, Habano, ...); never infer it from the brand or from your own knowledge.",
      maxLength: 40,
      column: "wrapper",
      filterFor: ["cigar"],
      groups: [
        ["Connecticut", /\bconnecticut\b/],
        ["Maduro", /\bmaduro\b/],
        ["Habano", /\bhabano\b/],
        ["Corojo", /\bcorojo\b/],
        ["Sumatra", /\bsumatra\b/],
        ["Candela", /\bcandela\b/],
        ["Cameroon", /\bcameroon\b/],
        ["Broadleaf", /\bbroadleaf\b/],
        ["Oscuro", /\boscuro\b/],
        ["Criollo", /\bcriollo\b/],
        ["Rosado", /\brosado\b/],
      ],
      weakGroups: [
        ["Natural", /\bnatural\b/],
        ["Connecticut", /\bshade\b/],
      ],
    },
  ],
  unit: stick,
  prompt: {
    tool: "a cigar price-tracking tool",
    percentExamples: ["Rocky Patel 49% off", "variety packs up to 75% off"],
    pricingRule:
      'sale_price is the total charged for the quantity described by pack_label (for example the price of a whole box). If the email gives only a per-cigar price, use pack_label "each" and pack_size 1.',
    quantityRule:
      'Quantity deals such as "Buy 4+ 5-packs at $19.99 each": sale_price is the price of one pack, pack_size is the cigars in that pack, and the minimum quantity goes in conditions.',
    sameOfferExample: `"Working Man's Five Packs up to 82% off" and "buy 4+ 5-packs for $18.99 each"`,
    subscriptionNoun: "cigar clubs",
    subscriptionExamples: ["Matched cigar club: 4 cigars per month", "cigar of the month club"],
    oneOffExample: "Sampler of the Month: December Selection",
    extraRules: [],
    examples: { title: "Oliva Serie V Double Robusto Box of 24", brand: "Oliva", line: "Serie V", packLabel: "'box of 24', '5-pack', 'bundle of 20', 'each'" },
    packSizeHint: "Number of cigars the sale_price covers.",
  },
  filters: { subscriptionWords: [/\b(?:cigars?|samplers?)\s+club\b/i] },
  matching: { separateBy: [], sameCodeIsSameDeal: true },
  limits: { maxPriceUsd: 5000, maxPackSize: 500 },
};
