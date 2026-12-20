import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getDatasetOverview, getPriceResearch, getFilterMetadata, ApiError } from "@/lib/server-api";
import { formatCurrency, formatDate, formatNumber, formatPriceBand } from "@/lib/format";
import { SiteHeader } from "./site-header";
import { MarketFilterForm, type PageSearchParams } from "./market-filter-form";
import { SavedWorkspace } from "./saved-workspace";
import { ListingLookupForm } from "./listing-lookup-form";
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
    // These three fixed requests keep the overview cache independent of browsing history.
    data = await Promise.all([
      getDatasetOverview({ next: { revalidate: 300 } }),
      getPriceResearch("?availability=current", { next: { revalidate: 300 } }),
      getFilterMetadata("", { next: { revalidate: 300 } }),
    ]);
  }
  catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return <main className="shell public-shell"><SiteHeader active="overview" /><section className="panel"><h1>Market data is temporarily unavailable</h1><p>Try again shortly.</p><RetryButton /></section></main>;
  }
  const [overview, research, filters] = data;
  const peak = Math.max(1, ...research.priceBands.map(({ count }) => count));
  return <main className="shell public-shell">
    <SiteHeader active="overview" />
    <section className="market-start">
      <div>
        <h1>Used car prices in Finland</h1>
        <p>Asking prices on Nettiauto<span>Last observed {formatDate(overview.updatedAt)}</span></p>
      </div>
      <ListingLookupForm />
    </section>
    <div className="market-search">
      <MarketFilterForm action="/analyze" filters={filters} params={{ availability: "current" }} variant="analytics" />
    </div>
    <section className="overview-metrics" aria-label="Market overview">
      <Link href="/analyze"><span>Median asking price</span><strong>{formatCurrency(overview.median)}</strong>
        <small>Middle 50% · <span>{formatCurrency(overview.p25)}</span> to <span>{formatCurrency(overview.p75)}</span></small></Link>
      <Link href="/listings"><span>Current listings</span><strong>{formatNumber(overview.current)}</strong>
        <small>Browse listings</small></Link>
      <Link href="/listings?availability=current&sort=priceReductionDesc&activity=priceReduced">
        <span>Price cuts in 7 days</span><strong>{formatNumber(overview.reduced)}</strong><small>Current listings with a cut</small></Link>
      <Link href="/listings?availability=current&sort=firstSeenDesc&activity=firstObserved">
        <span>First seen in 7 days</span><strong>{formatNumber(overview.firstObserved)}</strong><small>Includes older ads first found here</small></Link>
    </section>
    <p className="overview-freshness">Activity from {formatDate(overview.activityFrom)} to {formatDate(overview.updatedAt)}. Coverage may be incomplete.</p>
    <div className="market-breakdown">
      <section className="panel">
        <h2>Browse by budget</h2>
        <p>{formatNumber(research.summary.count)} current listings with an asking price</p>
        <div className="distribution-bars">{research.priceBands.map((band) =>
          <Link prefetch={false} key={band.from} href={`/listings?availability=current&priceMin=${band.from}${band.to === null ? "" : `&priceMax=${band.to - 1}`}`}>
            <span>{formatPriceBand(band.from, band.to)}</span>
            <span className="distribution-track"><span style={{ width: `${band.count / peak * 100}%` }} /></span>
            <strong>{formatNumber(band.count)}</strong>
          </Link>)}
        </div>
        <div className="research-actions">
          <Link href="/analyze?availability=current&fuelType=Electric">Electric cars</Link>
          <Link href="/analyze?availability=current&transmission=Manual">Manual cars</Link>
          <Link href="/listings?availability=current&priceMax=15000">Up to €15,000</Link>
        </div>
      </section>
      <section className="panel"><h2>Most listed models</h2>
        <p>Current asking prices</p>
        {research.models.length ? <table className="model-prices">
          <thead><tr><th scope="col">Model</th><th scope="col">Prices</th><th scope="col">Median</th></tr></thead>
          <tbody>{research.models.map((model) => <tr key={`${model.make}-${model.model}`}>
            <td><Link prefetch={false} href={`/analyze?${new URLSearchParams({ make: model.make, model: model.model, availability: "current" })}`}>{model.make} {model.model}</Link></td>
            <td>{formatNumber(model.count)}{model.count < 5 && <small>Small sample</small>}</td>
            <td>{formatCurrency(model.median)}</td>
          </tr>)}</tbody>
        </table> : <p>No models with recorded prices.</p>}
      </section>
    </div>
    <p className="market-archive"><Link href="/analyze#research-trend">Price history</Link> · {formatDate(overview.historyFrom)} to {formatDate(overview.historyTo)}.
      {" "}<Link href="/listings?availability=sold">{formatNumber(overview.archived)} listings marked sold</Link>. Actual sale prices are unknown.</p>
    <Suspense fallback={<p role="status">Loading saved cars and research…</p>}><SavedWorkspace /></Suspense>
  </main>;
}
