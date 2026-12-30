import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/auth/session";
import { getDb } from "@/db";
import { compareProducts } from "@/deals/compare";
import { formatPrice } from "@/lib/format";
import { publicLink } from "@/lib/publicLink";
import { PriceHistory } from "../DealCard";
import { enabledCategories, unitSuffix } from "@/categories";
import Logo from "../Logo";

export default async function Compare({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; key?: string; all?: string }> }) {
  const user = await getCurrentUser();
  if (user && !user.terms_accepted) redirect("/welcome");
  const { q, all, key, ...p } = await searchParams;
  const categories = enabledCategories();
  const category = categories.length === 1 ? categories[0] : categories.find((c) => c.id === p.category);
  const label = category?.labels ?? { singular: "product", plural: "products" };
  const unit = category?.unit.noun ?? "unit";
  const example = (category ?? categories[0]).prompt.examples;
  const r = compareProducts(getDb(), { q, key, category: categories.length > 1 ? category?.id : undefined, includeSingle: all === "1", limit: 100 });

  return (
    <>
      <form className="filters" action="/compare">
        <input name="q" defaultValue={q} placeholder={`Filter, e.g. ${example.brand} ${example.line}`} aria-label="Filter" />
        {categories.length > 1 && (
          <select name="category" defaultValue={category?.id ?? ""} aria-label="Category">
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.labels.name}</option>)}
          </select>
        )}
        <label className="check"><input type="checkbox" name="all" value="1" defaultChecked={all === "1"} /> Include {label.plural} only one retailer has</label>
        <button className="primary">Filter</button>
      </form>
      <p className="muted">
        The same brand, name and size, matched across retailers and ranked by price per {unit}. {r.compared} {r.compared === 1 ? label.singular : label.plural} on sale at two or more retailers
        {all === "1" ? "" : ` (${r.singleOnly} more at only one)`}.
      </p>

      {r.groups.length === 0 && (
        <div className="panel empty">
          <Logo size={56} />
          <p>Nothing to compare yet. A {label.singular} shows up here once two retailers have a current deal on it with a known size and a price per {unit}.</p>
        </div>
      )}

      {r.groups.map((g) => (
        <article key={`${g.key}|${g.wrapper ?? ""}`} className="deal compare">
          <div className="deal-main">
            <h3>{g.name}{g.wrapper ? <span className="muted"> · {g.wrapper}</span> : null}</h3>
            <table className="mini">
              <thead><tr><th>Retailer</th><th>Unit price</th><th>Deal</th><th></th></tr></thead>
              <tbody>
                {g.offers.map((o, i) => (
                  <tr key={o.deal.id} className={i === 0 ? "best" : undefined}>
                    <td>{o.deal.retailer}{i === 0 && g.offers.length > 1 ? <span className="pill good">Best</span> : null}</td>
                    <td><strong>{formatPrice(o.unit)}</strong>{unitSuffix(o.deal)}{i > 0 ? <span className="muted"> +{formatPrice(o.unit - g.offers[0].unit)}</span> : null}</td>
                    <td className="muted">{o.deal.pack_label ?? "—"}{o.deal.promo_code ? ` · code ${o.deal.promo_code}` : ""}</td>
                    <td>{(() => { const href = publicLink(o.deal, !!user, !!user?.is_admin); return href ? <a className="btn" href={href} target="_blank" rel="noopener noreferrer nofollow">View ↗</a> : null; })()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <PriceHistory ctx={g.context} suffix={unitSuffix(g.offers[0].deal)} />
          </div>
          {g.savingsCents !== null && g.savingsCents > 0 && (
            <div className="price">
              <span className="pill">Save {g.savingsPct}%</span>
              <strong>{formatPrice(g.offers[0].unit)}</strong>
              <span className="unit">{formatPrice(g.savingsCents)}{unitSuffix(g.offers[0].deal)} less than {g.offers[1].deal.retailer}</span>
            </div>
          )}
        </article>
      ))}
      <p className="muted"><Link href="/">Back to all deals</Link></p>
    </>
  );
}
