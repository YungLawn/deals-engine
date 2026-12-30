import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { parseArgs } from "node:util";
import { enabledCategories } from "../src/categories";
import { getDb } from "../src/db";
import { categoryReport, formatReport, handCheckCsv, tokensPerDeal } from "../src/ops/trial";

/**
 * npm run trial:report -- --from 2027-01-04 --to 2027-01-17
 *   --baseline <file>  another copy of the app's database, for the cost comparison (opened read-only)
 *   --sample <n>       also write n random deals per category to a CSV beside the database, to check by hand
 */
const { values } = parseArgs({ options: { from: { type: "string" }, to: { type: "string" }, baseline: { type: "string" }, sample: { type: "string" } } });
const isDay = (s: string | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s));

function main() {
  const { from, to } = values;
  if (!isDay(from) || !isDay(to) || from > to) throw new Error("Give the first and last day: npm run trial:report -- --from 2027-01-04 --to 2027-01-17");
  let baseline: number | null = null;
  if (values.baseline) {
    if (!existsSync(values.baseline)) throw new Error(`No database at ${values.baseline}`);
    const other = new DatabaseSync(values.baseline, { readOnly: true });
    baseline = tokensPerDeal(other);
    other.close();
  }
  const db = getDb();
  console.log(`${from} to ${to}\n`);
  for (const c of enabledCategories()) {
    console.log(`${formatReport(categoryReport(db, c, { from, to }, baseline))}\n`);
    if (values.sample) {
      const file = path.join(path.dirname(process.env.DB_PATH ?? path.join(process.cwd(), "data", "app.db")), `hand-check-${c.id}.csv`);
      // The BOM makes Excel read accents correctly.
      writeFileSync(file, "\ufeff" + handCheckCsv(db, c, { from, to }, Math.max(1, Math.floor(Number(values.sample)) || 30)), { mode: 0o600 });
      console.log(`Deals to check by hand: ${file}\n`);
    }
  }
}

try {
  main();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
