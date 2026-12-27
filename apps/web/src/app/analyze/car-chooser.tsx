import Link from "next/link";
import { getFilterMetadata, getPriceResearch } from "@/lib/server-api";
import { formatCurrency, formatNumber } from "@/lib/format";
import { gaugeScale } from "@/lib/price-position";
import { SiteHeader } from "../site-header";
import { MarketFilterForm } from "../market-filter-form";
import { MakeLogo, hasMakeLogo } from "../make-logo";
import { PriceGauge } from "../price-gauge";

const carHref = (car: Record<string, string>) => `/analyze?${new URLSearchParams({ ...car, availability: "all" })}`;
// Weekly prices of every car of a large make take too long to load.
const makeHref = (make: string) => carHref({ make, interval: "month" });

/** Research starts from one car. The market as a whole is the front page. */
export async function CarChooser() {
  // The same shared requests as the front page.
  const [filters, { models }] = await Promise.all([
    getFilterMetadata("", { next: { revalidate: 300 } }),
    getPriceResearch("?availability=current", { next: { revalidate: 300 } }),
  ]);
  const scale = gaugeScale(models);
  const makes = Map.groupBy(filters.makes, hasMakeLogo);
  const others = makes.get(false) ?? [];
  return (
    <main className="shell public-shell">
      <SiteHeader active="analyze" />
      <div className="workbench">
        <aside className="rail" aria-label="Filters">
          <section className="pane">
            <div className="pane-head"><h2>Filters</h2></div>
            <MarketFilterForm action="/analyze" variant="analytics" filters={filters} params={{ availability: "all", interval: "month" }} />
          </section>
        </aside>
        <div className="content">
          <div className="page-heading"><h1>Which car do you want to research?</h1></div>
          <section className="pane">
            <div className="pane-head"><h2>Most listed models</h2><span className="pane-meta">Median asking price</span></div>
            <ul className="model-cards">
              {models.map(({ make, model, count, p25, median, p75 }) => (
                <li key={`${make}-${model}`}>
                  <Link prefetch={false} href={carHref({ make, model })}>
                    <MakeLogo make={make} />
                    <span>{make} {model}</span>
                    <strong>{formatCurrency(median)}</strong>
                    <small>{formatNumber(count)} listings</small>
                    <PriceGauge p25={p25} median={median} p75={p75} {...scale} label={`${formatCurrency(p25)} to ${formatCurrency(p75)}`} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <section className="pane">
            <div className="pane-head"><h2>Makes</h2></div>
            <ul className="make-grid">
              {makes.get(true)?.map((make) => (
                <li key={make}><Link prefetch={false} href={makeHref(make)}><MakeLogo make={make} />{make}</Link></li>
              ))}
            </ul>
            {others.length > 0 && (
              <details className="disclosure">
                <summary>{others.length} more makes</summary>
                <ul className="make-list">
                  {others.map((make) => <li key={make}><Link prefetch={false} href={makeHref(make)}>{make}</Link></li>)}
                </ul>
              </details>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
