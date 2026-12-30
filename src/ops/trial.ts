import type { DatabaseSync } from "node:sqlite";
import { CATEGORIES } from "../categories";
import type { CategoryConfig } from "../categories/types";
import { loadAttributes, type AttributeValues } from "../deals/attributes";
import { appTimeZone, localDate } from "../lib/dates";

/**
 * Measures how well a product category works as a source of deals: how often its shops write, how many
 * emails hold a real deal, how many deals say when they end, and how well products match across shops.
 * Only reads the database, and reports counts, never what an email says.
 */
export interface Measure {
  name: string;
  /** Null when there is nothing to measure yet. */
  value: number | null;
  /** The value and what it was counted from, for people. */
  text: string;
  /** Null when the bar can't be judged (no data, or no baseline to compare with). */
  pass: boolean | null;
  bar: string;
}

export interface CategoryReport {
  category: string;
  measures: Measure[];
  /** Worth knowing, but without a bar. */
  notes: string[];
}

/** The pass bars. Set them before a measured run starts, so its results can't move them. */
export const BARS = { emailsPerShopWeek: 3, emailsWithDeal: 0.5, endStated: 0.4, matched: 0.2, unitPrice: 0.6, costTimesBaseline: 2 };

export interface TrialWindow {
  /** First and last day, YYYY-MM-DD in the app's timezone, both included. */
  from: string;
  to: string;
}

interface Message { sender_domain: string; received_at: string; status: string; detail: string | null; category: string | null }
interface Deal {
  id: number; retailer: string; title: string; kind: string; brand: string | null; line: string | null; product_key: string | null; unit_qty: number | null; pack_label: string | null; conditions: string | null; promo_code: string | null;
  sale_price_cents: number | null; unit_price_cents: number | null; discount_pct: number | null; expires_at: string | null; end_set_at: string | null; first_seen_at: string; last_seen_at: string;
}

const DAY = 86_400_000;
const pct = (n: number) => `${Math.round(n * 100)}%`;
const median = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/** A resend, or banners already read, repeats deals the app has: the email did hold a deal, reading it again was just avoided. */
const heldDeal = (m: Message) => m.status === "extracted" || (m.status === "skipped" && /^(same email as|banner images already read)/.test(m.detail ?? ""));

/** Deals advertised at any time in the window. */
function dealsIn(db: DatabaseSync, category: string, w: TrialWindow): Deal[] {
  const day = (iso: string) => localDate(new Date(iso), appTimeZone());
  const rows = db.prepare("SELECT * FROM deals WHERE category = ? AND hidden = 0 ORDER BY id").all(category) as unknown as Deal[];
  return rows.filter((d) => day(d.first_seen_at) <= w.to && day(d.last_seen_at) >= w.from);
}

export function categoryReport(db: DatabaseSync, category: CategoryConfig, w: TrialWindow, baselineTokensPerDeal: number | null = null): CategoryReport {
  const weeks = (Date.parse(w.to) - Date.parse(w.from) + DAY) / (7 * DAY);
  const senders = (db.prepare("SELECT domain, retailer, category FROM senders WHERE status = 'approved'").all() as { domain: string; retailer: string; category: string }[])
    .sort((a, b) => b.domain.length - a.domain.length);
  const shopOf = (domain: string) => senders.find((s) => domain === s.domain || domain.endsWith(`.${s.domain}`));
  // A shop can write from more than one domain, so shops are counted by name.
  const perShop = new Map<string, number>(senders.filter((s) => s.category === category.id).map((s) => [s.retailer.toLowerCase(), 0]));

  const mails = (db.prepare("SELECT sender_domain, received_at, status, detail, category FROM messages WHERE status != 'quarantined'").all() as unknown as Message[]).filter((m) => {
    const day = localDate(new Date(m.received_at), appTimeZone());
    const shop = shopOf(m.sender_domain);
    return !!shop && (m.category ?? shop.category) === category.id && day >= w.from && day <= w.to;
  });
  for (const m of mails) {
    const shop = shopOf(m.sender_domain)!.retailer.toLowerCase();
    perShop.set(shop, (perShop.get(shop) ?? 0) + 1);
  }
  const read = mails.filter((m) => m.status !== "new");
  const withDeal = read.filter(heldDeal).length;

  const deals = dealsIn(db, category.id, w);
  const priced = deals.filter((d) => d.sale_price_cents !== null);
  const shopsByKey = new Map<string, Set<string>>();
  for (const d of priced) if (d.product_key) shopsByKey.set(d.product_key, (shopsByKey.get(d.product_key) ?? new Set()).add(d.retailer.toLowerCase()));
  const matched = priced.filter((d) => d.product_key && shopsByKey.get(d.product_key)!.size >= 2).length;
  const stated = deals.filter((d) => d.expires_at && !d.end_set_at).length;
  const trusted = priced.filter((d) => d.unit_qty !== null).length;
  const tokens = (db.prepare("SELECT TOTAL(input_tokens + output_tokens) AS t FROM category_usage WHERE category = ? AND day >= ? AND day <= ?").get(category.id, w.from, w.to) as { t: number }).t;

  const share = (name: string, n: number, of: number, what: string, bar: number): Measure => ({
    name, value: of ? n / of : null, text: of ? `${pct(n / of)} (${n} of ${of} ${what})` : `no ${what} yet`, pass: of ? n / of >= bar : null, bar: `${pct(bar)} or more`,
  });
  const weekly = perShop.size ? median([...perShop.values()]) / weeks : null;
  const cost = deals.length && tokens ? tokens / deals.length : null;
  const costBar = `within ${BARS.costTimesBaseline}x of the baseline`;

  const count = (kind: string) => deals.filter((d) => d.kind === kind).length;
  const waiting = mails.length - read.length;
  const silent = [...perShop.values()].filter((n) => n === 0).length;
  return {
    category: category.id,
    measures: [
      { name: "Emails per shop per week", value: weekly, text: weekly === null ? "no approved shops yet" : `${weekly.toFixed(1)} (median of ${perShop.size} shops, ${mails.length} emails)`, pass: weekly === null ? null : weekly >= BARS.emailsPerShopWeek, bar: `${BARS.emailsPerShopWeek} or more` },
      share("Emails with a real deal", withDeal, read.length, "emails read", BARS.emailsWithDeal),
      share("End date stated", stated, deals.length, "deals", BARS.endStated),
      share("Same product at 2+ shops", matched, priced.length, "priced deals", BARS.matched),
      share("Trustworthy price per unit", trusted, priced.length, "priced deals", BARS.unitPrice),
      {
        name: "Tokens per deal", value: cost,
        text: cost === null ? "no usage yet" : `${Math.round(cost).toLocaleString("en-US")}${baselineTokensPerDeal ? ` (baseline ${Math.round(baselineTokensPerDeal).toLocaleString("en-US")})` : ""}`,
        pass: cost === null || !baselineTokensPerDeal ? null : cost <= baselineTokensPerDeal * BARS.costTimesBaseline,
        bar: baselineTokensPerDeal ? costBar : `${costBar}; none given`,
      },
    ],
    notes: [
      `Deals by type: ${[...category.kinds.map((k) => k.id), "promo", "other"].map((k) => `${count(k)} ${k}`).join(", ")}.`,
      ...(waiting ? [`${waiting} emails haven't been read yet, so these numbers will move.`] : []),
      ...(silent ? [`${silent} approved shops sent nothing in this window.`] : []),
      ...(read.some((m) => m.status === "failed") ? [`${read.filter((m) => m.status === "failed").length} emails failed to read (Senders page).`] : []),
    ],
  };
}

/** Tokens per deal in another copy of the app, over its whole history: what a category is compared with. Opened read-only. */
export function tokensPerDeal(db: DatabaseSync): number | null {
  const r = db.prepare("SELECT (SELECT TOTAL(input_tokens + output_tokens) FROM api_usage) AS tokens, (SELECT COUNT(*) FROM deals WHERE hidden = 0) AS deals").get() as { tokens: number; deals: number };
  return r.tokens && r.deals ? r.tokens / r.deals : null;
}

export function formatReport(r: CategoryReport): string {
  const name = CATEGORIES.find((c) => c.id === r.category)?.labels.name ?? r.category;
  const verdict = (p: boolean | null) => (p === null ? "  ? " : p ? "pass" : "FAIL");
  const rows = r.measures.map((m) => `  ${verdict(m.pass)}  ${m.name.padEnd(28)} ${m.text}  [bar: ${m.bar}]`);
  const passed = r.measures.filter((m) => m.pass).length;
  return [
    name,
    ...rows,
    `  ${passed} of ${r.measures.length} measured bars passed. Two more are judged by hand: extraction accuracy and sign-up friction.`,
    ...r.notes.map((n) => `  ${n}`),
  ].join("\n");
}

/** One CSV cell. Text that a spreadsheet would run as a formula is kept as text. */
const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return `"${(/^[=+\-@\t]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
};

/** Random deals to check by hand against their emails, as CSV with empty columns for the answers. */
export function handCheckCsv(db: DatabaseSync, category: CategoryConfig, w: TrialWindow, size = 30, random: () => number = Math.random): string {
  const deals = dealsIn(db, category.id, w);
  for (let i = deals.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deals[i], deals[j]] = [deals[j], deals[i]];
  }
  const picked = deals.slice(0, size);
  const attributes = loadAttributes(db, picked.map((d) => d.id));
  const source = db.prepare("SELECT m.subject, m.received_at FROM deals d JOIN messages m ON m.id = d.message_id WHERE d.id = ?");
  const usd = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2));
  const list = (a: AttributeValues = {}) => category.attributes.flatMap((x) => (a[x.key] ? [`${x.label}: ${a[x.key]}`] : [])).join("; ");
  const head = ["Shop", "Email subject", "Email date", "Title", "Type", "Brand", "Name", "Details", "Pack", "Price", "Unit price", "% off", "Code", "Ends", "Conditions", "Title right?", "Price right?", "Size right?", "End date right?"];
  const rows = picked.map((d) => {
    const m = source.get(d.id) as { subject: string; received_at: string };
    return [d.retailer, m.subject, m.received_at.slice(0, 10), d.title, d.kind, d.brand, d.line, list(attributes.get(d.id)), d.pack_label, usd(d.sale_price_cents), usd(d.unit_price_cents), d.discount_pct, d.promo_code, d.expires_at, d.conditions, "", "", "", ""];
  });
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
