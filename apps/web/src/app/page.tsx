import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import {
  getAnalyticsTimeSeries,
  getDatasetOverview,
  getPriceResearch,
  getFilterMetadata,
  ApiError,
} from "@/lib/server-api";
import { formatCurrency, formatDate, formatNumber, formatPriceBand } from "@/lib/format";
import { SiteHeader } from "./site-header";
import { HomeSearch } from "./home-search";
import { ListingLookupForm } from "./listing-lookup-form";
import { ResearchHistory } from "./analyze/research-history";
import type { PageSearchParams } from "./market-filter-form";
import { GaugeMark, PriceGauge } from "./price-gauge";
import { RetryButton } from "./retry-button";

export default async function Home({ searchParams }: { searchParams: Promise<PageSearchParams> }) {
  const params = await searchParams;
  const legacy = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const item of Array.isArray(value) ? value : value ? [value] : []) legacy.append(key, item);
  }
  if (legacy.size) redirect(`/analyze?${legacy}`);
  let data;
  try {
    // Only fixed, visitor-independent requests use the shared cache.
    data = await Promise.all([
      getDatasetOverview({ next: { revalidate: 300 } }),
      getPriceResearch("?availability=current", { next: { revalidate: 300 } }),
      getFilterMetadata("", { next: { revalidate: 300 } }),
    ]);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return (
      <main className="shell public-shell">
        <SiteHeader active="overview" />
        <section className="panel">
          <h1>Market data is temporarily unavailable</h1>
          <p>Try again shortly.</p>
          <RetryButton />
        </section>
      </main>
    );
  }
  const [overview, research, filters] = data;
  const peak = Math.max(1, ...research.priceBands.map(({ count }) => count));
  const highestModelPrice = Math.max(1, ...research.models.map((model) => model.p75 ?? 0));
  return (
    <main className="shell public-shell">
      <SiteHeader active="overview" />
      <section className="page-heading">
        <h1>Used car prices in Finland</h1>
        <p>Last seen {formatDate(overview.updatedAt)}</p>
      </section>
      <div className="panel home-tasks">
        <section>
          <h2>Find prices by model</h2>
          <HomeSearch filters={filters} />
        </section>
        <section>
          <h2>Check a listing’s price</h2>
          <ListingLookupForm secondary />
        </section>
      </div>
      <div className="market-pulse">
        <Suspense
          fallback={
            <div className="price-loading" role="status">
              Loading price history…
            </div>
          }
        >
          <MarketHistory />
        </Suspense>
        <aside className="market-facts" aria-label="Market overview">
          <h2>Current listings</h2>
          <dl>
            <div className="lead-fact">
              <dt><GaugeMark of="median" />Median asking price</dt>
              <dd><Link href="/analyze?availability=current">{formatCurrency(overview.median)}</Link></dd>
              <dd><PriceGauge p25={overview.p25} median={overview.median} p75={overview.p75} to={(overview.p75 ?? 0) * 1.25} /></dd>
            </div>
            <div>
              <dt><GaugeMark of="range" />Middle 50%</dt>
              <dd>{formatCurrency(overview.p25)}–{formatCurrency(overview.p75)}</dd>
            </div>
            <div>
              <dt>Cars for sale</dt>
              <dd><Link href="/listings">{formatNumber(overview.current)}</Link></dd>
            </div>
          </dl>
          <h3>Last 7 days</h3>
          <dl>
            <div>
              <dt>Price cuts</dt>
              <dd><Link href="/listings?availability=current&sort=priceReductionDesc&activity=priceReduced">{formatNumber(overview.reduced)}</Link></dd>
            </div>
            <div>
              <dt>First seen</dt>
              <dd><Link href="/listings?availability=current&sort=firstSeenDesc&activity=firstObserved">{formatNumber(overview.firstObserved)}</Link></dd>
            </div>
          </dl>
          <h3>Since {formatDate(overview.historyFrom)}</h3>
          <dl>
            <div>
              <dt>Marked sold</dt>
              <dd><Link href="/listings?availability=sold">{formatNumber(overview.archived)}</Link></dd>
            </div>
          </dl>
          <small>Coverage may be incomplete.</small>
        </aside>
      </div>
      <div className="market-breakdown">
        <section className="section">
          <h2>Most listed models</h2>
          <p>Current asking prices</p>
          {research.models.length ? (
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Model</th>
                  <th scope="col" className="number">Prices</th>
                  <th scope="col" className="number"><GaugeMark of="median" />Median</th>
                  <th scope="col" className="spread"><GaugeMark of="range" />Middle 50%</th>
                </tr>
              </thead>
              <tbody>
                {research.models.map((model) => (
                  <tr key={`${model.make}-${model.model}`}>
                    <td>
                      <Link
                        prefetch={false}
                        href={`/analyze?${new URLSearchParams({ make: model.make, model: model.model, availability: "all" })}`}
                      >
                        {model.make} {model.model}
                      </Link>
                    </td>
                    <td className="number">
                      {formatNumber(model.count)}
                      {model.count < 5 && <small>Small sample</small>}
                    </td>
                    <td className="number"><strong>{formatCurrency(model.median)}</strong></td>
                    <td className="spread">
                      <PriceGauge
                        p25={model.p25}
                        median={model.median}
                        p75={model.p75}
                        to={highestModelPrice}
                        label={`${formatCurrency(model.p25)} to ${formatCurrency(model.p75)}`}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>No models with recorded prices.</p>
          )}
        </section>
        <section className="section">
          <h2>Browse by budget</h2>
          <p>{formatNumber(research.summary.count)} current listings with an asking price</p>
          <div className="distribution-bars">
            {research.priceBands.map((band) => (
              <Link
                prefetch={false}
                key={band.from}
                href={`/listings?availability=current&priceMin=${band.from}${band.to === null ? "" : `&priceMax=${band.to - 1}`}`}
              >
                <span>{formatPriceBand(band.from, band.to)}</span>
                <span className="distribution-track">
                  <span style={{ width: `${(band.count / peak) * 100}%` }} />
                </span>
                <strong>{formatNumber(band.count)}</strong>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}

async function MarketHistory() {
  let series;
  try {
    series = await getAnalyticsTimeSeries("?interval=month", { next: { revalidate: 300 } });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return (
      <section className="trend">
        <h2>Price history unavailable</h2>
        <RetryButton />
      </section>
    );
  }
  return (
    <ResearchHistory primary={series} comparison={null} params={{ availability: "all", interval: "month" }} overview />
  );
}
