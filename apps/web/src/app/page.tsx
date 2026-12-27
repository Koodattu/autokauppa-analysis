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
import { formatCurrency, formatDate, formatNumber } from "@/lib/format";
import { SiteHeader } from "./site-header";
import { HomeSearch } from "./home-search";
import { FeatureTable } from "./analyze/feature-table";
import { ResearchHistory } from "./analyze/research-history";
import { YearMileage } from "./analyze/year-mileage";
import type { PageSearchParams } from "./market-filter-form";
import { GaugeMark, PriceGauge } from "./price-gauge";
import { gaugeScale, priceDifference } from "@/lib/price-position";
import { PriceBands } from "./price-bands";
import { PriceDelta } from "./price-delta";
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
        <section className="panel page-error">
          <h1>Market data is temporarily unavailable</h1>
          <p>Try again shortly.</p>
          <RetryButton />
        </section>
      </main>
    );
  }
  const [overview, research, filters] = data;
  const modelScale = gaugeScale(research.models);
  const scope = { availability: "current" };
  return (
    <main className="shell public-shell">
      <SiteHeader active="overview" />
      <div className="workbench">
        <aside className="rail" aria-label="Search">
          <section className="pane">
            <div className="pane-head"><h2>Find prices</h2></div>
            <HomeSearch filters={filters} />
          </section>
        </aside>
        <div className="content">
          <div className="page-heading">
            <h1>Used car prices in Finland</h1>
            <p>Updated {formatDate(overview.updatedAt)}</p>
          </div>
          <dl className="kpis" aria-label="Market overview">
            <div className="sticker">
              <dt>Median asking</dt>
              <dd><Link href="/analyze?availability=current">{formatCurrency(overview.median)}</Link></dd>
            </div>
            <div className="kpi-spread">
              <dt><GaugeMark of="range" />Middle 50%</dt>
              <dd>{formatCurrency(overview.p25)}–{formatCurrency(overview.p75)}</dd>
              <PriceGauge p25={overview.p25} median={overview.median} p75={overview.p75} {...gaugeScale([overview])} />
            </div>
            <div>
              <dt>Cars for sale</dt>
              <dd><Link href="/listings">{formatNumber(overview.current)}</Link></dd>
            </div>
            <div>
              <dt>First seen, 7 days</dt>
              <dd><Link href="/listings?availability=current&sort=firstSeenDesc&activity=firstObserved">{formatNumber(overview.firstObserved)}</Link></dd>
            </div>
            <div>
              <dt>Price cuts, 7 days</dt>
              <dd><Link href="/listings?availability=current&sort=priceReductionDesc&activity=priceReduced">{formatNumber(overview.reduced)}</Link></dd>
            </div>
            <div className="kpi-sold">
              <dt>Marked sold since {formatDate(overview.historyFrom)}</dt>
              <dd><Link href="/listings?availability=sold">{formatNumber(overview.archived)}</Link></dd>
            </div>
          </dl>
          <div className="panes market-panes">
            <Suspense
              fallback={
                <div className="pane trend price-loading" role="status">
                  Loading price history…
                </div>
              }
            >
              <MarketHistory />
            </Suspense>
            <section className="pane price-spread">
              <div className="pane-head"><h2>Browse by budget</h2></div>
              <PriceBands
                bands={research.priceBands}
                median={research.summary.median}
                hrefFor={(priceMin, priceMax) =>
                  `/listings?availability=current&priceMin=${priceMin}${priceMax === undefined ? "" : `&priceMax=${priceMax}`}`}
              />
            </section>
            <section className="pane market-models">
              <div className="pane-head"><h2>Most listed models</h2><span className="pane-meta">Asking prices</span></div>
              {research.models.length ? (
                <div className="table-scroll" role="region" aria-label="Most listed models" tabIndex={0}>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">Model</th>
                        <th scope="col" className="number">Listings</th>
                        <th scope="col" className="number"><GaugeMark of="median" />Median</th>
                        <th scope="col" className="number">vs all</th>
                        <th scope="col" className="spread"><GaugeMark of="range" />Middle 50%</th>
                      </tr>
                    </thead>
                    <tbody>
                      {research.models.map((model) => (
                        <tr key={`${model.make}-${model.model}`} className={model.count < 5 ? "sparse" : undefined}>
                          <td>
                            <Link
                              prefetch={false}
                              href={`/analyze?${new URLSearchParams({ make: model.make, model: model.model, availability: "all" })}`}
                            >
                              {model.make} {model.model}
                            </Link>
                          </td>
                          <td className="number">{formatNumber(model.count)}</td>
                          <td className="number"><strong>{formatCurrency(model.median)}</strong></td>
                          <td className="number"><PriceDelta value={priceDifference(model.median, research.summary.median)} /></td>
                          <td className="spread">
                            <PriceGauge
                              p25={model.p25}
                              median={model.median}
                              p75={model.p75}
                              {...modelScale}
                              label={`${formatCurrency(model.p25)} to ${formatCurrency(model.p75)}`}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p>No models with recorded prices.</p>
              )}
            </section>
            <YearMileage rows={research.yearMileage} params={scope} median={research.summary.median} />
            <FeatureTable data={research} params={scope} />
          </div>
        </div>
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
      <section className="pane trend">
        <div className="pane-head"><h2>Price history unavailable</h2></div>
        <RetryButton />
      </section>
    );
  }
  return (
    <ResearchHistory primary={series} comparison={null} params={{ availability: "all", interval: "month" }} overview />
  );
}
