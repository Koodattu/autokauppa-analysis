import Link from "next/link";
import { getFilterMetadata, getPriceResearch, getAnalyticsTimeSeries, ApiError } from "@/lib/server-api";
import { listingSearchUrlFilter } from "@nettiauto/schemas";
import { cloneComparisonHref, comparisonParams, researchHref, researchQuery, swapResearchHref } from "@/lib/research-navigation";
import { formatPageFilters } from "@/lib/url-filter-navigation";
import { SiteHeader } from "../site-header";
import { MarketFilterForm, type PageSearchParams } from "../market-filter-form";
import { SaveSearch } from "../saved-workspace";
import { ResearchHistory } from "./research-history";
import { ResearchSummary, ResearchExploration, ResearchEvidence } from "./research-results";
import { formatCurrency, formatNumber } from "@/lib/format";
import { RetryButton } from "../retry-button";

export default async function AnalysisPage({ searchParams }: { searchParams: Promise<PageSearchParams> }) {
  const params: PageSearchParams = { availability: "current", ...await searchParams };
  const primary = researchQuery(params);
  const comparison = (params.comparing === "1" || typeof params.compareMake === "string") ? researchQuery(params, true) : null;
  if (!primary.ok || (comparison && !comparison.ok)) return <main className="shell public-shell"><SiteHeader active="analyze" /><section className="panel"><h1>Check the research filters</h1><p>Use valid dates and ranges. Each observation window can span up to two years; compare separate windows for more distant years.</p><Link href="/analyze">Reset research</Link></section></main>;
  const query = listingSearchUrlFilter.format(primary.query).toString();
  let data;
  try {
    const otherQuery = comparison?.ok ? listingSearchUrlFilter.format(comparison.query).toString() : null;
    const metadata = (make?: string) => getFilterMetadata(`?${new URLSearchParams(make ? { make } : {})}`);
    const filters = metadata(primary.query.make);
    const research = getPriceResearch(`?${query}`);
    const series = getAnalyticsTimeSeries(`?${query}`);
    data = await Promise.all([
      filters, research, series,
      otherQuery === null ? null : otherQuery === query ? research : getPriceResearch(`?${otherQuery}`),
      comparison?.ok ? comparison.query.make === primary.query.make ? filters : metadata(comparison.query.make) : null,
      otherQuery === null ? null : otherQuery === query ? series : getAnalyticsTimeSeries(`?${otherQuery}`),
    ]);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return <main className="shell public-shell"><SiteHeader active="analyze" /><section className="panel"><h1>Research is temporarily unavailable</h1><p>Your filters are kept in the address. Try again shortly.</p><RetryButton /></section></main>;
  }
  const [filters, research, series, compared, compareFilters, comparedSeries] = data;
  const title = [primary.query.make, primary.query.model, primary.query.modelYear].filter(Boolean).join(" ") || "Car";
  const sameVehicleFilters = comparison?.ok && ["make", "model", "modelYear", "modelYearFrom", "modelYearTo", "mileageMin", "mileageMax", "fuelType", "transmission", "bodyType", "sellerType", "availability", "priceMin", "priceMax", "activity"].every((key) => primary.query[key as keyof typeof primary.query] === comparison.query[key as keyof typeof comparison.query]);
  const delta = compared?.summary.median !== null && compared?.summary.median !== undefined && research.summary.median !== null ? compared.summary.median - research.summary.median : null;
  const clearComparison = Object.fromEntries(Object.entries(params).filter(([key]) => !key.startsWith("compar")));
  return <main className="shell public-shell"><SiteHeader active="analyze" />
    <section className="page-heading"><div className="heading-copy"><h1>{title} price research</h1></div></section>
    <div className="research-toolbar">
      <nav aria-label="Research sections"><a href="#research-trend">Price history</a><a href="#research-exploration">Price factors</a><a href="#research-evidence">Listing evidence</a></nav>
      <div className="research-links">
        {research.mode === "current" && <Link href={`/listings?${formatPageFilters({ ...primary.query, page: 1 })}`}>Browse matching listings</Link>}
        {!compared && <Link className="button-link secondary-button" href={`${cloneComparisonHref(params)}#comparison-research`}>Compare groups or dates</Link>}
      </div>
    </div>
    <div className={compared ? "period-comparison" : ""}>
      <ResearchSummary data={research} params={params} id="primary-research" title={compared ? "Primary group" : "Selected prices"}>
        <details className="research-editor" key={`primary-${query}`}><summary>{compared ? "Change primary cars or dates" : "Change cars or dates"}</summary>
          <MarketFilterForm action="/analyze" variant="analytics" filters={filters} params={params} resultAnchor="primary-research" />
        </details>
      </ResearchSummary>
      {compared && comparison?.ok && compareFilters && <ResearchSummary data={compared} params={comparisonParams(params)} id="comparison-research" title="Comparison group">
        <details className="research-editor" key={`comparison-${listingSearchUrlFilter.format(comparison.query)}`}><summary>Change comparison cars or dates</summary>
          <MarketFilterForm action="/analyze" variant="analytics" filters={compareFilters} params={comparisonParams(params)} comparisonBase={new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === "string")).toString()} resultAnchor="comparison-research" />
        </details>
      </ResearchSummary>}
    </div>
    {compared && <section className="panel comparison-section"><p>{sameVehicleFilters ? "The vehicle filters match on both sides." : "The groups use different vehicle filters."} These are group medians; the individual cars can differ between periods.</p>
      {delta !== null && research.summary.count >= 5 && compared.summary.count >= 5 && research.summary.median! > 0 ? <p className="comparison-difference">Comparison median: <strong>{formatCurrency(Math.abs(delta))} ({formatNumber(Number((Math.abs(delta) / research.summary.median! * 100).toFixed(1)))}%) {delta > 0 ? "higher" : delta < 0 ? "lower" : "unchanged"}</strong>. This does not measure depreciation of the same vehicles.</p> : <p>At least five priced listings on each side are needed to summarize the difference.</p>}
      <div className="research-actions"><Link href={swapResearchHref(params)}>Swap groups</Link><Link href={researchHref(clearComparison, { page: primary.query.page })}>Remove comparison</Link><a href="#comparison-evidence">Comparison listing evidence</a></div>
    </section>}
    <details className="research-save"><summary>Save or share this research</summary><SaveSearch href={researchHref(params, { page: primary.query.page })} title={`${title} price research`} /></details>
    {(primary.query.priceMin !== undefined || primary.query.priceMax !== undefined) && <p className="research-note">A price filter changes the reference distribution. <Link href={researchHref(params, { priceMin: undefined, priceMax: undefined })}>Study this group without a price limit</Link>.</p>}
    <ResearchHistory primary={series} comparison={comparedSeries} params={params} />
    <ResearchExploration data={research} params={params} comparing={Boolean(compared)} />
    <ResearchEvidence data={research} params={params} />
    {compared && <ResearchEvidence data={compared} params={params} comparison />}
  </main>;
}
