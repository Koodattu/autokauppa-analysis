import { CarTable, SIMILAR_TITLE } from "../car-table";
import { ModelTable } from "../model-table";
import { YearMileage } from "./year-mileage";
import { FeatureTable } from "./feature-table";
import Link from "next/link";
import type { ResearchResponse } from "@/lib/api";
import { formatCurrency, formatDate, formatKm, formatNumber } from "@/lib/format";
import { comparisonParams, researchHref, researchListingHref } from "@/lib/research-navigation";
import { selectedFilterLabels } from "@/lib/market-scope";
import { gaugeScale, similarPriceLookup } from "@/lib/price-position";
import { singleSearchParam, type WebSearchParams } from "@/lib/url-filter-navigation";
import { PriceMileagePlot } from "./research-scatter";
import { researchEvidenceCsv } from "@/lib/research-export";
import { GaugeMark, PriceGauge } from "../price-gauge";
import { PriceBands } from "../price-bands";
import { ResultSort } from "../result-sort";

export function ResearchSummary({
  data,
  title,
  scope,
  params,
  id,
  scale = gaugeScale([data.summary]),
}: {
  data: ResearchResponse;
  title?: string;
  /** The cars in this group, named only when two groups are compared. */
  scope?: string;
  params: WebSearchParams;
  id: string;
  /** Compared groups pass one scale for both gauges. */
  scale?: { from: number; to: number };
}) {
  const { summary, coverage } = data;
  const basis =
    coverage.includesSold || singleSearchParam(params.availability) === "sold"
      ? coverage.includesCurrent
        ? "Median price"
        : "Median on sold listings"
      : "Median asking";
  const prices = (n = 0) =>
    formatNumber(n) + (n === 1 ? " price" : " prices") + (n > 0 && n < 5 ? " · small sample" : "");
  const split = params.availability === "all" && summary.askingCount !== undefined;
  const missing = data.mode === "historical" && !data.observedTo;
  return (
    <section className="research-summary" id={id} tabIndex={-1} aria-label={title || "Selected prices"}>
      {title && <h2>{title}{scope && <span>{scope}</span>}</h2>}
      {missing ? (
        <p className="research-note">
          No complete observations in this period. Available collection history: {formatDate(data.historyFrom)}–
          {formatDate(data.historyTo)}. Earlier prices are not estimated.
        </p>
      ) : (
        <dl className="kpis">
          <div className="sticker">
            <dt>{split ? "Median asking" : basis}</dt>
            <dd>{formatCurrency(split ? summary.askingMedian ?? null : summary.median)}</dd>
            <small>{prices(split ? summary.askingCount : summary.count)}</small>
          </div>
          {split && (
            <div className="kpi-sold">
              <dt>Median on sold listings</dt>
              <dd>{formatCurrency(summary.soldMedian ?? null)}</dd>
              <small>{prices(summary.soldCount)}</small>
            </div>
          )}
          <div className="kpi-spread">
            <dt><GaugeMark of="range" />Middle 50%{split && ", asking and sold"}</dt>
            <dd>
              {summary.p25 === null || summary.p75 === null
                ? "–"
                : `${formatCurrency(summary.p25)}–${formatCurrency(summary.p75)}`}
            </dd>
            {summary.p75 !== null && (
              <PriceGauge p25={summary.p25} median={summary.median} p75={summary.p75} {...scale} />
            )}
          </div>
          <div>
            <dt>Median mileage</dt>
            <dd>{formatKm(summary.medianMileage)}</dd>
          </div>
          <div>
            <dt>Median year</dt>
            <dd>{summary.medianYear ?? "–"}</dd>
          </div>
        </dl>
      )}
      {summary.count < 5 && !missing && (
        <p className="research-note">
          {summary.count
            ? "Very few comparable prices. Use the individual listings as evidence."
            : "No priced listings match these filters. Change cars or dates."}
        </p>
      )}
      {coverage.completeness === "partial" && !missing && (
        <p className="research-note">Only part of the requested availability was observed in this period.</p>
      )}
    </section>
  );
}

export function ResearchExploration({
  data,
  params,
  comparing = false,
}: {
  data: ResearchResponse;
  params: WebSearchParams;
  comparing?: boolean;
}) {
  const heading = comparing ? "h3" : "h2";
  const Heading = heading;
  const oneModel = Boolean(singleSearchParam(params.model));
  const plot = (
    <section className="pane price-mileage">
      <div className="pane-head"><Heading>Price and mileage</Heading></div>
      <PriceMileagePlot data={data} params={params} />
    </section>
  );
  // A long year table leaves room for the plot below the features beside it.
  const manyYears = new Set(data.yearMileage.map((row) => row.year)).size > 14;
  const plotBesideHistory = oneModel && !manyYears;
  return (
    <section className={plotBesideHistory || !oneModel ? "exploration thirds" : "exploration"} id="research-exploration" aria-label="Price breakdown">
      {comparing && (
        <div className="exploration-heading">
          <h2>Breakdown of the primary group</h2>
          <p className="research-scope">{selectedFilterLabels(params, "analytics").join(" · ")}</p>
        </div>
      )}
      <section className="pane price-spread">
        <div className="pane-head"><Heading>Price distribution</Heading></div>
        <PriceBands
          bands={data.priceBands}
          median={data.summary.median}
          priceMin={Number(singleSearchParam(params.priceMin))}
          priceMax={Number(singleSearchParam(params.priceMax) || Infinity)}
          hrefFor={(priceMin, priceMax) => researchHref(params, { priceMin, priceMax })}
        />
      </section>
      {plotBesideHistory && plot}
      {!oneModel && (
        <ModelTable
          models={data.models}
          median={data.summary.median}
          hrefFor={(make, model) => researchHref(params, { make, model })}
          heading={heading}
        />
      )}
      <YearMileage rows={data.yearMileage} params={params} median={data.summary.median} heading={heading} />
      <div className="pane-stack">
        <FeatureTable data={data} params={params} heading={heading} />
        {!plotBesideHistory && plot}
      </div>
    </section>
  );
}

export function ResearchEvidence({
  data,
  params,
  comparison = false,
}: {
  data: ResearchResponse;
  params: WebSearchParams;
  comparison?: boolean;
}) {
  const evidenceId = comparison ? "comparison-evidence" : "research-evidence";
  const similarPrice = similarPriceLookup(data.yearMileage, comparison ? comparisonParams(params) : params);
  const href = researchHref(params, { page: data.evidencePage }, comparison);
  return (
    <section className="pane results" id={evidenceId} tabIndex={-1}>
      <div className="pane-head">
        <h2>{comparison ? "Comparison listings" : "Matching listings"}</h2>
        {data.evidence.length > 0 && (
          <span className="pane-meta">
            This page only: {formatNumber(data.evidence.length)} of {formatNumber(data.coverage.sampleSize)} matching
            listings
          </span>
        )}
        {data.coverage.sampleSize > 0 && (
          <div className="heading-actions">
            <ResultSort href={href} scope={comparison ? "comparison" : "primary"} />
            {data.evidence.length > 0 && (
              <a
                className="button-link secondary-button"
                download={`nettiauto-${comparison ? "comparison" : "primary"}-${data.mode}-page-${data.evidencePage}.csv`}
                href={`data:text/csv;charset=utf-8,${encodeURIComponent(researchEvidenceCsv(data, params, comparison))}`}
              >
                Download CSV
              </a>
            )}
          </div>
        )}
      </div>
      {data.mode === "historical" && <p className="muted">Prices are historical. Photos and linked details show the latest listing.</p>}
      <div
        className="table-scroll"
        role="region"
        aria-label={`${comparison ? "Comparison" : "Primary"} listing evidence table`}
        tabIndex={0}
      >
        {data.evidence.length > 0 && (
          <CarTable
            cars={data.evidence}
            hrefFor={(id) => researchListingHref(id, params, comparison)}
            label={comparison ? "Comparison listings" : "Matching listings"}
            mixedPrices={data.coverage.includesCurrent && data.coverage.includesSold}
            historical={data.mode === "historical"}
            reference={similarPrice && { label: "vs similar", title: SIMILAR_TITLE, priceFor: (car) => similarPrice(car.yearModel, car.mileageKm) }}
            sorting={{ href, param: comparison ? "compareSort" : "sort", anchor: evidenceId }}
          />
        )}
      </div>
      {!data.evidence.length &&
        (data.evidencePage > data.evidencePages ? (
          <p>
            This evidence page is no longer available.{" "}
            <Link href={`${researchHref(params, { page: 1 }, comparison)}#${evidenceId}`}>
              Return to the first evidence page
            </Link>
            .
          </p>
        ) : (
          <p>No listings recorded for these filters and dates.</p>
        ))}
      {(data.evidencePages > 1 || data.evidencePage > 1) && (
        <nav className="pagination" aria-label={comparison ? "Comparison evidence pages" : "Evidence pages"}>
          {data.evidencePage > 1 && (
            <Link href={`${researchHref(params, { page: data.evidencePage - 1 }, comparison)}#${evidenceId}`}>
              Previous
            </Link>
          )}
          <span>
            Page {data.evidencePage} of {data.evidencePages}
          </span>
          {data.evidencePage < Math.min(data.evidencePages, 1000) && (
            <Link href={`${researchHref(params, { page: data.evidencePage + 1 }, comparison)}#${evidenceId}`}>Next</Link>
          )}
        </nav>
      )}
      {data.evidencePages > 1000 && (
        <p>
          Narrow the vehicle filters to inspect results beyond the first 25,000 listings. Summaries include the full
          matching sample.
        </p>
      )}
      {comparison && (
        <Link href={researchHref(comparisonParams(params))}>Explore this comparison as the primary group</Link>
      )}
    </section>
  );
}
