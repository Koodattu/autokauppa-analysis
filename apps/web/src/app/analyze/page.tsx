import Link from "next/link";
import { getFilterMetadata, getPriceResearch, getAnalyticsTimeSeries, ApiError } from "@/lib/server-api";
import { listingSearchUrlFilter, type ListingSearchQuery } from "@nettiauto/schemas";
import {
  cloneComparisonHref,
  comparisonParams,
  researchHref,
  researchQuery,
  swapResearchHref,
} from "@/lib/research-navigation";
import { formatPageFilters } from "@/lib/url-filter-navigation";
import { SiteHeader } from "../site-header";
import { MarketFilterForm, type PageSearchParams } from "../market-filter-form";
import { SaveSearch } from "../saved-workspace";
import { ResearchHistory } from "./research-history";
import { ResearchSummary, ResearchExploration, ResearchEvidence } from "./research-results";
import type { ResearchResponse } from "@/lib/api";
import { gaugeScale } from "@/lib/price-position";
import { formatCurrency, formatDate, formatNumber } from "@/lib/format";
import { RetryButton } from "../retry-button";

export default async function AnalysisPage({ searchParams }: { searchParams: Promise<PageSearchParams> }) {
  const input = await searchParams;
  // Old shared URLs without an availability parameter referred to current listings.
  const params: PageSearchParams = Object.keys(input).length
    ? { availability: "current", ...input }
    : { availability: "all", interval: "month" };
  const primary = researchQuery(params);
  const comparison =
    params.comparing === "1" || typeof params.compareMake === "string" ? researchQuery(params, true) : null;
  if (!primary.ok || (comparison && !comparison.ok))
    return (
      <main className="shell public-shell">
        <SiteHeader active="analyze" />
        <section className="panel page-error">
          <h1>Check the research filters</h1>
          <p>
            Use valid dates and ranges. Each observation window can span up to two years; compare separate windows for
            more distant years.
          </p>
          <Link href="/analyze">Reset research</Link>
        </section>
      </main>
    );
  const query = listingSearchUrlFilter.format(primary.query).toString();
  let data;
  try {
    const otherQuery = comparison?.ok ? listingSearchUrlFilter.format(comparison.query).toString() : null;
    const metadata = (make?: string) => getFilterMetadata(`?${new URLSearchParams(make ? { make } : {})}`);
    const filters = metadata(primary.query.make);
    const research = getPriceResearch(`?${query}`);
    const series = getAnalyticsTimeSeries(`?${query}`);
    data = await Promise.all([
      filters,
      research,
      series,
      otherQuery === null ? null : otherQuery === query ? research : getPriceResearch(`?${otherQuery}`),
      comparison?.ok
        ? comparison.query.make === primary.query.make
          ? filters
          : metadata(comparison.query.make)
        : null,
      otherQuery === null ? null : otherQuery === query ? series : getAnalyticsTimeSeries(`?${otherQuery}`),
    ]);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return (
      <main className="shell public-shell">
        <SiteHeader active="analyze" />
        <section className="panel page-error">
          <h1>Research is temporarily unavailable</h1>
          <p>Your filters are kept in the address. Try again shortly.</p>
          <RetryButton />
        </section>
      </main>
    );
  }
  const [filters, research, series, compared, compareFilters, comparedSeries] = data;
  const title = groupTitle(primary.query);
  const scale = gaugeScale([research.summary, ...(compared ? [compared.summary] : [])]);
  const clearComparison = Object.fromEntries(Object.entries(params).filter(([key]) => !key.startsWith("compar")));
  const compareParams = compared ? comparisonParams(params) : {};
  const editors = compared && comparison?.ok && compareFilters;
  return (
    <main className="shell public-shell">
      <SiteHeader active="analyze" />
      <div className="workbench">
        <aside className={editors ? "rail comparing" : "rail"} aria-label="Filters">
          {editors ? (
            <>
              <section className="pane">
                <div className="pane-head"><h2>Primary group</h2></div>
                <MarketFilterForm
                  key={query}
                  action="/analyze"
                  variant="analytics"
                  filters={filters}
                  params={params}
                  resultAnchor="primary-research"
                />
              </section>
              <section className="pane">
                <div className="pane-head"><h2>Comparison group</h2></div>
                <MarketFilterForm
                  key={listingSearchUrlFilter.format(comparison.query).toString()}
                  action="/analyze"
                  variant="analytics"
                  filters={compareFilters}
                  params={compareParams}
                  comparisonBase={new URLSearchParams(
                    Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
                  ).toString()}
                  resultAnchor="comparison-research"
                />
              </section>
            </>
          ) : (
            <section className="pane">
              <div className="pane-head"><h2>Filters</h2></div>
              <MarketFilterForm key={query} action="/analyze" variant="analytics" filters={filters} params={params} />
            </section>
          )}
        </aside>
        <div className="content">
          <div className="page-heading">
            <h1>{title}</h1>
            <p>
              {formatNumber(research.coverage.sampleSize)} {research.coverage.sampleSize === 1 ? "listing" : "listings"}
              {research.mode === "historical" && research.observedTo &&
                `, observed ${formatDate(research.observedFrom)}–${formatDate(research.observedTo)}`}
            </p>
            <div className="heading-actions research-links">
              {research.mode === "current" && (
                <Link
                  className="button-link secondary-button"
                  href={`/listings?${formatPageFilters({ ...primary.query, page: 1 })}`}
                >
                  Browse listings
                </Link>
              )}
              {!compared && (
                <Link className="button-link secondary-button" href={`${cloneComparisonHref(params)}#comparison-research`}>
                  Compare cars or dates
                </Link>
              )}
              <SaveSearch href={researchHref(params, { page: primary.query.page })} title={`${title} price research`} />
            </div>
          </div>
          <div className="summaries">
            <ResearchSummary
              data={research}
              params={params}
              id="primary-research"
              scale={scale}
              title={compared ? "Primary group" : undefined}
              scope={title}
            />
            {compared && comparison?.ok && (
              <ResearchSummary
                data={compared}
                params={compareParams}
                id="comparison-research"
                scale={scale}
                title="Comparison group"
                scope={groupTitle(comparison.query)}
              />
            )}
          </div>
          {compared && (
            <section className="pane comparison-section" aria-label="Difference between the groups">
              <GroupDifference primary={research.summary} comparison={compared.summary} />
              <div className="heading-actions">
                <Link href={swapResearchHref(params)}>Swap groups</Link>
                <Link href={researchHref(clearComparison, { page: primary.query.page })}>Remove comparison</Link>
                <a href="#comparison-evidence">Comparison listings</a>
              </div>
            </section>
          )}
          {(primary.query.priceMin !== undefined || primary.query.priceMax !== undefined) && (
            <p className="research-note">
              The price limit narrows these figures.{" "}
              <Link href={researchHref(params, { priceMin: undefined, priceMax: undefined })}>Remove the price limit</Link>
            </p>
          )}
          <div className="panes">
            <ResearchHistory primary={series} comparison={comparedSeries} params={params} />
            {research.summary.count > 0 && <ResearchExploration data={research} params={params} comparing={Boolean(compared)} />}
          </div>
          {(compared || research.coverage.sampleSize > 0) && <ResearchEvidence data={research} params={params} />}
          {compared && <ResearchEvidence data={compared} params={params} comparison />}
        </div>
      </div>
    </main>
  );
}

function groupTitle({ make, model, modelYear, modelYearFrom, modelYearTo }: ListingSearchQuery) {
  const years = modelYear || (modelYearFrom || modelYearTo ? [modelYearFrom ?? "…", modelYearTo ?? "…"].join("–") : "");
  return [make, model, years].filter(Boolean).join(" ") || "All cars";
}

type Summary = ResearchResponse["summary"];

function GroupDifference({ primary, comparison }: { primary: Summary; comparison: Summary }) {
  const bases = [
    ["Asking", primary.askingMedian, comparison.askingMedian, primary.askingCount, comparison.askingCount],
    ["Marked sold", primary.soldMedian, comparison.soldMedian, primary.soldCount, comparison.soldCount],
  ] as const;
  const differences = bases.flatMap(([label, a, b, na, nb]) => {
    if (!a || !b || !na || !nb || na < 5 || nb < 5) return [];
    const amount = Math.abs(b - a);
    return (
      <p key={label}>
        {label} median ·{" "}
        <strong>
          {amount === 0
            ? "Unchanged"
            : formatCurrency(amount) +
              " (" +
              formatNumber(Number(((amount / a) * 100).toFixed(1))) +
              "%) " +
              (b > a ? "higher" : "lower")}
        </strong>{" "}
        in the comparison group
      </p>
    );
  });
  return differences.length ? (
    <div>{differences}</div>
  ) : (
    <p>A difference needs five prices of the same type in each group.</p>
  );
}
