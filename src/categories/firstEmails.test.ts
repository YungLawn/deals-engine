import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openDb, openMemoryDb } from "../db";
import { searchDeals, upsertDeals } from "../deals/store";
import { validateDeals } from "../extract/schema";
import { isOtherGoods } from "../extract/subscription";
import { formatDiscount } from "../lib/format";
import { statedEnd } from "../lib/statedEnd";
import { fragrance } from "./fragrance";
import { golf } from "./golf";

// Titles and wording from the first real emails of the trial (December 2026).
const SENT = new Date("2026-12-18T15:00:00Z");
const read = (...deals: object[]) => validateDeals({ deals }, { links: ["https://shop.example/a"], emailDate: SENT, category: fragrance });

test("a perfume shop's offers on watches, bags and clothing are left out; fragrance offers stay", () => {
  const out = ["Panerai Super Sale - Up To 35% Off Watches", "New Year's Sale: Tissot, Citizen, Invicta up to 92% off", "Last Minute Deals: Omega - Extra $5,000 Off, Up To 58% Off", "Holiday Bag Clearance: Burberry, Chloe, Fendi and more", "RAY-BAN Hexagonal Green Classic Sunglasses", "MONTBLANC Meisterstuck Platinum Pen", "BURBERRY Check Cashmere Fringed Happy Scarf", "FERRAGAMO Salvatore Embossed Card Case", "CELINE Triomphe Canvas and Calfskin Clutch", "VERSACE Greca Logo Two-tone Ladies Watch", "Designer Fashion Clearance - Up To 77% Off MK, Marc Jacobs, Kenzo", "Franck Muller Vanguard watch (up to 64% off, End of Year Bonus Watch Sale)", "Zenith + Blancpain + Hublot - Coupons Added: Up To 47% Off", "Jomashop Holiday Sale: Breitling - More Deals Added: Up To 55% Off"];
  for (const title of out) assert.equal(isOtherGoods({ title }, fragrance), true, title);
  const stay = ["Byredo, Lattafa, Tom Ford, Yves Saint Laurent fragrance Christmas Event", "Never Pay Retail: up to 80% off", "Parfums de Marly Layton Travel Set", "BYREDO Mini Sets", "Gucci brand sale", "Christmas Sale: Niche Scents (Xerjoff, bdk, Jo Milano)", "Burberry Brit Sheer EDT Spray 3.3 oz", "Gucci watches and perfumes up to 40% off", "Juliette Has a Gun Citizen Queen", "Black Bag EDP by Example"];
  for (const title of stay) assert.equal(isOtherGoods({ title }, fragrance), false, title);
  assert.equal(isOtherGoods({ title: "Midnight Watch", details: ["Eau de Parfum", "3.4 oz"] }, fragrance), false, "a printed size makes it a bottle");
  assert.equal(isOtherGoods({ title: "Golf bags up to 40% off" }, golf), false, "each category has its own list");

  const r = read({ title: out[0], kind: "promo", discount_percent: 35 }, { title: stay[4], kind: "promo", discount_percent: 40 });
  assert.deepEqual(r.deals.map((d) => d.title), ["Gucci brand sale"]);
  assert.match(r.problems[0], /not a fragrance/);
});

test("an end date that is only in the deal's words is used", () => {
  const end = (text: string, sent = "2026-12-18") => statedEnd(text, sent)?.date ?? null;
  assert.equal(end("Up to 74% off; expires 12/22"), "2026-12-22");
  assert.equal(end("expires 01/01"), "2027-01-01", "the next January, not the last one");
  assert.equal(end("COUPON EXPIRES 1/8/27 AT 11:59 PM EST"), "2027-01-08");
  assert.equal(end("Sale ends Sunday, January 3rd"), "2027-01-03");
  assert.equal(end("valid through Dec. 31, 2026"), "2026-12-31");
  assert.equal(end("ends 2/30"), null, "not a date");
  assert.equal(end("expires 12/22/2024"), null, "long past");
  for (const text of ["up to 74% off", "ends Sunday", "open 24/7", "expires soon", "through 3 markets"]) assert.equal(end(text), null, text);

  const deal = { title: "Fragrance Christmas Event", kind: "promo", discount_percent: 74 };
  const [words, wrongYear, field] = read({ ...deal, conditions: "Up to 74% off; expires 12/22" }, { ...deal, conditions: "expires 12/22", expires_on: "2025-12-22" }, { ...deal, conditions: "expires 12/22", expires_on: "2026-12-21", ends_text: "ends Monday" }).deals;
  assert.deepEqual([words.expiresAt, words.endsText], ["2026-12-22", "expires 12/22"]);
  assert.equal(wrongYear.expiresAt, "2026-12-22");
  assert.deepEqual([field.expiresAt, field.endsText], ["2026-12-21", "ends Monday"], "the model's own date comes first");
});

test("'up to' stays in the headline of a sale, but not next to a product's own price", () => {
  const d = { title: "Gucci brand sale", conditions: "Up to 40% off; no code needed", discount_pct: 40, sale_price_cents: null };
  assert.equal(formatDiscount(d), "up to 40% off");
  assert.equal(formatDiscount({ ...d, conditions: "50% off, up to 3 items", discount_pct: 50 }), "50% off");
  assert.equal(formatDiscount({ ...d, sale_price_cents: 5000 }), "40% off");
  assert.equal(formatDiscount({ ...d, conditions: null }), "40% off");
});

test("a fragrance named after its brand can be compared", () => {
  const db = openMemoryDb();
  db.prepare("INSERT INTO messages (message_id, sender_domain, from_addr, subject, received_at, auth_ok, status) VALUES ('m1','a.example','d@a.example','s',?,1,'extracted')").run(SENT.toISOString());
  const joop = { title: "Joop! by Joop! EDT Spray 6.7 oz", kind: "fragrance", brand: "Joop!", line: "Joop!", concentration: "EDT", size: "6.7 oz", discount_percent: 50 };
  upsertDeals(db, 1, "Shop", read(joop, { ...joop, title: "Joop EDT 4.2 oz", line: undefined, size: "4.2 oz" }).deals, SENT, fragrance);
  assert.deepEqual(searchDeals(db, { now: SENT }).map((d) => d.product_key).sort(), ["fragrance|joop|joop|edt|200 ml|", null].sort());
});

test("deals saved before these rules are corrected once, when the app starts", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deals-"));
  const file = path.join(dir, "app.db");
  try {
    const db = openDb(file);
    db.prepare("INSERT INTO messages (message_id, sender_domain, from_addr, subject, received_at, auth_ok, status) VALUES ('m1','a.example','d@a.example','s',?,1,'extracted')").run(SENT.toISOString());
    const promo = (title: string, conditions: string) => ({ title, kind: "promo", discountPct: 30, conditions });
    upsertDeals(db, 1, "Shop", [promo("IWC, Panerai, Hublot watches Christmas Sale", "expires 12/22"), promo("Byredo and Lattafa fragrance event", "Up to 30% off; expires 12/22"), promo("Creed brand sale", "Up to 30% off")], SENT, fragrance);
    upsertDeals(db, 1, "Smokes", [{ title: "Humidor bag", kind: "accessory", salePriceCents: 900 }], SENT);
    db.prepare("DELETE FROM state WHERE key = 'trial_rules'").run();
    db.close();
    const again = openDb(file);
    const rows = again.prepare("SELECT title, expires_at FROM deals ORDER BY id").all() as { title: string; expires_at: string | null }[];
    assert.deepEqual(rows.map((r) => [r.title, r.expires_at]), [["Byredo and Lattafa fragrance event", "2026-12-22"], ["Creed brand sale", null], ["Humidor bag", null]]);
    again.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
