import Link from "next/link";
import Logo from "./Logo";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth/session";
import { getDb } from "@/db";
import { listBrands, listFacets, listRetailers, searchDeals, type DealSort } from "@/deals/store";
import { categoryById, enabledCategories, kindIds, SHARED_KINDS, unitFor } from "@/categories";
import { loadEndStats } from "@/deals/estimate";
import AutoSubmitSelect from "./AutoSubmitSelect";
import { DealCard } from "./DealCard";
import { loadHistory, priceContext } from "@/deals/history";
import { unitCents, watchQueryFor } from "@/deals/product";
import { listWatches } from "@/alerts/engine";
import { userOpenFlags } from "@/deals/flags";
import { tokenize } from "@/lib/text";

type Params = { q?: string; retailer?: string; brand?: string; category?: string; kind?: string; max?: string; discount?: string; sort?: string; ended?: string; soon?: string; clean?: string; flagerror?: string } & Record<string, string | undefined>;

const kindLabel = (kind: string) => (kind === "promo" ? "store-wide promo" : kind);
const num = (s?: string) => (s && Number.isFinite(Number(s)) && Number(s) > 0 ? Number(s) : undefined);

export default async function Deals({ searchParams }: { searchParams: Promise<Params> }) {
  // Anyone can browse deals; only watching and reporting need an account.
  const user = await getCurrentUser();
  if (user && !user.terms_accepted) redirect("/welcome");
  const p = await searchParams;
  const db = getDb();
  const maxDollars = num(p.max);
  const minDiscount = num(p.discount);
  const now = new Date();
  const categories = enabledCategories();
  // With one category there is nothing to choose; with several, types and their filters appear once one is picked.
  const category = categories.length === 1 ? categories[0] : categories.find((c) => c.id === p.category);
  const kinds: readonly string[] = category ? kindIds(category) : SHARED_KINDS;
  const kind = kinds.includes(p.kind ?? "") ? p.kind : undefined;
  const stats = loadEndStats(db, now);
  const facets = category && kind ? listFacets(db, category, kind, now) : {};
  // Only values that are on offer right now count, so an old address can't filter everything away.
  const attributes = Object.fromEntries(Object.entries(facets).flatMap(([key, values]) => values.filter((v) => v.name === p[key]).map((v) => [key, v.name])));
  const unit = (category && kind && unitFor(category, kind)) || category?.unit;
  const example = (category ?? categories[0]).prompt.examples;
  const brands = listBrands(db, now);
  const brand = brands.find((b) => b.name.toLowerCase() === (p.brand ?? "").toLowerCase())?.name;
  const deals = searchDeals(db, {
    now,
    brand,
    attributes,
    endsWithinDays: p.soon === "1" ? 2 : undefined,
    q: p.q,
    retailer: p.retailer || undefined,
    category: categories.length > 1 ? category?.id : undefined,
    kind,
    maxUnitCents: maxDollars ? Math.round(maxDollars * 100) : undefined,
    minDiscountPct: minDiscount ? Math.round(minDiscount) : undefined,
    includeInactive: p.ended === "1",
    hideFlagged: p.clean === "1",
    sort: (["newest", "unit", "discount", "ending"].includes(p.sort ?? "") ? p.sort : "newest") as DealSort,
    limit: 200,
  });
  const history = loadHistory(db, deals.map((d) => d.product_key).filter((k): k is string => !!k));
  const watched = new Set(user ? listWatches(db, user.id).map((w) => w.query) : []);
  const reportedByMe = user ? userOpenFlags(db, user.id) : new Set<number>();
  const openReports = user?.is_admin
    ? new Map((db.prepare("SELECT deal_id, COUNT(*) AS n FROM deal_flags WHERE resolved_at IS NULL GROUP BY deal_id").all() as unknown as { deal_id: number; n: number }[]).map((r) => [r.deal_id, r.n]))
    : new Map<number, number>();
  const retailers = listRetailers(db);
  const total = (db.prepare("SELECT COUNT(*) n FROM deals").get() as { n: number }).n;
  const filtered = !!(p.q || p.retailer || brand || category && categories.length > 1 || kind || p.max || p.discount || p.ended || p.soon || p.clean || Object.keys(attributes).length);

  return (
    <>
      <form className="filters" action="/">
        <input name="q" defaultValue={p.q} placeholder={`Search ${category?.labels.plural ?? "deals"}, e.g. ${example.brand} ${example.line}`} aria-label="Search" />
        <select name="retailer" defaultValue={p.retailer ?? ""} aria-label="Retailer">
          <option value="">All retailers</option>
          {retailers.map((r) => <option key={r}>{r}</option>)}
        </select>
        <select name="brand" defaultValue={brand ?? ""} aria-label="Brand">
          <option value="">All brands</option>
          {brands.map((b) => <option key={b.name} value={b.name}>{b.name} ({b.count})</option>)}
        </select>
        {categories.length > 1 && (
          <AutoSubmitSelect name="category" defaultValue={category?.id ?? ""} aria-label="Category">
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.labels.name}</option>)}
          </AutoSubmitSelect>
        )}
        <AutoSubmitSelect name="kind" defaultValue={kind ?? ""} aria-label="Type">
          <option value="">All types</option>
          {kinds.map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}
        </AutoSubmitSelect>
        {category?.attributes.filter((a) => facets[a.key]?.length).map((a) => (
          <select key={a.key} name={a.key} defaultValue={attributes[a.key] ?? ""} aria-label={a.label}>
            <option value="">Any {a.label.toLowerCase()}</option>
            {facets[a.key].map((f) => <option key={f.name} value={f.name}>{f.name} ({f.count})</option>)}
          </select>
        ))}
        <input name="max" defaultValue={p.max} inputMode="decimal" placeholder={unit ? `Max $${unit.suffix}` : "Max $ per unit"} aria-label={`Maximum price per ${unit?.noun ?? "unit"}`} size={12} />
        <input name="discount" defaultValue={p.discount} inputMode="numeric" placeholder="Min % off" aria-label="Minimum discount percent" size={8} />
        <select name="sort" defaultValue={p.sort ?? "newest"} aria-label="Sort">
          <option value="newest">Newest</option>
          <option value="unit">{unit ? `Lowest price${unit.suffix}` : "Lowest unit price"}</option>
          <option value="discount">Biggest discount</option>
          <option value="ending">Ending soonest</option>
        </select>
        <label className="check"><input type="checkbox" name="soon" value="1" defaultChecked={p.soon === "1"} /> Ending within 2 days</label>
        <label className="check"><input type="checkbox" name="clean" value="1" defaultChecked={p.clean === "1"} /> Hide flagged links</label>
        <label className="check"><input type="checkbox" name="ended" value="1" defaultChecked={p.ended === "1"} /> Show ended</label>
        <button className="primary">Search</button>
      </form>

      {p.flagerror && <p className="error">{p.flagerror}</p>}
      {p.q && (
        <p>
          <Link className="btn" href={user ? `/alerts?q=${encodeURIComponent(tokenize(p.q).join(" "))}` : "/login"}>{user ? "Alert me" : "Sign in to be alerted"} when “{p.q}” goes on sale →</Link>
        </p>
      )}

      {deals.length === 0 ? (
        <div className="panel empty">
          <Logo size={56} />
          {total === 0 ? (
            <p>No deals yet. Subscribe the promo inbox to retailer newsletters, approve each sender on the Senders page, then run a check.</p>
          ) : filtered ? (
            <p>No current deals match. Try fewer words or loosen the filters, or <Link href="/alerts">set an alert</Link> to be told when one appears.</p>
          ) : (
            <p>No current deals. Everything on file has ended or gone stale; tick “Show ended” to see it.</p>
          )}
        </div>
      ) : (
        <>
          <p className="muted">{deals.length} deal{deals.length === 1 ? "" : "s"}</p>
          {deals.map((d) => (
            <DealCard
              key={d.id}
              d={d}
              now={now}
              stats={stats}
              ctx={d.product_key ? priceContext({ id: d.id, wrapper_group: d.wrapper_group, unit: unitCents(d) }, history.get(d.product_key) ?? []) : undefined}
              signedIn={!!user}
              watching={watched.has(watchQueryFor(d, categoryById(d.category)))}
              reported={reportedByMe.has(d.id)}
              reports={openReports.get(d.id)}
              admin={!!user?.is_admin}
            />
          ))}
        </>
      )}
    </>
  );
}
