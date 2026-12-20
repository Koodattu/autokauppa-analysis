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
import { ResearchHistory } from "./analyze/research-history";
import type { PageSearchParams } from "./market-filter-form";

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
  return (
    <main className="shell public-shell">
      <SiteHeader active="overview" />
      <section className="market-start">
        <h1>Used car prices in Finland</h1>
        <p>Last seen {formatDate(overview.updatedAt)}</p>
      </section>
      <HomeSearch filters={filters} />
      <div className="market-pulse">
        <Suspense
          fallback={
            <div className="chart-panel price-loading" role="status">
              Loading price history…
            </div>
          }
        >
          <MarketHistory />
        </Suspense>
        <aside className="pulse-side">
          <h2>Current listings</h2>
          <div className="panel">
            <Link href="/listings">
              <span>Cars for sale</span>
              <strong>{formatNumber(overview.current)}</strong>
            </Link>
            <Link href="/analyze?availability=current">
              <span>Median asking price</span>
              <strong>{formatCurrency(overview.median)}</strong>
            </Link>
            <div className="middle-range">
              <span>Middle 50%</span>
              <b>
                {formatCurrency(overview.p25)} – {formatCurrency(overview.p75)}
              </b>
            </div>
            <h3>Last 7 days</h3>
            <Link href="/listings?availability=current&sort=priceReductionDesc&activity=priceReduced">
              <span>Price cuts</span>
              <strong>{formatNumber(overview.reduced)}</strong>
            </Link>
            <Link href="/listings?availability=current&sort=firstSeenDesc&activity=firstObserved">
              <span>First seen</span>
              <strong>{formatNumber(overview.firstObserved)}</strong>
            </Link>
            <small>
              {formatDate(overview.activityFrom)} – {formatDate(overview.updatedAt)} · Coverage may be incomplete.
            </small>
          </div>
        </aside>
      </div>
      <div className="market-breakdown">
        <section className="panel">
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
          <div className="research-actions">
            <Link href="/analyze?availability=current&fuelType=Electric">Electric cars</Link>
            <Link href="/analyze?availability=current&transmission=Manual">Manual cars</Link>
            <Link href="/listings?availability=current&priceMax=15000">Up to €15,000</Link>
          </div>
        </section>
        <section className="panel">
          <h2>Most listed models</h2>
          <p>Current asking prices</p>
          {research.models.length ? (
            <table className="model-prices">
              <thead>
                <tr>
                  <th scope="col">Model</th>
                  <th scope="col">Prices</th>
                  <th scope="col">Median</th>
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
                    <td>
                      {formatNumber(model.count)}
                      {model.count < 5 && <small>Small sample</small>}
                    </td>
                    <td>{formatCurrency(model.median)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p>No models with recorded prices.</p>
          )}
        </section>
      </div>
      <p className="market-archive">
        <Link href="/analyze#research-trend">Price history</Link> · {formatDate(overview.historyFrom)} to{" "}
        {formatDate(overview.historyTo)}.{" "}
        <Link href="/listings?availability=sold">{formatNumber(overview.archived)} listings marked sold</Link>. Actual
        sale prices are unknown.
      </p>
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
      <section className="panel">
        <h2>Price history unavailable</h2>
        <RetryButton />
      </section>
    );
  }
  return (
    <ResearchHistory primary={series} comparison={null} params={{ availability: "all", interval: "month" }} overview />
  );
}
