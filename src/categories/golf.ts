import type { CategoryConfig, IdentityConfig, UnitConfig } from "./types";

const perBall: UnitConfig = {
  noun: "ball",
  suffix: "/ball",
  quantity: "pack",
  packWords: [
    [/\bhalf[\s-]+dozen\b/i, 6],
    [/(?:\b(\d+|two|three|four|five|six)[\s-]*)?(?<![a-z])doz(?:en)?\b/i, 12],
    [/(?:\b(\d+|two|three|four|five|six)[\s-]*)?(?<![a-z])sleeves?\b/i, 3],
  ],
  singleWords: /\b(?:per|single|one)\s+ball\b/i,
  perUnitWords: /\bper\s+(?:ball|dozen)\b|\/\s?(?:ball|dozen|dz)\b|\ba\s+dozen\b/i,
  mixedSaleWords: /\b(select|assorted|brands|models)\b/i,
};

/** A club, or a set of irons, is priced as a whole. */
const perClub: UnitConfig = {
  noun: "club",
  suffix: " each",
  quantity: "item",
  singleWords: /\b(each|single|club|per)\b/i,
  perUnitWords: /\bper\s+club\b/i,
  mixedSaleWords: /\b(clubs|drivers|irons|wedges|putters|hybrids|woods|brands|models)\b/i,
};

const brandAliases = { "taylor made": "taylormade", "callaway golf": "callaway", "cobra golf": "cobra", "srixon golf": "srixon", "ping golf": "ping", "vice golf": "vice", "snell golf": "snell" };
const commonNoise = ["golf", "the", "new", "of", "men", "single", "each"];

const ball: IdentityConfig = {
  version: 1,
  attributes: [{ key: "color", assumed: ["White"] }, { key: "condition", assumed: ["New"] }],
  noise: [...commonNoise, "ball", "pack", "dozen", "doz", "dz", "sleeve", "white", "yellow", "orange", "pink", "overrun", "logo", "recycled", "refurbished"],
  brandAliases,
};

/**
 * Strict on purpose. A steel set and a graphite set of the same irons differ by about $100, so whatever
 * a listing says about hand, shaft or set make-up has to match for it to count as the same club.
 */
const club: IdentityConfig = {
  version: 1,
  attributes: [
    { key: "club_type" },
    { key: "condition", assumed: ["New"] },
    { key: "hand", assumed: ["Right"] },
    { key: "shaft", assumed: [] },
    { key: "set_makeup", assumed: [] },
  ],
  noise: [...commonNoise, "club", "set", "driver", "fairway", "wood", "hybrid", "rescue", "iron", "wedge", "putter", "preowned", "owned", "pre", "used", "demo"],
  brandAliases,
};

export const golf: CategoryConfig = {
  id: "golf",
  labels: { singular: "golf product", plural: "golf products", name: "Golf" },
  kinds: [
    { id: "ball", description: "golf balls", unit: perBall, identity: ball },
    { id: "club", description: "a single club, an iron or wedge set, or a complete set", unit: perClub, identity: club },
    { id: "bag", description: "golf bags, carts and travel covers", unit: null },
    { id: "apparel", description: "clothing, shoes, hats and gloves", unit: null },
    { id: "accessory", description: "rangefinders, GPS units, launch monitors, training aids, headcovers, grips and similar", unit: null },
  ],
  attributes: [
    {
      key: "club_type",
      label: "Club type",
      modelHint: "For clubs: 'driver', 'fairway wood', 'hybrid', 'iron set', 'wedge', 'putter', 'complete set'.",
      rule: "club_type: for clubs only (driver, fairway wood, hybrid, iron set, wedge, putter, complete set).",
      maxLength: 40,
      filterFor: ["club"],
      groups: [
        ["Complete set", /\b(?:complete|package|boxed|full)\s+(?:golf\s+)?(?:club\s+)?set\b/],
        ["Utility iron", /\b(?:utility|driving)\s+irons?\b/],
        ["Driver", /\bdrivers?\b/],
        ["Hybrid", /\bhybrids?\b|\brescue\b/],
        ["Fairway wood", /\bfairways?\b|\bwoods?\b/],
        ["Iron set", /\birons?\b/],
        ["Wedge", /\bwedges?\b/],
        ["Putter", /\bputters?\b/],
      ],
    },
    {
      key: "condition",
      label: "Condition",
      modelHint: "Only if printed: 'new', 'pre-owned', 'demo', 'refurbished', 'overrun'. Include a printed grade, e.g. 'pre-owned, very good'.",
      rule: "condition: only if printed (pre-owned, demo, refurbished, recycled, overrun).",
      maxLength: 40,
      filterFor: ["ball", "club"],
      groups: [
        ["Pre-owned", /\bpre\s?owned\b|\bpre\s?loved\b|\blike\s+new\b/],
        ["Demo", /\bdemo\b/],
        ["Refurbished", /\b(?:refurbished|refinished|recycled|reclaimed|near\s+mint)\b|\blake\s+balls?\b/],
        ["Overrun", /\b(?:logo\s+)?overruns?\b|\bx\s?outs?\b/],
      ],
      weakGroups: [["Pre-owned", /\bused\b/], ["New", /\bnew\b/]],
    },
    {
      key: "hand",
      label: "Hand",
      modelHint: "Only if printed: 'left' or 'right'.",
      rule: "hand: left or right, only if printed for a club.",
      maxLength: 20,
      filterFor: ["club"],
      // "Only 3 left" is not a left-handed club, so the title has to say so in full.
      groups: [["Left", /\bleft\s+hand(?:ed)?\b|\blefty\b/], ["Right", /\bright\s+hand(?:ed)?\b/]],
      weakGroups: [["Left", /\b(?:left|lh)\b/], ["Right", /\b(?:right|rh)\b/]],
    },
    {
      key: "flex",
      label: "Flex",
      modelHint: "Shaft flex only if printed: 'stiff', 'regular', 'senior', 'ladies', 'x-stiff'.",
      rule: "flex: shaft flex, only if printed.",
      maxLength: 20,
      filterFor: ["club"],
      groups: [["X-Stiff", /\b(?:x|extra)\s+stiff\b/], ["Stiff", /\bstiff\b/], ["Regular", /\bregular\s+flex\b/], ["Senior", /\bsenior\s+flex\b/], ["Ladies", /\b(?:ladies|womens?)\s+flex\b/]],
      weakGroups: [["Regular", /\bregular\b/], ["Senior", /\bsenior\b/], ["Ladies", /\b(?:ladies|women|womens)\b/]],
    },
    {
      key: "shaft",
      label: "Shaft",
      modelHint: "'steel' or 'graphite', only if printed.",
      rule: "shaft: steel or graphite, only if printed.",
      maxLength: 60,
      groups: [["Graphite", /\bgraphite\b/], ["Steel", /\bsteel\b/]],
    },
    {
      key: "set_makeup",
      label: "Clubs in set",
      modelHint: "For iron sets, the clubs included as printed, e.g. '5-PW' or '4-PW, AW'.",
      rule: "set_makeup: the irons included in a set, as printed (4-PW, 5-PW+AW).",
      maxLength: 40,
      read: (text) => {
        const m = /\b([2-9])\s*(?:-|–|to|thru|through)\s*(9|pw|gw|aw|sw)\b(?:\s*[,+&/]\s*(gw|aw|sw)\b)?/i.exec(text);
        return m ? [`${m[1]}-${m[2].toUpperCase()}`, m[3]?.toUpperCase()].filter(Boolean).join(" ") : null;
      },
    },
    {
      key: "color",
      label: "Color",
      modelHint: "For golf balls, only if printed, e.g. 'yellow'.",
      rule: "color: for golf balls, only if printed.",
      maxLength: 30,
      filterFor: ["ball"],
      groups: [["Yellow", /\byellow\b/], ["Orange", /\borange\b/], ["Pink", /\bpink\b/]],
      // Also ordinary sale words ("Red Hot Deals", "Green Monday"), so only the field counts.
      weakGroups: [["White", /\bwhite\b/], ["Green", /\bgreen\b/], ["Red", /\bred\b/], ["Blue", /\bblue\b/], ["Multi", /\bmulti\w*\b|\bassorted\b/]],
    },
  ],
  // For "other"; the kinds above have their own.
  unit: { noun: "item", suffix: " each", quantity: "pack", singleWords: /\b(each|single|per)\b/i, perUnitWords: /\beach\b/i, mixedSaleWords: /\b(select|brands|styles)\b/i },
  prompt: {
    tool: "a golf price-tracking tool",
    percentExamples: ["Callaway drivers 20% off", "golf shoes up to 60% off"],
    pricingRule:
      'sale_price is the total charged for the quantity described by pack_label. For golf balls, pack_label is the pack as printed ("dozen", "2 dozen", "15-ball pack") and pack_size is the number of balls in it (12 for a dozen). For a club, an iron set or any other item, pack_label is "each" and pack_size is 1.',
    quantityRule:
      'Quantity deals such as "Buy 3+ dozen at $39.99 per dozen": sale_price is the price of one dozen, pack_label is "dozen", pack_size is 12, and the minimum quantity goes in conditions. "Buy 2 dozen, get 1 free" with a price for one dozen: record that price and put the free dozen in conditions; don\'t work out an average.',
    sameOfferExample: '"Titleist balls up to 25% off" and "Titleist Pro V1 $39.99 per dozen"',
    subscriptionNoun: "ball and gear subscriptions",
    subscriptionExamples: ["Ball subscription: 2 dozen every 3 months", "golf box of the month"],
    oneOffExample: "Putter of the Month: Odyssey Ai-One $199",
    extraRules: [
      "A product that is only pictured in a sale's banner has no discount of its own: record the sale, not the product.",
      "line: the model name (Pro V1, Qi10 Max, Elyte X), without the brand, the kind of club, the color or the condition. Keep a model year when it is printed.",
      "Skip trade-in offers (\"extra 20% trade-in credit\"): they pay for a club someone sends in, and are not a discount on a product.",
    ],
    examples: { title: "Titleist Pro V1 Golf Balls (1 Dozen)", brand: "Titleist", line: "Pro V1", packLabel: "'dozen', '2 dozen', '15-ball pack', 'each'" },
    packSizeHint: "Number of golf balls the sale_price covers (12 for a dozen). 1 for a club, an iron set or any other item.",
  },
  filters: {
    subscriptionWords: [/\bball\s+(?:club|subscription)\b/i, /\bevery\s+\d+\s+(?:weeks|months)\b/i],
    notADeal: [/\btrade[\s-]?ins?\b/i],
  },
  matching: {
    separateBy: ["club_type", "condition", "hand", "shaft", "set_makeup", "color"],
    sameCodeIsSameDeal: false,
    commonWords: ["golf", "ball", "club", "dozen", "driver", "iron", "wedge", "putter", "hybrid", "wood", "fairway", "men", "women"],
  },
  limits: { maxPriceUsd: 5000, maxPackSize: 144 },
};
