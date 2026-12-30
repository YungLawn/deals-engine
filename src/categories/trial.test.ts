import { test } from "node:test";
import assert from "node:assert/strict";
import { openMemoryDb } from "../db";
import { validateDeals, dealTool } from "../extract/schema";
import { isSubscription } from "../extract/subscription";
import { canonical } from "../deals/attributes";
import { compareProducts } from "../deals/compare";
import { mergeSamePageDeals } from "../deals/samePage";
import { listFacets, searchDeals, upsertDeals } from "../deals/store";
import { approveSender } from "../mail/senders";
import { recordUsage } from "../ingest/usage";
import { categoryReport, handCheckCsv } from "../ops/trial";
import { bottleSize, fragrance } from "./fragrance";
import { golf } from "./golf";
import { unitSuffix } from "./index";
import type { CategoryConfig } from "./types";

const NOW = new Date("2027-01-05T15:00:00Z");
const day = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
const LINKS = ["https://shop.example/a", "https://shop.example/b"];

function setup() {
  const db = openMemoryDb();
  db.prepare("INSERT INTO messages (message_id, sender_domain, from_addr, subject, received_at, auth_ok, status) VALUES ('m1','a.example','d@a.example','s',?,1,'extracted')").run(NOW.toISOString());
  return db;
}
/** What the model answers, through validation, into the database: the path a real email takes. */
const read = (c: CategoryConfig, ...deals: object[]) => validateDeals({ deals }, { links: LINKS, emailDate: NOW, category: c }).deals;
const sauvage = (over: object = {}) => ({ title: "Dior Sauvage Eau de Parfum 3.4 oz", kind: "fragrance", brand: "Dior", line: "Sauvage", concentration: "Eau de Parfum", size: "3.4 oz", pack_label: "3.4 oz bottle", pack_size: 1, sale_price: 99, ...over });
const proV1 = (over: object = {}) => ({ title: "Titleist Pro V1 Golf Balls", kind: "ball", brand: "Titleist", line: "Pro V1", pack_label: "dozen", pack_size: 12, sale_price: 48, ...over });

test("bottle sizes: ounces become the size on the box, ml is taken as printed", () => {
  for (const [text, ml] of [["3.4 oz", "100 ml"], ["3.3 fl. oz", "100 ml"], ["1.7oz", "50 ml"], ["1.6 oz", "50 ml"], ["6.7 fl oz", "200 ml"], ["4.2 oz", "125 ml"], [".33 oz", "10 ml"], ["2.5 oz", "75 ml"], ["1 oz", "30 ml"], ["100ml", "100 ml"], ["3.4 oz / 100 ml", "100 ml"], ["7.5 ml", "7.5 ml"], ["Chanel No 5", null], ["212 VIP", null], ["", null]] as const) {
    assert.equal(bottleSize(text), ml, text);
  }
});

test("fragrance: price per ml from the printed size, and none when the size isn't known", () => {
  const [one, two, noSize, set, from] = read(
    fragrance,
    sauvage(),
    sauvage({ title: "Dior Sauvage EDP 50 ml, set of 2", size: "50 ml", pack_label: "2 bottles", pack_size: 2, sale_price: 110 }),
    sauvage({ title: "Dior Sauvage Eau de Parfum", size: undefined, pack_label: "bottle" }),
    { title: "Versace Eros Gift Set 3.4 oz + 0.3 oz", kind: "set", pack_size: 1, sale_price: 70 },
    { title: "Designer fragrances 3.4 oz", kind: "fragrance", pack_size: 1, sale_price: 19.99, conditions: "starting at" },
  );
  assert.deepEqual([one.unitQty, one.unitPriceCents], [100, 99]);
  assert.deepEqual([two.unitQty, two.unitPriceCents], [100, 110], "two 50 ml bottles are 100 ml");
  for (const d of [noSize, set, from]) assert.deepEqual([d.unitQty, d.unitPriceCents], [undefined, undefined], d.title);
  assert.equal(unitSuffix({ category: "fragrance", kind: "fragrance" }), "/ml");
});

test("fragrance: concentration, gender and packaging come only from what is printed", () => {
  const value = (key: string, given: string | null, title: string) => canonical(fragrance.attributes.find((a) => a.key === key)!, given, title);
  assert.equal(value("concentration", null, "Bleu de Chanel Eau de Parfum"), "EDP", "eau de parfum is not parfum");
  assert.equal(value("concentration", null, "Bleu de Chanel Parfum"), "Parfum");
  assert.equal(value("concentration", null, "Parfums de Marly Delina"), null, "a brand called Parfums states nothing");
  assert.equal(value("concentration", "Extrait de Parfum", "x"), "Extrait");
  assert.equal(value("gender", null, "Eternity for Women"), "Women");
  assert.equal(value("gender", "Men's", "x"), "Men");
  assert.equal(value("gender", null, "CK One for Men and Women"), "Unisex");
  assert.equal(value("presentation", null, "Sauvage EDP (Tester)"), "Tester");
  assert.equal(value("presentation", null, "Libre refillable bottle"), null);
});

test("fragrance: the same bottle matches across shops and spellings; look-alikes don't", () => {
  const db = setup();
  const add = (shop: string, over: object) => upsertDeals(db, 1, shop, read(fragrance, sauvage(over)), NOW, fragrance);
  add("Alpha", {});
  add("Beta", { title: "Christian Dior Sauvage EDP Spray 100ml", brand: "Christian Dior", line: "Christian Dior Sauvage", concentration: "EDP", size: "100 ml", sale_price: 92 });
  add("Gamma", { title: "Dior Sauvage EDP 100ml Tester", presentation: "tester", sale_price: 70 });
  add("Gamma", { title: "Dior Sauvage EDT 3.4 oz", concentration: "EDT", sale_price: 60 });
  add("Gamma", { title: "Dior Sauvage EDP 2 oz", size: "2 oz", sale_price: 50 });
  add("Gamma", { title: "Dior Sauvage 3.4 oz", concentration: undefined, sale_price: 40 });

  const r = compareProducts(db, { now: NOW, category: "fragrance" });
  assert.equal(r.compared, 1);
  assert.deepEqual(r.groups[0].offers.map((o) => [o.deal.retailer, o.unit]), [["Beta", 92], ["Alpha", 99]], "the cheaper tester is not the best price");
  assert.equal(compareProducts(db, { now: NOW, key: r.groups[0].key }).groups.length, 1);
  assert.equal(compareProducts(db, { now: NOW, category: "golf" }).groups.length, 0);

  const lancome = read(fragrance, sauvage({ brand: "Lancôme", line: "Idôle", title: "Lancôme Idôle Eau de Parfum 3.4 oz" }), sauvage({ brand: "Lancome", line: "Idole", title: "Lancome Idole 100ml EDP" }));
  upsertDeals(db, 1, "Alpha", [lancome[0]], NOW, fragrance);
  upsertDeals(db, 1, "Beta", [lancome[1]], NOW, fragrance);
  assert.equal(compareProducts(db, { now: NOW }).compared, 2, "accents don't matter");
  assert.equal(searchDeals(db, { now: NOW, q: "lancome idole" }).length, 2);
});

test("fragrance: deals can be filtered and searched by attribute", () => {
  const db = setup();
  upsertDeals(db, 1, "Alpha", read(fragrance, sauvage(), sauvage({ title: "Versace Eros EDT 100 ml Maduro", brand: "Versace", line: "Eros", concentration: "EDT", size: "100 ml", sale_price: 55 })), NOW, fragrance);
  assert.deepEqual(listFacets(db, fragrance, "fragrance", NOW).concentration.map((f) => f.name), ["EDP", "EDT"]);
  assert.deepEqual(searchDeals(db, { now: NOW, attributes: { concentration: "EDT" } }).map((d) => d.brand), ["Versace"]);
  assert.equal(searchDeals(db, { now: NOW, q: "sauvage edp 100" }).length, 1, "the canonical words are searchable");
  assert.equal(searchDeals(db, { now: NOW, q: "eros" })[0].wrapper_group, null, "cigar columns stay empty");
});

test("different products are never merged, however alike their titles; a real repeat still is", () => {
  const db = setup();
  const page = "https://shop.example/sale";
  const same = { sale_price: 59.99, expires_on: "2027-01-10", promo_code: "JAN20" };
  // One sale page, one code, one price, one end date: four ways these could be taken for the same deal.
  upsertDeals(db, 1, "Alpha", read(fragrance,
    sauvage({ ...same, title: "Versace Eros Eau de Toilette Spray", brand: "Versace", line: "Eros", concentration: "EDT" }),
    sauvage({ ...same, title: "Versace Eros Flame Eau de Toilette Spray", brand: "Versace", line: "Eros Flame", concentration: "EDT" }),
    sauvage({ ...same, title: "Versace Dylan Blue Eau de Toilette Spray", brand: "Versace", line: "Dylan Blue", concentration: "EDT" }),
    sauvage({ title: "Dior Sauvage Eau de Parfum 2 oz", size: "2 oz", concentration: undefined, sale_price: 80 }),
    sauvage({ title: "Dior Sauvage Eau de Parfum 3.4 oz", concentration: undefined, sale_price: 99 }),
  ), NOW, fragrance);
  db.prepare("UPDATE deals SET url = ?, link_url = ?, link_final_url = ?, link_status = 'ok'").run(page, page, page);
  assert.equal(mergeSamePageDeals(db, NOW), 0);
  assert.equal(searchDeals(db, { now: NOW }).length, 5);

  upsertDeals(db, 1, "Alpha", read(fragrance, sauvage({ title: "Final hours: Dior Sauvage Eau de Parfum 3.4 oz", sale_price: 95 })), day(1), fragrance);
  db.prepare("UPDATE deals SET url = ?, link_url = ?, link_final_url = ?, link_status = 'ok'").run(page, page, page);
  assert.equal(mergeSamePageDeals(db, day(1)), 1, "the same bottle re-headlined is one deal");
});

test("golf: balls are priced per ball, whatever way the pack is counted", () => {
  const qty = (over: object) => read(golf, proV1(over))[0].unitQty;
  assert.equal(qty({}), 12);
  assert.equal(qty({ pack_size: 1 }), 12, "the model counted one dozen");
  assert.equal(qty({ pack_label: "2 dozen", pack_size: 2 }), 24);
  assert.equal(qty({ pack_label: "per dozen, buy 3+", pack_size: 1 }), 12);
  assert.equal(qty({ pack_label: "half dozen", pack_size: 6 }), 6);
  assert.equal(qty({ pack_label: "3 sleeves", pack_size: 3 }), 9);
  assert.equal(qty({ pack_label: "15-ball pack", pack_size: 15 }), 15);
  assert.equal(qty({ pack_label: undefined, pack_size: undefined, title: "Titleist Pro V1 (1 Dozen)" }), 12);
  assert.equal(qty({ pack_label: "box", pack_size: 1 }), undefined, "a box of unknown size");
  assert.equal(read(golf, proV1())[0].unitPriceCents, 400);
  assert.equal(unitSuffix({ category: "golf", kind: "ball" }), "/ball");
  assert.equal(unitSuffix({ category: "golf", kind: "club" }), " each");
});

test("golf: a club is one item, and used, left-handed or graphite versions are other products", () => {
  const db = setup();
  const irons = (shop: string, over: object = {}) => upsertDeals(db, 1, shop, read(golf, { title: "TaylorMade Qi10 Irons", kind: "club", brand: "TaylorMade", line: "Qi10", club_type: "iron set", set_makeup: "5-PW", shaft: "steel", pack_label: "5-PW", pack_size: 1, sale_price: 799, ...over }), NOW, golf);
  irons("Alpha");
  irons("Beta", { brand: "Taylor Made", line: "Qi10 Iron Set", condition: "new", hand: "right", sale_price: 749 });
  irons("Gamma", { condition: "pre-owned, very good", sale_price: 499 });
  irons("Delta", { hand: "left", sale_price: 599 });
  irons("Epsilon", { shaft: "graphite", sale_price: 699 });
  irons("Zeta", { set_makeup: "6-PW", sale_price: 650 });
  const r = compareProducts(db, { now: NOW });
  assert.equal(r.compared, 1);
  assert.deepEqual(r.groups[0].offers.map((o) => [o.deal.retailer, o.unit]), [["Beta", 74900], ["Alpha", 79900]]);

  const hand = golf.attributes.find((a) => a.key === "hand")!;
  assert.equal(canonical(hand, null, "Hurry, only 3 left!"), null);
  assert.equal(canonical(hand, null, "Elyte Driver (Left-Handed)"), "Left");
});

test("golf: overrun and colored balls are not compared with new white ones", () => {
  const db = setup();
  upsertDeals(db, 1, "Alpha", read(golf, proV1()), NOW, golf);
  upsertDeals(db, 1, "Beta", read(golf, proV1({ title: "Titleist Pro V1 Overruns", condition: "logo overrun", sale_price: 36 })), NOW, golf);
  upsertDeals(db, 1, "Gamma", read(golf, proV1({ title: "Titleist Pro V1 Yellow", line: "Pro V1 Yellow", sale_price: 40 })), NOW, golf);
  upsertDeals(db, 1, "Delta", read(golf, proV1({ title: "Titleist Pro V1x", line: "Pro V1x", sale_price: 41 })), NOW, golf);
  assert.equal(compareProducts(db, { now: NOW }).compared, 0);
  upsertDeals(db, 1, "Epsilon", read(golf, proV1({ line: "Pro V1 Golf Balls", color: "white", sale_price: 45 })), NOW, golf);
  assert.equal(compareProducts(db, { now: NOW }).compared, 1);
});

test("offers that aren't deals are left out in each category", () => {
  assert.equal(isSubscription("Fragrance subscription, first month half off", null, fragrance), true);
  assert.equal(isSubscription("Scent of the Month: Versace Eros $49.99", null, fragrance), false);
  assert.equal(isSubscription("Ball club: 2 dozen every 3 months", null, golf), true);
  assert.equal(isSubscription("Club Champion fitting 20% off", null, golf), false, "a golf club is not a club");
  assert.equal(read(golf, { title: "Extra 20% trade-in credit", kind: "promo", discount_percent: 20 }).length, 0);
  assert.equal(read(golf, { title: "Callaway Elyte Driver", kind: "club", sale_price: 499, conditions: "trade-ins welcome" }).length, 1, "a priced club stays");
  assert.equal(read(fragrance, { title: "A humidor", kind: "cigar", sale_price: 20 })[0].kind, "other", "another category's kind is unknown here");
  assert.deepEqual(dealTool(golf).input_schema.properties.deals.items.properties.kind.enum, ["ball", "club", "bag", "apparel", "accessory", "promo", "other"]);
});

test("the trial report counts each category on its own, inside the window only", () => {
  const db = openMemoryDb();
  approveSender(db, "a.example", "Alpha", NOW, "fragrance");
  approveSender(db, "b.example", "Beta", NOW, "fragrance");
  approveSender(db, "g.example", "Golfers", NOW, "golf");
  const mail = db.prepare("INSERT INTO messages (message_id, sender_domain, from_addr, subject, received_at, auth_ok, status, detail, category) VALUES (?,?,'x','=1+1',?,1,?,?,?)");
  let n = 0;
  const add = (domain: string, at: Date, status = "extracted", detail: string | null = null, category: string | null = "fragrance") => Number(mail.run(`m${++n}`, domain, at.toISOString(), status, detail, category).lastInsertRowid);
  // One week, Jan 4 to 10: Alpha 4 emails (from a subdomain too), Beta 2, and one the week before.
  const m1 = add("mail.a.example", day(0));
  add("a.example", day(1), "skipped", "same email as #1; not read again");
  add("a.example", day(2), "skipped", "no prices in the email");
  add("a.example", day(3), "new", null, null);
  const m2 = add("b.example", day(1));
  add("b.example", day(2), "skipped", "no deals found");
  add("b.example", day(-7));
  add("g.example", day(1), "extracted", null, "golf");
  upsertDeals(db, m1, "Alpha", read(fragrance, sauvage({ expires_on: "2027-01-09" }), { title: "20% off sitewide", kind: "promo", discount_percent: 20 }), NOW, fragrance);
  upsertDeals(db, m2, "Beta", read(fragrance, sauvage({ sale_price: 92 }), { title: "Gift set", kind: "set", sale_price: 50 }), NOW, fragrance);
  upsertDeals(db, m1, "Old", read(fragrance, sauvage({ sale_price: 80 })), day(-9), fragrance);
  recordUsage(db, { input: 3000, output: 1000, images: 0 }, NOW, "fragrance");
  recordUsage(db, { input: 9000, output: 0, images: 0 }, day(-9), "fragrance");
  recordUsage(db, { input: 500, output: 0, images: 0 }, NOW, "golf");

  const w = { from: "2027-01-04", to: "2027-01-10" };
  const r = categoryReport(db, fragrance, w, 600);
  assert.deepEqual(r.measures.map((m) => [m.value, m.pass]), [
    [3, true], // median of 4 and 2
    [3 / 5, true], // the resend counts, the unread one doesn't yet
    [1 / 4, false],
    [2 / 3, true],
    [2 / 3, true], // the gift set has no price per ml
    [1000, true],
  ]);
  assert.match(r.notes.join(" "), /1 emails haven't been read/);
  assert.equal(categoryReport(db, fragrance, w).measures[5].pass, null, "no baseline, no verdict");
  assert.equal(categoryReport(db, golf, { from: "2027-02-01", to: "2027-02-07" }).measures[1].value, null);

  const csv = handCheckCsv(db, fragrance, w, 2, () => 0);
  assert.equal(csv.trim().split("\r\n").length, 3, "a header and two deals");
  assert.match(csv, /"'=1\+1"/, "a subject can't become a spreadsheet formula");
});
