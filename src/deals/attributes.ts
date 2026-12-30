import type { DatabaseSync } from "node:sqlite";
import { cigars } from "../categories/cigars";
import type { AttributeConfig, CategoryConfig } from "../categories/types";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z\s]+/g, " ");
const first = (list: [string, RegExp][] | undefined, text: string) => list?.find(([, re]) => re.test(text))?.[0] ?? null;

/**
 * The canonical value of an attribute, for filtering and matching ("shade" and "Connecticut Shade" are
 * both Connecticut). Only names actually printed in the field or the title are matched; nothing is
 * guessed from the brand.
 */
export function canonical(a: AttributeConfig, value: string | null | undefined, title: string): string | null {
  if (a.read) return a.read(value ?? "") ?? a.read(title);
  const v = norm(value ?? "");
  return first(a.groups, v) ?? first(a.weakGroups, v) ?? first(a.groups, norm(title));
}

const attribute = (key: string) => cigars.attributes.find((a) => a.key === key) as AttributeConfig;
const VITOLA = attribute("vitola");
const WRAPPER = attribute("wrapper");

export const vitolaGroup = (vitola: string | null | undefined, title: string) => canonical(VITOLA, vitola, title);
export const wrapperGroup = (wrapper: string | null | undefined, title: string) => canonical(WRAPPER, wrapper, title);

/** Canonical values by attribute key. */
export type AttributeValues = Record<string, string>;

export interface StoredAttribute {
  key: string;
  /** As the email printed it. */
  raw: string | null;
  canonical: string | null;
}

/** The attributes of a deal that are stored in deal_attributes (every one without a column of its own). */
export function readAttributes(c: CategoryConfig, title: string, given: Record<string, string> = {}): StoredAttribute[] {
  return c.attributes
    .filter((a) => !a.column)
    .map((a) => ({ key: a.key, raw: given[a.key] ?? null, canonical: canonical(a, given[a.key], title) }))
    .filter((a) => a.raw !== null || a.canonical !== null);
}

export const valuesOf = (list: StoredAttribute[]): AttributeValues => Object.fromEntries(list.flatMap((a) => (a.canonical ? [[a.key, a.canonical]] : [])));

/** Saves a deal's attributes. A later email can add a missing one or replace it, but never clears it. */
export function saveAttributes(db: DatabaseSync, dealId: number, list: StoredAttribute[]): void {
  if (list.length === 0) return;
  const put = db.prepare(
    `INSERT INTO deal_attributes (deal_id, key, raw, canonical) VALUES (?, ?, ?, ?)
     ON CONFLICT(deal_id, key) DO UPDATE SET raw = COALESCE(excluded.raw, raw), canonical = COALESCE(excluded.canonical, canonical)`,
  );
  for (const a of list) put.run(dealId, a.key, a.raw, a.canonical);
}

/** Canonical attribute values for many deals at once. */
export function loadAttributes(db: DatabaseSync, ids: number[]): Map<number, AttributeValues> {
  const out = new Map<number, AttributeValues>();
  // Chunks keep each statement far below SQLite's variable limit.
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const rows = db
      .prepare(`SELECT deal_id, key, canonical FROM deal_attributes WHERE canonical IS NOT NULL AND deal_id IN (${chunk.map(() => "?").join(",")})`)
      .all(...chunk) as unknown as { deal_id: number; key: string; canonical: string }[];
    for (const r of rows) {
      const values = out.get(r.deal_id) ?? {};
      values[r.key] = r.canonical;
      out.set(r.deal_id, values);
    }
  }
  return out;
}
