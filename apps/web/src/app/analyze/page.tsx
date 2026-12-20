import Link from "next/link";
import { getFilterMetadata, getPriceResearch, getAnalyticsTimeSeries, ApiError } from "@/lib/server-api";
import { listingSearchUrlFilter } from "@nettiauto/schemas";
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
import { formatCurrency, formatNumber } from "@/lib/format";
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
        <section className="panel">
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
        <section className="panel">
          <h1>Research is temporarily unavailable</h1>
          <p>Your filters are kept in the address. Try again shortly.</p>
          <RetryButton />
        </section>
      </main>
    );
  }
  const [filters, research, series, compared, compareFilters, comparedSeries] = data;
  const { make, model, modelYear, modelYearFrom, modelYearTo } = primary.query;
  const years = modelYear || (modelYearFrom || modelYearTo ? [modelYearFrom ?? "…", modelYearTo ?? "…"].join("–") : "");
  const title = [make, model, years].filter(Boolean).join(" ") || "All cars";
  const sameVehicleFilters =
    comparison?.ok &&
    [
      "make",
      "model",
      "modelYear",
      "modelYearFrom",
      "modelYearTo",
      "mileageMin",
      "mileageMax",
      "fuelType",
      "transmission",
      "bodyType",
      "sellerType",
      "availability",
      "priceMin",
      "priceMax",
      "activity",
    ].every(
      (key) =>
        primary.query[key as keyof typeof primary.query] === comparison.query[key as keyof typeof comparison.query],
    );
  const clearComparison = Object.fromEntries(Object.entries(params).filter(([key]) => !key.startsWith("compar")));
  return (
    <main className="shell public-shell">
      <SiteHeader active="analyze" />
      <section className="page-heading">
        <div className="heading-copy">
          <h1>{title}</h1>
        </div>
      </section>
      <div className="research-toolbar">
        <nav aria-label="Research sections">
          <a href="#research-trend">Price history</a>
          <a href="#research-exploration">Price factors</a>
          <a href="#research-evidence">Listings</a>
        </nav>
        <div className="research-links">
          {research.mode === "current" && (
            <Link href={`/listings?${formatPageFilters({ ...primary.query, page: 1 })}`}>Browse listings</Link>
          )}
          {!compared && (
            <Link className="button-link secondary-button" href={`${cloneComparisonHref(params)}#comparison-research`}>
              Compare cars or dates
            </Link>
          )}
        </div>
      </div>
      {!compared && (
        <>
          <MarketFilterForm
            key={query}
            action="/analyze"
            variant="analytics"
            filters={filters}
            params={params}
            resultAnchor="primary-research"
          />
          <ResearchHistory primary={series} comparison={comparedSeries} params={params} />
        </>
      )}
      <div className={compared ? "period-comparison" : ""}>
        <ResearchSummary
          data={research}
          params={params}
          id={compared ? "primary-research" : "price-summary"}
          title={compared ? "Primary group" : research.mode === "current" ? "Latest listings" : "Selected period"}
        >
          {compared && (
            <div className="research-editor" key={query}>
              <MarketFilterForm
                action="/analyze"
                variant="analytics"
                filters={filters}
                params={params}
                resultAnchor="primary-research"
              />
            </div>
          )}
        </ResearchSummary>
        {compared && comparison?.ok && compareFilters && (
          <ResearchSummary
            data={compared}
            params={comparisonParams(params)}
            id="comparison-research"
            title="Comparison group"
          >
            <div className="research-editor" key={listingSearchUrlFilter.format(comparison.query).toString()}>
              <MarketFilterForm
                action="/analyze"
                variant="analytics"
                filters={compareFilters}
                params={comparisonParams(params)}
                comparisonBase={new URLSearchParams(
                  Object.entries(params).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
                ).toString()}
                resultAnchor="comparison-research"
              />
            </div>
          </ResearchSummary>
        )}
      </div>
      {compared && (
        <section className="panel comparison-section">
          <GroupDifference primary={research.summary} comparison={compared.summary} />
          <small>
            {sameVehicleFilters ? "Same filters" : "Different filters"} · The cars in each group can differ.
          </small>
          <div className="research-actions">
            <Link href={swapResearchHref(params)}>Swap groups</Link>
            <Link href={researchHref(clearComparison, { page: primary.query.page })}>Remove comparison</Link>
            <a href="#comparison-evidence">Comparison listings</a>
          </div>
        </section>
      )}
      {compared && <ResearchHistory primary={series} comparison={comparedSeries} params={params} />}
      <div className="research-save">
        <SaveSearch href={researchHref(params, { page: primary.query.page })} title={`${title} price research`} />
      </div>
      {(primary.query.priceMin !== undefined || primary.query.priceMax !== undefined) && (
        <p className="research-note">
          A price filter changes the reference distribution.{" "}
          <Link href={researchHref(params, { priceMin: undefined, priceMax: undefined })}>
            Study this group without a price limit
          </Link>
          .
        </p>
      )}
      <ResearchExploration data={research} params={params} comparing={Boolean(compared)} />
      <ResearchEvidence data={research} params={params} />
      {compared && <ResearchEvidence data={compared} params={params} comparison />}
    </main>
  );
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
